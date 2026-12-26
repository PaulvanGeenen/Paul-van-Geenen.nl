import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { PageFlip } from 'page-flip';
import {
  ChevronLeft,
  ChevronRight,
  List,
  X,
  ArrowLeft,
  Maximize2,
  Minimize2,
  Sun,
  Coffee,
  Moon,
  RotateCcw,
  BookOpen,
  Share2,
  Copy,
  Check,
  MessageCircle,
  Type,
  Music,
  Mic,
  Disc3,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import { BOOKS } from '../data/books';
import inkijkEpubData from '../data/inkijk-de-geboorte-van-de-leeuw.json';
import { isOwnAnalyticsIgnored, getUserGeoLocation, recordMusicPlay, updateMusicPlay } from '../lib/analytics';
import { transipPost } from '../lib/transip';
import { buildFragmentEpubSections, CustomFragmentRecord } from '../lib/fragmentEpub';

type ReaderTheme = 'day' | 'sepia' | 'night';
type ReaderFont = 'serif' | 'garamond' | 'sans';

interface EpubSection {
  id: string;
  index: number;
  title: string;
  tocLabel: string | null;
  type: string;
  html: string;
}

interface PaginatedPage {
  pageNumber: number;
  sectionIndex: number;
  sectionTitle: string;
  kind: 'cover' | 'fpi' | 'fpi-left' | 'fpi-right' | 'blank' | 'centered' | 'copyright' | 'text';
  html: string;
}

interface TocEntry {
  title: string;
  sectionIndex: number;
  page: number;
}

const FONT_FAMILIES: Record<ReaderFont, { label: string; css: string }> = {
  serif: {
    label: 'Boek Serif',
    css: "Georgia, 'Palatino Linotype', 'Book Antiqua', Palatino, serif",
  },
  garamond: {
    label: 'Klassiek',
    css: "'Cormorant Garamond', 'Garamond', 'Times New Roman', serif",
  },
  sans: {
    label: 'Helder Sans',
    css: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
};

const COVER_IMAGE_URL = '/inkijk/de-geboorte-van-de-leeuw/page-01.jpg';

/**
 * Splits EPUB HTML sections into exact, reflowable book pages matching (pageW x pageH)
 * at the currently chosen fontSize and fontFamily.
 */
function paginateEpubSections(
  sections: EpubSection[],
  pageW: number,
  pageH: number,
  fontSize: number,
  fontFamilyCss: string,
  isWideFpi: boolean = false,
  isPortraitViewport: boolean = false
): { pages: PaginatedPage[]; sectionStartPages: Record<number, number> } {
  const pages: PaginatedPage[] = [];
  const sectionStartPages: Record<number, number> = {};

  if (typeof document === 'undefined' || pageW < 120 || pageH < 180) {
    return { pages, sectionStartPages };
  }

  const padX = pageW < 360 ? 22 : 34;
  const padTop = pageW < 360 ? 26 : 36;
  const padBottom = pageW < 360 ? 36 : 44; // leave room for subtle page number
  const innerW = Math.max(120, pageW - padX * 2);
  const maxContentH = Math.max(140, pageH - padTop - padBottom - 8);

  // Offscreen measuring box with identical typography — MUST have height: auto (not 100%)!
  const measure = document.createElement('div');
  measure.className = 'epub-page-content epub-measure-box';
  measure.style.position = 'fixed';
  measure.style.left = '-99999px';
  measure.style.top = '0';
  measure.style.visibility = 'hidden';
  measure.style.pointerEvents = 'none';
  measure.style.width = `${innerW}px`;
  measure.style.height = 'auto';
  measure.style.minHeight = '0';
  measure.style.maxHeight = 'none';
  measure.style.overflow = 'visible';
  measure.style.fontSize = `${fontSize}px`;
  measure.style.fontFamily = fontFamilyCss;
  measure.style.lineHeight = '1.62';
  measure.style.boxSizing = 'border-box';
  document.body.appendChild(measure);

  const pushPage = (
    sec: EpubSection,
    kind: PaginatedPage['kind'],
    htmlContent: string
  ) => {
    const pageNumber = pages.length + 1;
    if (sectionStartPages[sec.index] === undefined) {
      sectionStartPages[sec.index] = pageNumber;
    }
    pages.push({
      pageNumber,
      sectionIndex: sec.index,
      sectionTitle: sec.tocLabel || sec.title,
      kind,
      html: htmlContent,
    });
  };

  // Extract flat flow of semantic blocks from Atticus HTML
  const extractBlocks = (htmlStr: string): HTMLElement[] => {
    const temp = document.createElement('div');
    temp.innerHTML = htmlStr;
    const blocks: HTMLElement[] = [];

    const walk = (el: HTMLElement) => {
      const cls = el.className || '';
      const tag = el.tagName.toLowerCase();

      if (
        cls.includes('chapter-title-card') ||
        cls.includes('image') ||
        tag === 'p' ||
        tag === 'h1' ||
        tag === 'h2' ||
        tag === 'h3' ||
        tag === 'blockquote' ||
        tag === 'li'
      ) {
        // Skip completely empty paragraphs
        if (tag === 'p' && !el.textContent?.trim() && !el.querySelector('img')) {
          return;
        }
        blocks.push(el.cloneNode(true) as HTMLElement);
        return;
      }

      if (el.children.length > 0) {
        Array.from(el.children).forEach((child) => walk(child as HTMLElement));
      } else if (el.textContent?.trim()) {
        const p = document.createElement('p');
        p.innerHTML = el.innerHTML;
        blocks.push(p);
      }
    };

    Array.from(temp.children).forEach((child) => walk(child as HTMLElement));
    return blocks;
  };

  // Tokenize a <p> element into word-level HTML atoms while preserving <em>, <strong>, dropcap spans, etc.
  const tokenizeParagraph = (pEl: HTMLElement): string[] => {
    const tokens: string[] = [];

    const walkNode = (node: Node, wrappers: string[]) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.textContent || '';
        const words = text.split(/\s+/).filter(Boolean);
        for (const w of words) {
          const escaped = w
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
          let out = escaped;
          for (let i = wrappers.length - 1; i >= 0; i--) {
            out = `<${wrappers[i]}>${out}</${wrappers[i]}>`;
          }
          tokens.push(out);
        }
        return;
      }

      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();
        const cls = el.className || '';
        if (tag === 'span' && (cls.includes('dropcap') || cls.includes('lead_word'))) {
          tokens.push(el.outerHTML);
          return;
        }
        if (tag === 'em' || tag === 'i' || tag === 'strong' || tag === 'b') {
          Array.from(el.childNodes).forEach((ch) => walkNode(ch, [...wrappers, tag]));
          return;
        }
        Array.from(el.childNodes).forEach((ch) => walkNode(ch, wrappers));
      }
    };

    Array.from(pEl.childNodes).forEach((ch) => walkNode(ch, []));
    return tokens;
  };

  const joinTokens = (toks: string[]): string => {
    // Join tokens with spaces, except keep dropcap tightly attached to the following lead_word
    let res = '';
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (i > 0 && !toks[i - 1].includes('class="dropcap')) {
        res += ' ';
      }
      res += t;
    }
    // Merge adjacent identical inline tags like </em> <em> -> space
    return res
      .replace(/<\/em>\s+<em>/g, ' ')
      .replace(/<\/i>\s+<i>/g, ' ')
      .replace(/<\/strong>\s+<strong>/g, ' ');
  };

  // Flow a paragraph cleanly across page boundaries so text always fills each page down to the bottom margin
  const flowParagraphAcrossPages = (
    pEl: HTMLElement,
    sec: EpubSection,
    currentHtmlParts: string[]
  ): string[] => {
    const tokens = tokenizeParagraph(pEl);
    if (tokens.length === 0) return currentHtmlParts;

    let remaining = tokens;
    let parts = [...currentHtmlParts];

    while (remaining.length > 0) {
      let low = 1;
      let high = remaining.length;
      let best = 0;

      const baseHtml = parts.join('');
      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const isSplit = mid < remaining.length;
        const candidate = `<p${isSplit ? ' class="epub-p-split"' : ''}>${joinTokens(
          remaining.slice(0, mid)
        )}</p>`;
        measure.innerHTML = baseHtml + candidate;
        if (measure.scrollHeight <= maxContentH) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      // If fewer than 6 words fit at the bottom of a non-empty page, move the whole paragraph to the next page (avoid 1-line orphans)
      if (parts.length > 0 && best < Math.min(6, remaining.length)) {
        pushPage(sec, 'text', parts.join(''));
        parts = [];
        measure.innerHTML = '';
        continue;
      }

      if (best === 0) {
        best = 1;
      }

      // Widow prevention: avoid spilling just 1–3 lone words (like "pianosnaar.") onto the top of the next page
      const leftover = remaining.length - best;
      if (leftover > 0 && leftover <= 3 && best > 8) {
        best = best - (4 - leftover);
      }

      const isSplit = best < remaining.length;
      const chunkHtml = `<p${isSplit ? ' class="epub-p-split"' : ''}>${joinTokens(
        remaining.slice(0, best)
      )}</p>`;
      parts.push(chunkHtml);
      remaining = remaining.slice(best);

      if (remaining.length > 0) {
        pushPage(sec, 'text', parts.join(''));
        parts = [];
        measure.innerHTML = '';
      } else {
        measure.innerHTML = parts.join('');
      }
    }

    return parts;
  };

  try {
    for (const sec of sections) {
      if (sec.type === 'cover') {
        pushPage(sec, 'cover', sec.html);
        continue;
      }
      if (sec.type === 'fpi') {
        if (isWideFpi) {
          const nextPageNum = pages.length + 1;
          if (!isPortraitViewport && nextPageNum % 2 === 1) {
            pushPage(sec, 'blank', '');
          }
          pushPage(sec, 'fpi-left', sec.html);
          pushPage(sec, 'fpi-right', sec.html);
        } else {
          pushPage(sec, 'fpi', sec.html);
        }
        continue;
      }
      if (sec.type === 'blank') {
        // Blank verso page is only needed in 2-page landscape spread mode
        if (!isPortraitViewport) {
          pushPage(sec, 'blank', '');
        }
        continue;
      }
      if (sec.type === 'titlepage' || sec.index === 1 || sec.index === 5) {
        // Title Page & centered splash pages look best cleanly centered on 1 page
        pushPage(sec, 'centered', sec.html);
        continue;
      }
      if (
        sec.id === 'frag-copyright' ||
        (sec.type === 'frontmatter' && sec.html.includes('class="copyrights"'))
      ) {
        // Copyright / colofon page: small font, aligned at the bottom
        pushPage(sec, 'copyright', sec.html);
        continue;
      }

      const blocks = extractBlocks(sec.html);
      measure.innerHTML = '';
      let currentParts: string[] = [];

      for (const block of blocks) {
        // Normalize QR image sizing inside measuring box so it never miscalculates height
        const imgs = block.querySelectorAll('img');
        imgs.forEach((im) => {
          im.style.maxHeight = `${Math.min(180, Math.floor(maxContentH * 0.35))}px`;
          im.style.width = 'auto';
          im.style.height = 'auto';
        });

        const blockHtml = block.outerHTML;
        measure.innerHTML = currentParts.join('') + blockHtml;

        if (measure.scrollHeight <= maxContentH) {
          currentParts.push(blockHtml);
        } else if (block.tagName.toLowerCase() === 'p' && !block.querySelector('img')) {
          // Always flow paragraphs seamlessly across the page bottom (like a real book / Apple Books)
          currentParts = flowParagraphAcrossPages(block, sec, currentParts);
        } else if (currentParts.length === 0) {
          pushPage(sec, 'text', blockHtml);
          measure.innerHTML = '';
        } else {
          // Non-paragraph block (heading, image, TOC item): move to next page
          pushPage(sec, 'text', currentParts.join(''));
          currentParts = [blockHtml];
          measure.innerHTML = blockHtml;
        }
      }

      if (currentParts.length > 0) {
        pushPage(sec, 'text', currentParts.join(''));
      }
    }
  } finally {
    document.body.removeChild(measure);
  }

  return { pages, sectionStartPages };
}

export function BookSampleReader({ mode = 'sample' }: { mode?: 'sample' | 'fragment' }) {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const isFragmentMode = mode === 'fragment';
  const [fragmentData, setFragmentData] = useState<CustomFragmentRecord | null>(null);
  const [fragmentLoading, setFragmentLoading] = useState<boolean>(isFragmentMode);
  const [fragmentNotFound, setFragmentNotFound] = useState<boolean>(false);

  // Optional background music, reflection & album playback (mutually exclusive, always with fade)
  const fragmentAudioRef = useRef<HTMLAudioElement | null>(null);
  const fragmentReflectionRef = useRef<HTMLAudioElement | null>(null);
  const albumAudioRef = useRef<HTMLAudioElement | null>(null);
  const musicFadeRef = useRef<number | null>(null);
  const reflectionFadeRef = useRef<number | null>(null);
  const albumFadeRef = useRef<number | null>(null);
  const [isMusicPlaying, setIsMusicPlaying] = useState<boolean>(false);
  const [isReflectionPlaying, setIsReflectionPlaying] = useState<boolean>(false);
  const [isAlbumPlaying, setIsAlbumPlaying] = useState<boolean>(false);
  const [isAlbumViewOpen, setIsAlbumViewOpen] = useState<boolean>(false);
  const [isAlbumCompleted, setIsAlbumCompleted] = useState<boolean>(false);
  const [albumTrackIndex, setAlbumTrackIndex] = useState<number>(0);
  const [activeAlbumLayer, setActiveAlbumLayer] = useState<'A' | 'B'>('A');
  const [albumLayerAUrl, setAlbumLayerAUrl] = useState<string>('');
  const [albumLayerBUrl, setAlbumLayerBUrl] = useState<string>('');
  const [albumLayerAVisible, setAlbumLayerAVisible] = useState<boolean>(true);
  const [albumLayerBVisible, setAlbumLayerBVisible] = useState<boolean>(false);
  const pendingAlbumUrlRef = useRef<string>('');
  const albumImageTimerRef = useRef<number | null>(null);
  const [albumProgress, setAlbumProgress] = useState<{ current: number; duration: number }>({
    current: 0,
    duration: 0,
  });
  const [reflectionProgress, setReflectionProgress] = useState<{ current: number; duration: number }>({
    current: 0,
    duration: 0,
  });
  const [isReflectionBarVisible, setIsReflectionBarVisible] = useState<boolean>(false);
  const musicListenRef = useRef<{ registered: boolean; recordId: string | number | null; completed: boolean }>({
    registered: false,
    recordId: null,
    completed: false,
  });
  const reflectionListenRef = useRef<{ registered: boolean; recordId: string | number | null; completed: boolean }>({
    registered: false,
    recordId: null,
    completed: false,
  });
  const albumListenRef = useRef<{ registered: boolean; recordId: string | number | null; completed: boolean }>({
    registered: false,
    recordId: null,
    completed: false,
  });

  const getFragmentTrackMeta = () => {
    const raw = (fragmentData?.music_track_title || fragmentData?.title || 'Fragment muziek').trim();
    const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
    const title = m ? m[1].trim() : raw;
    const album = m ? m[2].trim() : 'Fragmenten';
    const urlMatch = fragmentData?.music_track_url?.match(/\/@music\/([^/]+)\//i);
    const folderName = urlMatch ? decodeURIComponent(urlMatch[1]) : undefined;
    return {
      id: fragmentData?.music_track_id || folderName || fragmentData?.slug || 'fragment',
      title,
      album,
      folderName,
    };
  };

  const handleChannelTimeUpdate = (
    audio: HTMLAudioElement,
    format: 'mp3' | 'reflection',
    listenRef: React.MutableRefObject<{ registered: boolean; recordId: string | number | null; completed: boolean }>
  ) => {
    if (listenRef.current.registered || audio.currentTime < 10) return;
    listenRef.current.registered = true;
    recordMusicPlay(getFragmentTrackMeta(), format, null, false, Math.floor(audio.currentTime))
      .then((recId) => {
        if (recId) listenRef.current.recordId = recId;
      })
      .catch(() => {});
  };

  const handleChannelEnded = (
    audio: HTMLAudioElement,
    format: 'mp3' | 'reflection',
    listenRef: React.MutableRefObject<{ registered: boolean; recordId: string | number | null; completed: boolean }>,
    setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>
  ) => {
    const dur = Math.floor(audio.duration || audio.currentTime || 0);
    if (!listenRef.current.completed) {
      listenRef.current.completed = true;
      if (listenRef.current.recordId) {
        updateMusicPlay(listenRef.current.recordId, true, dur).catch(() => {});
      } else if (!listenRef.current.registered && dur > 0) {
        listenRef.current.registered = true;
        recordMusicPlay(getFragmentTrackMeta(), format, null, true, dur).catch(() => {});
      }
    }
    audio.currentTime = 0;
    setIsPlaying(false);
  };

  useEffect(() => {
    if (!isFragmentMode || !slug) return;
    let cancelled = false;
    setFragmentLoading(true);
    setFragmentNotFound(false);

    fetch(`/api/fragments_database.php?action=get_fragment&slug=${encodeURIComponent(slug)}`, {
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.success && data.fragment) {
          setFragmentData(data.fragment);
          // Count open (once per load, skip bots)
          const ua = navigator.userAgent || '';
          const isBot = /bot|crawler|spider|facebookexternalhit|whatsapp|lighthouse/i.test(ua);
          if (!isBot && !isOwnAnalyticsIgnored()) {
            fetch('/api/fragments_database.php?action=record_open', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ slug }),
            }).catch(() => {});
          }
        } else {
          setFragmentNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) setFragmentNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setFragmentLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isFragmentMode, slug]);

  const stopFade = (fadeRef: React.MutableRefObject<number | null>) => {
    if (fadeRef.current !== null) {
      window.clearInterval(fadeRef.current);
      fadeRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopFade(musicFadeRef);
      stopFade(reflectionFadeRef);
      stopFade(albumFadeRef);
      if (albumImageTimerRef.current !== null) {
        window.clearTimeout(albumImageTimerRef.current);
        albumImageTimerRef.current = null;
      }
      for (const ref of [fragmentAudioRef, fragmentReflectionRef, albumAudioRef]) {
        if (ref.current) {
          try {
            ref.current.pause();
            ref.current.currentTime = 0;
          } catch {}
        }
      }
    };
  }, []);

  const fadeAudioVolume = (
    audio: HTMLAudioElement,
    fadeRef: React.MutableRefObject<number | null>,
    fromVol: number,
    toVol: number,
    durationMs: number,
    onDone?: () => void
  ) => {
    stopFade(fadeRef);
    const startTime = performance.now();
    audio.volume = Math.max(0, Math.min(1, fromVol));
    fadeRef.current = window.setInterval(() => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth ease-in-out curve
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      audio.volume = Math.max(0, Math.min(1, fromVol + (toVol - fromVol) * eased));
      if (t >= 1) {
        stopFade(fadeRef);
        audio.volume = Math.max(0, Math.min(1, toVol));
        onDone?.();
      }
    }, 25);
  };

  const fadeOutOtherChannels = (except: 'music' | 'reflection' | 'album') => {
    const channels: Array<{
      key: 'music' | 'reflection' | 'album';
      audio: HTMLAudioElement | null;
      fadeRef: React.MutableRefObject<number | null>;
      isPlaying: boolean;
      setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
      targetVolume: number;
    }> = [
      {
        key: 'music',
        audio: fragmentAudioRef.current,
        fadeRef: musicFadeRef,
        isPlaying: isMusicPlaying,
        setIsPlaying: setIsMusicPlaying,
        targetVolume: 0.65,
      },
      {
        key: 'reflection',
        audio: fragmentReflectionRef.current,
        fadeRef: reflectionFadeRef,
        isPlaying: isReflectionPlaying,
        setIsPlaying: setIsReflectionPlaying,
        targetVolume: 0.75,
      },
      {
        key: 'album',
        audio: albumAudioRef.current,
        fadeRef: albumFadeRef,
        isPlaying: isAlbumPlaying,
        setIsPlaying: setIsAlbumPlaying,
        targetVolume: 0.7,
      },
    ];

    for (const ch of channels) {
      if (ch.key === except) continue;
      if (ch.audio && (ch.isPlaying || !ch.audio.paused)) {
        ch.setIsPlaying(false);
        const a = ch.audio;
        fadeAudioVolume(a, ch.fadeRef, a.volume || ch.targetVolume, 0, 700, () => {
          a.pause();
        });
      }
    }
  };

  const toggleAudioChannel = (
    key: 'music' | 'reflection',
    audio: HTMLAudioElement | null,
    fadeRef: React.MutableRefObject<number | null>,
    isPlaying: boolean,
    setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>,
    targetVolume: number
  ) => {
    if (!audio) return;
    if (isPlaying) {
      setIsPlaying(false);
      fadeAudioVolume(audio, fadeRef, audio.volume || targetVolume, 0, 700, () => {
        audio.pause();
      });
    } else {
      fadeOutOtherChannels(key);

      const isResuming = audio.currentTime > 0.1;
      if (!isResuming) {
        const ref = key === 'music' ? musicListenRef : reflectionListenRef;
        ref.current = { registered: false, recordId: null, completed: false };
      }
      stopFade(fadeRef);
      audio.volume = 0;
      audio
        .play()
        .then(() => {
          setIsPlaying(true);
          fadeAudioVolume(audio, fadeRef, 0, targetVolume, isResuming ? 700 : 450);
        })
        .catch(() => setIsPlaying(false));
    }
  };

  const toggleFragmentMusic = () => {
    if (!fragmentData?.music_track_url) return;
    toggleAudioChannel(
      'music',
      fragmentAudioRef.current,
      musicFadeRef,
      isMusicPlaying,
      setIsMusicPlaying,
      0.65
    );
  };

  const toggleFragmentReflection = () => {
    if (!fragmentData?.reflection_track_url) return;
    if (!isReflectionPlaying) {
      setIsReflectionBarVisible(true);
    }
    toggleAudioChannel(
      'reflection',
      fragmentReflectionRef.current,
      reflectionFadeRef,
      isReflectionPlaying,
      setIsReflectionPlaying,
      0.75
    );
  };

  const closeReflectionBar = () => {
    const audio = fragmentReflectionRef.current;
    setIsReflectionBarVisible(false);
    if (!audio) return;
    if (isReflectionPlaying) {
      setIsReflectionPlaying(false);
      fadeAudioVolume(audio, reflectionFadeRef, audio.volume || 0.75, 0, 700, () => {
        audio.pause();
        audio.currentTime = 0;
        setReflectionProgress((p) => ({ ...p, current: 0 }));
      });
    } else {
      audio.pause();
      audio.currentTime = 0;
      setReflectionProgress((p) => ({ ...p, current: 0 }));
    }
  };

  const albumTracks = fragmentData?.album_tracks || [];
  const currentAlbumTrack = albumTracks[albumTrackIndex] || albumTracks[0];

  useEffect(() => {
    const initialUrl = currentAlbumTrack?.cover_url || fragmentData?.album_cover_url || '';
    if (!albumLayerAUrl && !albumLayerBUrl && initialUrl) {
      setAlbumLayerAUrl(initialUrl);
      setActiveAlbumLayer('A');
      setAlbumLayerAVisible(true);
      setAlbumLayerBVisible(false);
    }
  }, [currentAlbumTrack?.cover_url, fragmentData?.album_cover_url, albumLayerAUrl, albumLayerBUrl]);

  const revealPendingLayer = (layer: 'A' | 'B') => {
    if (albumImageTimerRef.current !== null) {
      window.clearTimeout(albumImageTimerRef.current);
      albumImageTimerRef.current = null;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (layer === 'A') {
          setAlbumLayerAVisible(true);
        } else {
          setAlbumLayerBVisible(true);
        }
      });
    });
  };

  const transitionAlbumImageTo = (nextUrl: string | null | undefined) => {
    const cleanNext = nextUrl || '';
    if (!cleanNext) return;
    const currentVisibleUrl = activeAlbumLayer === 'A' ? albumLayerAUrl : albumLayerBUrl;
    if (cleanNext === currentVisibleUrl) return;

    if (albumImageTimerRef.current !== null) {
      window.clearTimeout(albumImageTimerRef.current);
      albumImageTimerRef.current = null;
    }

    pendingAlbumUrlRef.current = cleanNext;
    const nextLayer: 'A' | 'B' = activeAlbumLayer === 'A' ? 'B' : 'A';

    // Preload and decode the new image completely before swapping it onto the hidden layer,
    // so an existing <img> never flashes the previous track's bitmap while loading.
    const preloader = new Image();
    const commitSwap = () => {
      if (pendingAlbumUrlRef.current !== cleanNext) return;
      setActiveAlbumLayer(nextLayer);
      if (nextLayer === 'A') {
        setAlbumLayerAVisible(false);
        setAlbumLayerAUrl(cleanNext);
      } else {
        setAlbumLayerBVisible(false);
        setAlbumLayerBUrl(cleanNext);
      }
      revealPendingLayer(nextLayer);
    };
    preloader.onload = () => {
      if (typeof preloader.decode === 'function') {
        preloader.decode().then(commitSwap).catch(commitSwap);
      } else {
        commitSwap();
      }
    };
    preloader.onerror = commitSwap;
    preloader.src = cleanNext;
    if (preloader.complete && preloader.naturalWidth > 0) {
      commitSwap();
    }
  };

  const isAppleTouchDevice =
    typeof navigator !== 'undefined' &&
    (/iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent)));

  const startAlbumTrackAtIndex = (idx: number) => {
    const targetTrack = albumTracks[idx];
    const audio = albumAudioRef.current;
    if (!targetTrack || !audio) return;
    fadeOutOtherChannels('album');
    setIsAlbumCompleted(false);
    transitionAlbumImageTo(targetTrack.cover_url || fragmentData?.album_cover_url);

    const switchAndPlay = () => {
      albumListenRef.current = { registered: false, recordId: null, completed: false };
      setAlbumTrackIndex(idx);
      setAlbumProgress({ current: 0, duration: 0 });
      audio.src = targetTrack.mp3_url;
      audio.volume = isAppleTouchDevice ? 1 : 0;
      audio
        .play()
        .then(() => {
          setIsAlbumPlaying(true);
          if (!isAppleTouchDevice) {
            fadeAudioVolume(audio, albumFadeRef, 0, 0.7, 1400);
          }
        })
        .catch(() => setIsAlbumPlaying(false));
    };

    if (!isAppleTouchDevice && !audio.paused && audio.volume > 0.02) {
      fadeAudioVolume(audio, albumFadeRef, audio.volume, 0, 900, () => {
        audio.pause();
        switchAndPlay();
      });
    } else {
      switchAndPlay();
    }
  };

  const openAlbumExperience = () => {
    if (albumTracks.length === 0) return;
    setIsAlbumViewOpen(true);
    if (!isAlbumPlaying) {
      const audio = albumAudioRef.current;
      if (!isAlbumCompleted && audio && audio.currentTime > 0.1 && audio.src) {
        fadeOutOtherChannels('album');
        stopFade(albumFadeRef);
        audio.volume = 0;
        audio
          .play()
          .then(() => {
            setIsAlbumPlaying(true);
            fadeAudioVolume(audio, albumFadeRef, 0, 0.7, 1400);
          })
          .catch(() => setIsAlbumPlaying(false));
      } else {
        startAlbumTrackAtIndex(isAlbumCompleted ? 0 : (albumTrackIndex || 0));
      }
    }
  };

  const toggleAlbumPlayPause = () => {
    const audio = albumAudioRef.current;
    if (!audio || albumTracks.length === 0) return;
    if (isAlbumPlaying) {
      setIsAlbumPlaying(false);
      fadeAudioVolume(audio, albumFadeRef, audio.volume || 0.7, 0, 1200, () => {
        audio.pause();
      });
    } else if (isAlbumCompleted || !audio.src) {
      startAlbumTrackAtIndex(isAlbumCompleted ? 0 : (albumTrackIndex || 0));
    } else {
      fadeOutOtherChannels('album');
      stopFade(albumFadeRef);
      audio.volume = 0;
      audio
        .play()
        .then(() => {
          setIsAlbumPlaying(true);
          fadeAudioVolume(audio, albumFadeRef, 0, 0.7, 1400);
        })
        .catch(() => setIsAlbumPlaying(false));
    }
  };

  const formatAudioTime = (sec: number) => {
    if (!isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const book =
    BOOKS.find((b) => b.slug === slug) ??
    BOOKS.find((b) => b.slug === 'de-geboorte-van-de-leeuw');

  const sections: EpubSection[] = useMemo(() => {
    if (isFragmentMode) {
      return fragmentData ? buildFragmentEpubSections(fragmentData) : [];
    }
    return inkijkEpubData.sections as EpubSection[];
  }, [isFragmentMode, fragmentData]);

  // Detect 16:9 / landscape end-illustration so it spans seamlessly across 2 facing pages
  const [isWideFpi, setIsWideFpi] = useState<boolean>(false);
  useEffect(() => {
    const fpiSec = sections.find((s) => s.type === 'fpi');
    const srcMatch = fpiSec?.html.match(/<img[^>]+src="([^"]+)"/i);
    const src = srcMatch?.[1];
    if (!src) {
      setIsWideFpi(false);
      return;
    }
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => {
      if (cancelled) return;
      setIsWideFpi(
        probe.naturalHeight > 0 && probe.naturalWidth / probe.naturalHeight >= 1.35
      );
    };
    probe.onerror = () => {
      if (!cancelled) setIsWideFpi(false);
    };
    probe.src = src;
    return () => {
      cancelled = true;
    };
  }, [sections]);

  // Viewport size & orientation (portrait = 1 page, landscape = 2 pages)
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() =>
    typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1200, h: 800 }
  );

  // Typography & Reader controls (persisted in localStorage across all eBooks & fragments)
  const [fontSize, setFontSize] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = Number(localStorage.getItem('lionbooks_ebook_font_size'));
        if (Number.isFinite(saved) && saved >= 13 && saved <= 24) return saved;
      } catch {}
      if (window.innerWidth < 640) return 15;
    }
    return 16;
  });
  const [fontFamily, setFontFamily] = useState<ReaderFont>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('lionbooks_ebook_font_family');
        if (saved === 'serif' || saved === 'garamond' || saved === 'sans') return saved;
      } catch {}
    }
    return 'serif';
  });
  const [theme, setTheme] = useState<ReaderTheme>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('lionbooks_ebook_theme');
        if (saved === 'day' || saved === 'sepia' || saved === 'night') return saved;
      } catch {}
    }
    return 'night';
  });

  useEffect(() => {
    try {
      localStorage.setItem('lionbooks_ebook_font_size', String(fontSize));
      localStorage.setItem('lionbooks_ebook_font_family', fontFamily);
      localStorage.setItem('lionbooks_ebook_theme', theme);
    } catch {}
  }, [fontSize, fontFamily, theme]);

  const [currentPage, setCurrentPage] = useState<number>(1);
  const progressRef = useRef<{ sectionIndex: number; offsetRatio: number }>({
    sectionIndex: 0,
    offsetRatio: 0,
  });

  const [showToc, setShowToc] = useState<boolean>(false);
  const [showTypography, setShowTypography] = useState<boolean>(false);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [copiedShareUrl, setCopiedShareUrl] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const userExitedFullscreenRef = useRef<boolean>(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const bookHostRef = useRef<HTMLDivElement | null>(null);
  const pageFlipRef = useRef<PageFlip | null>(null);

  // Trigger a fresh measurement once <style> is mounted in DOM and once web fonts finish loading
  const [measureTick, setMeasureTick] = useState<number>(0);
  const [stageSize, setStageSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (!cancelled) setMeasureTick((t) => t + 1);
    });
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) setMeasureTick((t) => t + 1);
      });
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, []);

  // Measure the actual rendered stage container (handles mobile browser bars accurately on first load!)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let timer: number | null = null;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 100 && rect.height > 100) {
        setStageSize((prev) =>
          prev && Math.abs(prev.w - rect.width) < 3 && Math.abs(prev.h - rect.height) < 3
            ? prev
            : { w: Math.floor(rect.width), h: Math.floor(rect.height) }
        );
      }
    };
    update();
    const ro = new ResizeObserver(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(update, 80);
    });
    ro.observe(el);
    return () => {
      if (timer) window.clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  const isEbookStory = isFragmentMode && (fragmentData?.item_type || 'ebook') !== 'fragment';
  const shareSlug = isFragmentMode ? (fragmentData?.slug || slug || '') : (book?.slug ?? 'de-geboorte-van-de-leeuw');
  const shareUrl = isFragmentMode
    ? `https://lionbooks.nl/${isEbookStory ? 'verhaal' : 'fragment'}/${encodeURIComponent(shareSlug)}`
    : `https://paulvangeenen.nl/inkijkexemplaar/${shareSlug}`;
  const shareTitle = isFragmentMode
    ? (fragmentData?.title || `${isEbookStory ? 'eBook' : 'Fragment'} — Paul van Geenen`)
    : `Inkijkexemplaar — ${book?.title ?? 'De Geboorte van de Leeuw'}`;
  const shareText = isFragmentMode
    ? `Lees ${isEbookStory ? 'het eBook ' : ''}"${fragmentData?.title || (isEbookStory ? 'dit eBook' : 'dit fragment')}" van ${fragmentData?.author || 'Paul van Geenen'}:`
    : `Lees het inkijkexemplaar van "${book?.title ?? 'De Geboorte van de Leeuw'}" van Paul van Geenen:`;

  // Update viewport dimensions on resize / orientationchange (debounced gently)
  useEffect(() => {
    let timer: number | null = null;
    const onResize = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setViewport({ w: window.innerWidth, h: window.innerHeight });
      }, 120);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  const isPortraitViewport = viewport.h > viewport.w;

  // Compute exact single-page dimensions from the REAL measured stage box so portrait never overflows on first load
  const { pageW, pageH } = useMemo(() => {
    const isSmall = viewport.w < 640;
    const availW = stageSize
      ? Math.max(240, stageSize.w - (isSmall ? 12 : 84))
      : Math.max(240, viewport.w - (isSmall ? 24 : 120));
    const availH = stageSize
      ? Math.max(320, stageSize.h - (isSmall ? 12 : 28))
      : Math.max(320, viewport.h - (isSmall ? 150 : 185));
    const aspect = isFragmentMode ? 9 / 16 : 0.68;

    if (isPortraitViewport) {
      const w = Math.floor(Math.min(availW, availH * aspect, 560));
      const h = Math.floor(Math.min(availH, w / aspect));
      return { pageW: w, pageH: h };
    } else {
      const maxHalfW = Math.floor(Math.min(availW / 2, 480));
      const hFromW = Math.floor(maxHalfW / aspect);
      if (hFromW <= availH) {
        return { pageW: maxHalfW, pageH: hFromW };
      }
      const h = Math.floor(Math.min(availH, 720));
      const w = Math.floor(h * aspect);
      return { pageW: w, pageH: h };
    }
  }, [viewport.w, viewport.h, isPortraitViewport, stageSize]);

  // Reflow EPUB sections into exact pages whenever styles/fonts, fontSize, fontFamily, or page dimensions change
  const { pages, sectionStartPages } = useMemo(() => {
    // Wait until <style> is mounted (measureTick > 0) so paragraph margins & dropcaps are measured accurately
    if (measureTick === 0) {
      return { pages: [] as PaginatedPage[], sectionStartPages: {} as Record<number, number> };
    }
    return paginateEpubSections(
      sections,
      pageW,
      pageH,
      fontSize,
      FONT_FAMILIES[fontFamily].css,
      isWideFpi,
      isPortraitViewport
    );
  }, [sections, pageW, pageH, fontSize, fontFamily, measureTick, isWideFpi, isPortraitViewport]);

  const totalPages = Math.max(1, pages.length);

  // Build dynamic TOC with exact live page numbers
  const tocEntries: TocEntry[] = useMemo(() => {
    return sections
      .filter((s) => Boolean(s.tocLabel))
      .map((s) => ({
        title: s.tocLabel as string,
        sectionIndex: s.index,
        page: sectionStartPages[s.index] ?? 1,
      }));
  }, [sections, sectionStartPages]);

  // Track Inkijkexemplaar view (location, date & time) — skips admin devices, admin IPs, and automated social/crawler bots
  const loggedViewRef = useRef<boolean>(false);
  useEffect(() => {
    if (loggedViewRef.current) return;
    if (isOwnAnalyticsIgnored()) return;

    const ua = navigator.userAgent || '';
    const isBot =
      Boolean((navigator as unknown as { webdriver?: boolean }).webdriver) ||
      /bot|crawler|spider|facebookexternalhit|facebot|meta-external|headlesschrome|phantomjs|puppeteer|playwright|lighthouse|whatsapp|linkedinbot|twitterbot|slackbot|discordbot|telegrambot|applebot|bingpreview|bytespider|ahrefs|semrush/i.test(
        ua
      );
    if (isBot) return;

    const detectDevice = (agent: string): string => {
      if (/iphone/i.test(agent)) return 'iPhone';
      if (/ipad/i.test(agent)) return 'iPad';
      if (/android/i.test(agent)) return /mobile/i.test(agent) ? 'Android Telefoon' : 'Android Tablet';
      if (/windows/i.test(agent)) return 'Windows PC';
      if (/macintosh/i.test(agent)) return 'Mac';
      if (/linux/i.test(agent)) return 'Linux';
      return 'Computer';
    };

    // Wait 3 seconds of actual visible viewing so automated preview/security scanners are ignored
    const timer = window.setTimeout(async () => {
      if (loggedViewRef.current) return;
      if (document.visibilityState === 'hidden') return;
      loggedViewRef.current = true;

      try {
        const geo = await getUserGeoLocation();
        const sessionId = sessionStorage.getItem('boeken_analytics_session_id') || '';
        await transipPost('inkijk_view', {
          sessionId,
          bookSlug: isFragmentMode ? `fragment:${fragmentData?.slug || slug || ''}` : (book?.slug ?? 'de-geboorte-van-de-leeuw'),
          bookTitle: isFragmentMode ? (fragmentData?.title || 'Fragment') : (book?.title ?? 'De Geboorte van de Leeuw'),
          city: geo.city || 'Onbekend',
          country: geo.country || 'Nederland',
          lat: geo.lat ?? null,
          lng: geo.lng ?? null,
          deviceType: detectDevice(ua),
        });
      } catch {
        // Silent fail
      }
    }, 3000);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isFragmentMode, fragmentData?.slug, fragmentData?.title, slug, book?.slug, book?.title]);

  // Block Ctrl+S / Ctrl+P / Cmd+S / Cmd+P to protect sample content
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Initialize StPageFlip whenever paginated pages or dimensions change, preserving reading spot!
  useEffect(() => {
    const host = bookHostRef.current;
    if (!host || pages.length === 0) return;

    host.innerHTML = '';
    const bookEl = document.createElement('div');
    bookEl.className = 'inkijk-flipbook';
    bookEl.style.width = isPortraitViewport ? `${pageW}px` : `${pageW * 2}px`;
    bookEl.style.height = `${pageH}px`;

    const padX = pageW < 360 ? 22 : 34;
    const padTop = pageW < 360 ? 26 : 36;
    const padBottom = pageW < 360 ? 36 : 44;

    const pageNodes: HTMLElement[] = [];
    for (const pg of pages) {
      const pageDiv = document.createElement('div');
      pageDiv.className = `inkijk-page inkijk-page--${pg.kind}`;
      pageDiv.dataset.page = String(pg.pageNumber);
      if (pg.pageNumber === 1) {
        pageDiv.dataset.density = 'hard';
      }

      if (
        pg.kind === 'cover' ||
        pg.kind === 'fpi' ||
        pg.kind === 'fpi-left' ||
        pg.kind === 'fpi-right'
      ) {
        const inner = document.createElement('div');
        if (pg.kind === 'fpi-left' || pg.kind === 'fpi-right') {
          inner.className =
            pg.kind === 'fpi-left'
              ? 'epub-fullbleed epub-spread epub-spread--left'
              : 'epub-fullbleed epub-spread epub-spread--right';
        } else {
          inner.className = isFragmentMode
            ? 'epub-fullbleed epub-fullbleed--contain'
            : 'epub-fullbleed';
        }
        inner.innerHTML = pg.html;
        if (isFragmentMode || pg.kind === 'fpi-left' || pg.kind === 'fpi-right') {
          const origImg = inner.querySelector('img');
          if (origImg?.getAttribute('src')) {
            const bgImg = document.createElement('img');
            bgImg.src = origImg.getAttribute('src') || '';
            bgImg.alt = '';
            bgImg.setAttribute('aria-hidden', 'true');
            bgImg.className = 'epub-fullbleed-bg';
            bgImg.draggable = false;
            inner.insertBefore(bgImg, inner.firstChild);
          }
        }
        inner.querySelectorAll('img').forEach((im) => {
          im.draggable = false;
        });
        pageDiv.appendChild(inner);
      } else {
        const inner = document.createElement('div');
        inner.className =
          pg.kind === 'centered'
            ? 'epub-page-content epub-page-centered'
            : pg.kind === 'copyright'
            ? 'epub-page-content epub-page-copyright'
            : 'epub-page-content';
        inner.style.padding = `${padTop}px ${padX}px ${padBottom}px ${padX}px`;
        inner.style.fontSize = `${fontSize}px`;
        inner.style.fontFamily = FONT_FAMILIES[fontFamily].css;
        inner.style.lineHeight = '1.62';
        inner.innerHTML = pg.html;

        // Prevent image dragging & keep QR links clickable without triggering page flip
        inner.querySelectorAll('img').forEach((im) => {
          im.draggable = false;
        });
        inner.querySelectorAll('a.epub-qr-link').forEach((linkEl) => {
          linkEl.addEventListener('mousedown', (ev) => ev.stopPropagation());
          linkEl.addEventListener('touchstart', (ev) => ev.stopPropagation(), { passive: true });
          linkEl.addEventListener('click', (ev) => ev.stopPropagation());
        });

        pageDiv.appendChild(inner);

        // Subtle running page number at bottom (skip cover, fpi, and blank verso)
        if (pg.pageNumber > 1 && pg.kind !== 'blank') {
          const footer = document.createElement('div');
          footer.className = 'epub-page-footer';
          footer.textContent = String(pg.pageNumber);
          pageDiv.appendChild(footer);
        }
      }

      bookEl.appendChild(pageDiv);
      pageNodes.push(pageDiv);
    }

    host.appendChild(bookEl);

    // Restore reading position to the same section & relative offset
    const targetSectionStart = sectionStartPages[progressRef.current.sectionIndex] ?? 1;
    const sameSectionPages = pages.filter(
      (p) => p.sectionIndex === progressRef.current.sectionIndex
    );
    const offsetIndex = Math.round(
      progressRef.current.offsetRatio * Math.max(0, sameSectionPages.length - 1)
    );
    const restoredPage = Math.max(
      1,
      Math.min(pages.length, targetSectionStart + offsetIndex)
    );

    const pageFlip = new PageFlip(bookEl, {
      width: pageW,
      height: pageH,
      size: 'fixed',
      minWidth: pageW,
      maxWidth: pageW,
      minHeight: pageH,
      maxHeight: pageH,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: isPortraitViewport ? 520 : 720,
      usePortrait: isPortraitViewport,
      showCover: true,
      autoSize: false,
      showPageCorners: !isPortraitViewport,
      // On mobile portrait, disable StPageFlip's internal touch/click handlers (which conflict with tap zones
      // and cause flipPrev/bouncing bugs on iOS Safari) and handle both tap & swipe cleanly in React.
      useMouseEvents: !isPortraitViewport,
      disableFlipByClick: false,
      mobileScrollSupport: false,
      swipeDistance: 25,
      startPage: restoredPage - 1,
    });

    pageFlip.loadFromHTML(pageNodes);
    setCurrentPage(restoredPage);

    pageFlip.on('flip', (e) => {
      if (typeof e.data === 'number') {
        const nextPageNum = e.data + 1;
        setCurrentPage(nextPageNum);
        const pg = pages[e.data];
        if (pg) {
          const secPages = pages.filter((p) => p.sectionIndex === pg.sectionIndex);
          const idxInSec = secPages.findIndex((p) => p.pageNumber === pg.pageNumber);
          progressRef.current = {
            sectionIndex: pg.sectionIndex,
            offsetRatio:
              secPages.length > 1 ? Math.max(0, idxInSec) / (secPages.length - 1) : 0,
          };
        }
      }
    });

    pageFlip.on('changeState', (e) => {
      isFlippingRef.current = e.data === 'flipping';
    });

    pageFlipRef.current = pageFlip;

    return () => {
      isFlippingRef.current = false;
      pageFlipRef.current = null;
      try {
        pageFlip.destroy();
      } catch {
        // Ignore cleanup errors
      }
      if (host) host.innerHTML = '';
    };
  }, [pages, pageW, pageH, isPortraitViewport, fontSize, fontFamily, sectionStartPages]);

  const isSpread = !isPortraitViewport;
  const canGoPrev = currentPage > 1;
  const canGoNext = isSpread
    ? currentPage === 1 || currentPage + 1 < totalPages
    : currentPage < totalPages;

  const isFlippingRef = useRef<boolean>(false);

  const goNext = useCallback(() => {
    const pf = pageFlipRef.current;
    if (!pf || isFlippingRef.current) return;
    const curIdx = pf.getCurrentPageIndex();
    const maxIdx = Math.max(0, totalPages - 1);
    const hasNext = isSpread ? curIdx === 0 || curIdx + 2 <= maxIdx : curIdx < maxIdx;
    if (!hasNext) return;
    pf.flipNext('bottom');
  }, [totalPages, isSpread]);

  const goPrev = useCallback(() => {
    const pf = pageFlipRef.current;
    if (!pf || isFlippingRef.current) return;
    if (pf.getCurrentPageIndex() <= 0) return;
    pf.flipPrev('bottom');
  }, []);

  // Unified mobile portrait tap & swipe handler on the book stage:
  // - Tap right 40% -> next page, tap left 40% -> previous page, center 20% neutral
  // - Swipe left (>= 32px) -> next page, swipe right (>= 32px) -> previous page
  // Because StPageFlip's useMouseEvents is disabled in portrait mode, there is zero event conflict or page bouncing.
  const tapStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastTapFlipRef = useRef<number>(0);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isPortraitViewport) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, input, select, textarea')) {
        tapStartRef.current = null;
        return;
      }
      tapStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
    },
    [isPortraitViewport]
  );

  const handleStagePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!isPortraitViewport) return;
      const start = tapStartRef.current;
      tapStartRef.current = null;
      if (!start) return;

      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, input, select, textarea')) return;

      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const dt = Date.now() - start.time;

      if (showToc || showTypography || showShareModal) {
        if (Math.hypot(dx, dy) <= 16) {
          setShowToc(false);
          setShowTypography(false);
        }
        return;
      }

      const now = Date.now();
      if (now - lastTapFlipRef.current < 320) return;

      // 1. Horizontal swipe
      if (absDx >= 32 && absDx > absDy * 1.2 && dt < 700) {
        lastTapFlipRef.current = now;
        if (dx < 0) goNext();
        else goPrev();
        return;
      }

      // 2. Clean tap on left or right side of the screen
      if (Math.hypot(dx, dy) <= 18 && dt < 420) {
        const stageEl = stageRef.current;
        if (!stageEl) return;
        const rect = stageEl.getBoundingClientRect();
        if (rect.width <= 0) return;

        const ratio = (e.clientX - rect.left) / rect.width;
        if (ratio >= 0.6) {
          lastTapFlipRef.current = now;
          goNext();
        } else if (ratio <= 0.4) {
          lastTapFlipRef.current = now;
          goPrev();
        }
      }
    },
    [isPortraitViewport, goNext, goPrev, showToc, showTypography, showShareModal]
  );

  const jumpToPage = useCallback(
    (page: number) => {
      setShowToc(false);
      const clamped = Math.max(1, Math.min(totalPages, page));
      const idx = clamped - 1;
      const pf = pageFlipRef.current;
      if (!pf) return;
      const curIdx = pf.getCurrentPageIndex();
      if (Math.abs(idx - curIdx) <= 2) {
        pf.flip(idx, 'bottom');
      } else {
        pf.turnToPage(idx);
        setCurrentPage(clamped);
        const pg = pages[idx];
        if (pg) {
          progressRef.current = { sectionIndex: pg.sectionIndex, offsetRatio: 0 };
        }
      }
    },
    [totalPages, pages]
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Escape') {
        setShowToc(false);
        setShowTypography(false);
        setShowShareModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev]);

  // Auto-enter fullscreen on open (immediate attempt + first-interaction fallback for direct links) and exit on unmount
  useEffect(() => {
    const enterFs = () => {
      if (userExitedFullscreenRef.current || document.fullscreenElement) return;
      const target = document.documentElement;
      if (target?.requestFullscreen) {
        target.requestFullscreen().catch(() => {});
      }
    };

    enterFs();

    const onFirstGesture = () => {
      enterFs();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };

    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);

    return () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  // Fullscreen sync
  useEffect(() => {
    const onFsChange = () => {
      const nowFs = Boolean(document.fullscreenElement);
      setIsFullscreen(nowFs);
      if (!nowFs) {
        userExitedFullscreenRef.current = true;
      }
      setTimeout(() => {
        setViewport({ w: window.innerWidth, h: window.innerHeight });
      }, 120);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        userExitedFullscreenRef.current = false;
        await document.documentElement.requestFullscreen();
      } else {
        userExitedFullscreenRef.current = true;
        await document.exitFullscreen();
      }
    } catch {
      // Blocked by browser policy
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShareUrl(true);
      window.setTimeout(() => setCopiedShareUrl(false), 2200);
    } catch {
      // Fallback
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // Cancelled
      }
    }
    handleCopyShareLink();
  };

  // Theme classes
  const screenBgClass =
    theme === 'night'
      ? 'bg-[#111113] text-stone-200 reader-theme-night'
      : theme === 'sepia'
      ? 'bg-[#ebe0cb] text-stone-900 reader-theme-sepia'
      : 'bg-[#f1ede4] text-stone-900 reader-theme-day';

  const toolbarClass =
    theme === 'night'
      ? 'bg-[#1c1c1f]/90 border-white/10 text-stone-200'
      : theme === 'sepia'
      ? 'bg-[#e3d6bc]/90 border-stone-400/25 text-stone-800'
      : 'bg-white/85 border-stone-300/60 text-stone-800';

  const leftPage = isSpread && currentPage > 1 ? currentPage : null;
  const rightPage =
    isSpread && currentPage > 1
      ? Math.min(totalPages, currentPage + 1)
      : currentPage;

  const pageLabel = isSpread
    ? currentPage === 1
      ? `Omslag • Pagina 1 van ${totalPages}`
      : leftPage !== null && rightPage !== leftPage
      ? `Pagina ${leftPage}–${rightPage} van ${totalPages}`
      : `Pagina ${currentPage} van ${totalPages}`
    : `Pagina ${currentPage} van ${totalPages}`;

  const isAtSampleEnd = isSpread ? rightPage >= totalPages : currentPage >= totalPages;

  if (isFragmentMode && fragmentLoading) {
    return (
      <div className="min-h-screen w-full bg-[#161311] text-stone-200 flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-10 h-10 border-4 border-[#e0bd82]/25 border-t-[#e0bd82] rounded-full animate-spin" />
        <p className="font-serif text-sm text-stone-300">Boekje openen...</p>
      </div>
    );
  }

  if (isFragmentMode && fragmentNotFound) {
    return (
      <div className="min-h-screen w-full bg-[#161311] text-stone-200 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <BookOpen className="w-10 h-10 text-[#e0bd82]/70" />
        <h1 className="font-serif text-2xl font-bold text-white">Fragment niet gevonden</h1>
        <p className="text-sm text-stone-400 max-w-md">
          Dit fragment bestaat niet meer of het webadres is onvolledig.
        </p>
        <Link
          to="/fragmenten"
          className="px-5 py-2.5 rounded-full bg-[#e0bd82] text-black font-bold text-xs hover:bg-[#ebd09f] transition-colors"
        >
          Ga naar Fragmenten
        </Link>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className="h-[100dvh] sm:min-h-[100dvh] sm:h-auto w-full bg-gradient-to-br from-[#161311] via-[#1f1a17] to-[#0f0d0c] flex flex-col items-center justify-center p-0 sm:p-4 md:p-6 select-none overflow-hidden"
    >
      {/* EPUB Typography, Themes, Dropcap & StPageFlip styling */}
      <style>{`
        @media print { body { display: none !important; } }

        .inkijk-page {
          background: #fffdf9;
          color: #1c1917;
          overflow: hidden;
          box-shadow: inset 0 0 18px rgba(0, 0, 0, 0.04);
        }

        .reader-theme-sepia .inkijk-page {
          background: #f6eedc;
          color: #3a2e21;
        }

        .reader-theme-night .inkijk-page {
          background: #1a1a1d;
          color: #e4e0d8;
        }

        .epub-fullbleed {
          position: relative;
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #111;
          overflow: hidden;
        }
        .epub-fullbleed > div,
        .epub-fullbleed .fullpage-image,
        .epub-fullbleed .image-full {
          position: relative;
          z-index: 2;
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .epub-fullbleed img.epub-fullbleed-bg {
          position: absolute;
          inset: 0;
          z-index: 1;
          width: 100%;
          height: 100%;
          object-fit: cover;
          filter: blur(26px) brightness(0.55);
          transform: scale(1.12);
          pointer-events: none;
        }
        .epub-fullbleed img:not(.epub-fullbleed-bg) {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
          pointer-events: none;
          user-select: none;
          -webkit-user-drag: none;
        }
        .epub-fullbleed--contain {
          background: #0c0a09;
        }
        .epub-fullbleed--contain img:not(.epub-fullbleed-bg) {
          max-width: 100%;
          max-height: 100%;
          width: 100%;
          height: 100%;
          object-fit: contain;
        }
        .epub-spread {
          background: #0c0a09;
          overflow: hidden;
        }
        .epub-spread .th-6e46d8f2-0da5-4f5d-92ee-49e85b7eb49f,
        .epub-spread .fullpage-image,
        .epub-spread .image-full,
        .epub-spread .center {
          position: relative;
          z-index: 2;
          width: 100%;
          height: 100%;
          display: block;
        }
        .epub-spread img.epub-fullbleed-bg {
          position: absolute;
          top: 0;
          width: 200%;
          max-width: none;
          height: 100%;
          object-fit: cover;
          filter: blur(26px) brightness(0.55);
          transform: scale(1.06);
          transform-origin: center center;
          pointer-events: none;
        }
        .epub-spread img:not(.epub-fullbleed-bg) {
          position: absolute;
          top: 0;
          width: 200%;
          max-width: none;
          height: 100%;
          object-fit: contain;
          object-position: center center;
          display: block;
          pointer-events: none;
        }
        .epub-spread--left img.epub-fullbleed-bg,
        .epub-spread--left img:not(.epub-fullbleed-bg) {
          left: 0;
        }
        .epub-spread--right img.epub-fullbleed-bg,
        .epub-spread--right img:not(.epub-fullbleed-bg) {
          left: -100%;
        }

        .epub-page-content {
          width: 100%;
          height: 100%;
          box-sizing: border-box;
          text-align: justify;
          hyphens: auto;
          -webkit-hyphens: auto;
          overflow: hidden;
        }

        .epub-page-centered {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
        }

        .epub-page-copyright {
          display: flex;
          flex-direction: column;
          justify-content: flex-end;
          text-align: left;
        }

        .epub-page-copyright .copyrights {
          font-size: 0.72em;
          line-height: 1.5;
          opacity: 0.82;
        }

        .epub-page-copyright .copyrights p {
          margin: 0 0 0.65em 0;
        }

        .epub-page-copyright .copyrights p:last-child {
          margin-bottom: 0;
        }

        .epub-page-copyright .copyrights a {
          color: inherit;
          text-decoration: underline;
          text-underline-offset: 2px;
        }

        .epub-page-content h1 {
          font-size: 1.55em;
          font-weight: 700;
          line-height: 1.25;
          margin: 0 0 0.5em 0;
          text-align: center;
        }

        .epub-page-content h2 {
          font-size: 1.38em;
          font-weight: 600;
          font-style: italic;
          line-height: 1.3;
          margin: 0.2em 0 0.9em 0;
          text-align: center;
        }

        .epub-page-content h3 {
          font-size: 1.05em;
          font-weight: 500;
          font-style: italic;
          opacity: 0.8;
          margin: 0 0 1em 0;
          text-align: center;
        }

        .epub-page-content .chapter-title-card {
          margin-bottom: 1.1em;
          padding-bottom: 0.45em;
          border-bottom: 1px solid currentColor;
          border-color: rgba(154, 107, 76, 0.28);
        }

        .epub-page-content p {
          margin: 0 0 0.72em 0;
        }

        .epub-page-content p.epub-p-split {
          margin-bottom: 0;
        }

        .epub-page-content em {
          font-style: italic;
        }

        .epub-page-content .dropcap {
          float: left;
          font-size: 2.95em;
          line-height: 0.82;
          padding-top: 0.08em;
          padding-right: 0.12em;
          font-weight: 600;
          color: #9A6B4C;
        }

        .reader-theme-night .epub-page-content .dropcap {
          color: #e0bd82;
        }

        .epub-page-content .title-card {
          margin-bottom: 2em;
        }

        .epub-page-content .publisher-details {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.45em;
          font-size: 0.85em;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          opacity: 0.78;
        }

        .epub-page-content .publisher-logo img {
          max-height: 76px;
          width: auto;
          border-radius: 8px;
        }

        .epub-page-content .publisher-logo--seal img {
          width: 84px;
          height: 84px;
          max-height: 84px;
          object-fit: cover;
          border-radius: 9999px;
          box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
          border: 1.5px solid rgba(212, 175, 55, 0.45);
        }

        .epub-page-content .image {
          display: flex;
          justify-content: center;
          align-items: center;
          margin: 1em auto;
        }

        .epub-page-content .image img {
          max-width: 170px;
          max-height: 170px;
          width: auto !important;
          height: auto;
          border-radius: 10px;
          display: block;
        }

        /* Keep QR codes crisp and scannable even in Night mode */
        .reader-theme-night .epub-page-content .image img {
          background: #ffffff;
          padding: 8px;
          box-shadow: 0 4px 18px rgba(0, 0, 0, 0.45);
        }

        .epub-page-content a.epub-qr-link {
          display: inline-block;
          position: relative;
          z-index: 20;
          pointer-events: auto;
          cursor: pointer;
          transition: transform 160ms ease;
        }
        .epub-page-content a.epub-qr-link:hover {
          transform: scale(1.04);
        }

        .epub-page-content li {
          list-style: none;
          margin: 0 0 0.35em 0;
          font-size: 0.92em;
          text-align: left;
        }

        .epub-page-footer {
          position: absolute;
          bottom: 11px;
          left: 0;
          right: 0;
          text-align: center;
          font-size: 11px;
          opacity: 0.45;
          font-family: Georgia, serif;
          pointer-events: none;
        }

        @keyframes gentleMusicGlow {
          0%, 100% {
            box-shadow: 0 0 6px rgba(224, 189, 130, 0.22), 0 0 0 1px rgba(224, 189, 130, 0.42);
            background-color: rgba(224, 189, 130, 0.12);
          }
          50% {
            box-shadow: 0 0 18px rgba(224, 189, 130, 0.65), 0 0 34px rgba(224, 189, 130, 0.28), 0 0 0 1px rgba(224, 189, 130, 0.85);
            background-color: rgba(224, 189, 130, 0.26);
          }
        }
        .music-gentle-glow {
          animation: gentleMusicGlow 3.6s ease-in-out infinite;
        }

        @keyframes gentleMusicGlowLight {
          0%, 100% {
            box-shadow: 0 0 6px rgba(154, 107, 76, 0.25), 0 0 0 1px rgba(154, 107, 76, 0.55);
            background-color: rgba(154, 107, 76, 0.12);
          }
          50% {
            box-shadow: 0 0 16px rgba(180, 118, 46, 0.6), 0 0 28px rgba(212, 160, 84, 0.35), 0 0 0 1.5px rgba(154, 107, 76, 0.9);
            background-color: rgba(212, 160, 84, 0.28);
          }
        }
        .music-gentle-glow-light {
          animation: gentleMusicGlowLight 3.6s ease-in-out infinite;
        }

        /* Subtle spine crease inside open pages */
        .inkijk-page.--left::after {
          content: '';
          position: absolute;
          top: 0;
          right: 0;
          bottom: 0;
          width: 26px;
          background: linear-gradient(to left, rgba(0,0,0,0.16), rgba(0,0,0,0.04) 45%, transparent);
          pointer-events: none;
          z-index: 6;
        }

        .inkijk-page.--right::after {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          bottom: 0;
          width: 26px;
          background: linear-gradient(to right, rgba(0,0,0,0.14), rgba(0,0,0,0.04) 45%, transparent);
          pointer-events: none;
          z-index: 6;
        }
      `}</style>

      {/* Realistic iPad Hardware Bezel */}
      <div className="relative w-full max-w-[1280px] h-[100dvh] sm:h-[calc(100dvh-2rem)] md:h-[calc(100dvh-3rem)] sm:rounded-[34px] sm:p-[13px] md:p-[16px] bg-gradient-to-b from-[#2b2a29] via-[#181716] to-[#111010] sm:shadow-[0_32px_90px_rgba(0,0,0,0.8),inset_0_1px_1px_rgba(255,255,255,0.18)] sm:ring-1 sm:ring-white/10 flex flex-col">
        {/* Top-center iPad front camera */}
        <div className="hidden sm:flex items-center justify-center absolute top-[6px] left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div className="w-2 h-2 rounded-full bg-[#09090b] ring-1 ring-white/10 flex items-center justify-center">
            <div className="w-0.5 h-0.5 rounded-full bg-sky-900/80" />
          </div>
        </div>

        {/* iPad Display Screen */}
        <div
          className={`relative flex-1 flex flex-col sm:rounded-[22px] overflow-hidden transition-colors duration-300 ${screenBgClass}`}
        >
          {/* Persistent Album Audio Element (src managed imperatively so React re-renders never interrupt auto-advance) */}
          {isFragmentMode && albumTracks.length > 0 && (
            <audio
              ref={albumAudioRef}
              preload="none"
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                setAlbumProgress({ current: el.currentTime || 0, duration: el.duration || 0 });
                if (!albumListenRef.current.registered && el.currentTime >= 10 && currentAlbumTrack) {
                  albumListenRef.current.registered = true;
                  recordMusicPlay(
                    {
                      id: currentAlbumTrack.id,
                      title: currentAlbumTrack.title,
                      album: currentAlbumTrack.album,
                      folderName: currentAlbumTrack.foldername,
                    },
                    'mp3',
                    null,
                    false,
                    Math.floor(el.currentTime)
                  )
                    .then((recId) => {
                      if (recId) albumListenRef.current.recordId = recId;
                    })
                    .catch(() => {});
                }
              }}
              onEnded={(e) => {
                const el = e.currentTarget;
                const dur = Math.floor(el.duration || el.currentTime || 0);
                // Guard against spurious WebKit/iPadOS ended events before the track has actually played
                if (!el.duration || !isFinite(el.duration) || el.currentTime < Math.min(2, el.duration * 0.5)) {
                  return;
                }
                if (!albumListenRef.current.completed && currentAlbumTrack) {
                  albumListenRef.current.completed = true;
                  if (albumListenRef.current.recordId) {
                    updateMusicPlay(albumListenRef.current.recordId, true, dur).catch(() => {});
                  } else if (!albumListenRef.current.registered && dur > 0) {
                    albumListenRef.current.registered = true;
                    recordMusicPlay(
                      {
                        id: currentAlbumTrack.id,
                        title: currentAlbumTrack.title,
                        album: currentAlbumTrack.album,
                        folderName: currentAlbumTrack.foldername,
                      },
                      'mp3',
                      null,
                      true,
                      dur
                    ).catch(() => {});
                  }
                }
                if (albumTrackIndex + 1 < albumTracks.length) {
                  startAlbumTrackAtIndex(albumTrackIndex + 1);
                } else {
                  el.currentTime = 0;
                  setIsAlbumPlaying(false);
                  setIsAlbumCompleted(true);
                  transitionAlbumImageTo(
                    fragmentData?.album_cover_url || currentAlbumTrack?.cover_url
                  );
                }
              }}
            />
          )}

          {/* Book Reader GUI (fades out smoothly when Album view is active) */}
          <div
            className={`relative flex-1 flex flex-col min-h-0 transition-opacity duration-[1200ms] ease-in-out ${
              isAlbumViewOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
          >
          {/* Persistent Fragment Audio & Reflection Elements */}
          {isFragmentMode && fragmentData?.music_track_url && (
            <audio
              ref={fragmentAudioRef}
              src={fragmentData.music_track_url}
              preload="none"
              onTimeUpdate={(e) => handleChannelTimeUpdate(e.currentTarget, 'mp3', musicListenRef)}
              onEnded={(e) => handleChannelEnded(e.currentTarget, 'mp3', musicListenRef, setIsMusicPlaying)}
            />
          )}
          {isFragmentMode && fragmentData?.reflection_track_url && (
            <audio
              ref={fragmentReflectionRef}
              src={fragmentData.reflection_track_url}
              preload="none"
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration || 0;
                if (isFinite(dur) && dur > 0) {
                  setReflectionProgress((p) => ({ ...p, duration: dur }));
                }
              }}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                setReflectionProgress({
                  current: el.currentTime || 0,
                  duration: isFinite(el.duration) ? el.duration : 0,
                });
                handleChannelTimeUpdate(el, 'reflection', reflectionListenRef);
              }}
              onEnded={(e) => {
                setReflectionProgress((p) => ({ ...p, current: 0 }));
                setIsReflectionBarVisible(false);
                handleChannelEnded(e.currentTarget, 'reflection', reflectionListenRef, setIsReflectionPlaying);
              }}
            />
          )}

          {/* Top Apple Books Style Reader Toolbar */}
          <header
            className={`relative z-30 flex flex-col border-b backdrop-blur-md transition-colors duration-300 ${toolbarClass}`}
          >
            <div className="flex items-center justify-between px-3 sm:px-5 py-2.5 gap-2">
            {/* Left controls */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {(() => {
                const cameFromBooks =
                  new URLSearchParams(window.location.search).get('from') === 'boeken';
                return (
                  <button
                    type="button"
                    onClick={() => {
                      if (isFragmentMode && cameFromBooks) {
                        navigate('/boeken#kleine-bibliotheek');
                      } else if (isFragmentMode) {
                        window.location.href = 'https://paulvangeenen.nl/';
                      } else {
                        navigate(`/boeken/${book?.slug ?? 'de-geboorte-van-de-leeuw'}`);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                    title={
                      isFragmentMode && cameFromBooks
                        ? 'Terug naar Kleine Bibliotheek'
                        : isFragmentMode
                        ? 'Naar paulvangeenen.nl'
                        : 'Terug naar boekpagina'
                    }
                  >
                    <ArrowLeft className="w-4 h-4 shrink-0" />
                    {isFragmentMode && cameFromBooks ? (
                      <>
                        <span className="hidden sm:inline whitespace-nowrap">Terug naar boeken</span>
                        <span className="sm:hidden text-[11px]">Boeken</span>
                      </>
                    ) : isFragmentMode ? (
                      <>
                        <span className="hidden sm:inline whitespace-nowrap">Paul van Geenen.nl</span>
                        <span className="sm:hidden text-[11px]">Site</span>
                      </>
                    ) : (
                      <span className="hidden sm:inline">Terug</span>
                    )}
                  </button>
                );
              })()}

              <button
                type="button"
                onClick={() => {
                  setShowToc((v) => !v);
                  setShowTypography(false);
                  setShowShareModal(false);
                }}
                className={`inline-flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  showToc ? 'bg-earth-clay/20 text-earth-clay' : 'hover:bg-black/5'
                }`}
                title="Inhoudsopgave"
              >
                <List className="w-4 h-4" />
                <span className="hidden md:inline">Inhoud</span>
              </button>
            </div>

            {/* Center title */}
            <div className="flex flex-col items-center text-center min-w-0 flex-1 px-1">
              <span className="text-xs sm:text-sm font-serif font-semibold truncate max-w-full sm:max-w-[340px]">
                {isFragmentMode ? (fragmentData?.title || 'Fragment') : (book?.title ?? 'De Geboorte van de Leeuw')}
              </span>
              <span className="text-[10px] tracking-wide opacity-65 truncate max-w-full">
                {isFragmentMode ? (fragmentData?.subtitle || (isEbookStory ? 'eBook' : 'Fragment')) : 'Inkijkexemplaar'} • {pageLabel}
              </span>
            </div>

            {/* Right controls: (desktop landscape: Audio buttons), A- / A+, AA (Font & Theme), Deel, Fullscreen */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {!isPortraitViewport && isFragmentMode && (
                <div className="hidden md:flex items-center gap-1.5">
                  {fragmentData?.music_track_url && (
                    <button
                      type="button"
                      onClick={toggleFragmentMusic}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                        isMusicPlaying
                          ? theme === 'night'
                            ? 'bg-[#c69755] text-stone-950 border-[#e0bd82] shadow-[0_0_14px_rgba(224,189,130,0.45)]'
                            : 'bg-[#9A6B4C] text-white border-[#7c5338] shadow-[0_0_12px_rgba(154,107,76,0.4)]'
                          : theme === 'night'
                            ? 'music-gentle-glow border-[#e0bd82]/70 text-[#f3dfb8] hover:brightness-110'
                            : 'music-gentle-glow-light border-[#9A6B4C]/75 text-[#4a2e18] hover:brightness-95'
                      }`}
                      title={
                        isMusicPlaying
                          ? `Pauzeer muziek${fragmentData.music_track_title ? `: ${fragmentData.music_track_title}` : ''}`
                          : `Speel bijbehorende muziek${fragmentData.music_track_title ? `: ${fragmentData.music_track_title}` : ''}`
                      }
                    >
                      {isMusicPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Music className="w-3.5 h-3.5 shrink-0" />}
                      <span>{isMusicPlaying ? 'Pauzeer muziek' : 'Luister muziek'}</span>
                    </button>
                  )}
                  {fragmentData?.reflection_track_url && (
                    <button
                      type="button"
                      onClick={toggleFragmentReflection}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                        isReflectionPlaying
                          ? theme === 'night'
                            ? 'bg-[#c69755] text-stone-950 border-[#e0bd82] shadow-[0_0_14px_rgba(224,189,130,0.45)]'
                            : 'bg-[#9A6B4C] text-white border-[#7c5338] shadow-[0_0_12px_rgba(154,107,76,0.4)]'
                          : theme === 'night'
                            ? 'border-[#e0bd82]/55 text-[#f3dfb8] hover:bg-[#e0bd82]/10'
                            : 'border-[#9A6B4C]/60 text-[#4a2e18] hover:bg-[#9A6B4C]/10'
                      }`}
                      title={
                        isReflectionPlaying
                          ? 'Pauzeer podcast'
                          : 'Luister naar de podcast over dit verhaal'
                      }
                    >
                      {isReflectionPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Mic className="w-3.5 h-3.5 shrink-0" />}
                      <span>{isReflectionPlaying ? 'Pauzeer' : 'Podcast'}</span>
                    </button>
                  )}
                  {albumTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={openAlbumExperience}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                        isAlbumPlaying
                          ? theme === 'night'
                            ? 'bg-[#c69755] text-stone-950 border-[#e0bd82] shadow-[0_0_14px_rgba(224,189,130,0.45)]'
                            : 'bg-[#9A6B4C] text-white border-[#7c5338] shadow-[0_0_12px_rgba(154,107,76,0.4)]'
                          : theme === 'night'
                            ? 'border-[#e0bd82]/55 text-[#f3dfb8] hover:bg-[#e0bd82]/10'
                            : 'border-[#9A6B4C]/60 text-[#4a2e18] hover:bg-[#9A6B4C]/10'
                      }`}
                      title={
                        isAlbumPlaying
                          ? `Open albumspeler (${fragmentData?.music_album_title || 'Album'})`
                          : `Speel album: ${fragmentData?.music_album_title || 'Muziekalbum'}`
                      }
                    >
                      <Disc3 className={`w-3.5 h-3.5 shrink-0 ${isAlbumPlaying ? 'animate-spin' : ''}`} style={isAlbumPlaying ? { animationDuration: '6s' } : undefined} />
                      <span>{isAlbumPlaying ? 'Album speelt' : 'Speel album'}</span>
                    </button>
                  )}
                </div>
              )}
              <div className="hidden md:flex items-center gap-0.5 rounded-lg border border-current/15 px-1 py-0.5">
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                  disabled={fontSize <= 13}
                  className="px-2 py-1 rounded text-xs font-serif font-semibold disabled:opacity-35 hover:bg-black/5 transition-colors"
                  title="Kleiner lettertype"
                >
                  A<span className="text-[10px]">-</span>
                </button>
                <span className="text-[11px] font-medium px-1.5 min-w-[36px] text-center opacity-75">
                  {fontSize}px
                </span>
                <button
                  type="button"
                  onClick={() => setFontSize((s) => Math.min(24, s + 1))}
                  disabled={fontSize >= 24}
                  className="px-2 py-1 rounded text-sm font-serif font-semibold disabled:opacity-35 hover:bg-black/5 transition-colors"
                  title="Groter lettertype"
                >
                  A<span className="text-[10px]">+</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowTypography((v) => !v);
                  setShowToc(false);
                  setShowShareModal(false);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-serif font-bold tracking-tight transition-colors ${
                  showTypography ? 'bg-earth-clay/20 text-earth-clay' : 'hover:bg-black/5'
                }`}
                title="Lettertype, grootte en leesmodus"
              >
                <span className="text-xs">A</span>
                <span className="text-sm">A</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowShareModal(true);
                  setShowToc(false);
                  setShowTypography(false);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-black/5 transition-colors"
                title="Deel inkijkexemplaar op socials"
              >
                <Share2 className="w-4 h-4" />
                <span className="hidden sm:inline">Deel</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="hidden sm:inline-flex items-center justify-center p-1.5 rounded-lg hover:bg-black/5 transition-colors"
                title={isFullscreen ? 'Volledig scherm sluiten' : 'Volledig scherm'}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
            </div>

            {/* Clean centered audio row in portrait / small viewports so the top bar never crowds */}
            {isFragmentMode &&
              (fragmentData?.music_track_url || fragmentData?.reflection_track_url || albumTracks.length > 0) && (
                <div
                  className={`${
                    isPortraitViewport ? 'flex' : 'flex md:hidden'
                  } items-center justify-center flex-wrap gap-2 px-3 py-1.5 border-t border-current/10`}
                >
                  {fragmentData?.music_track_url && (
                    <button
                      type="button"
                      onClick={toggleFragmentMusic}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer border ${
                        isMusicPlaying
                          ? theme === 'night'
                            ? 'bg-[#c69755] text-stone-950 border-[#e0bd82] shadow-[0_0_14px_rgba(224,189,130,0.45)]'
                            : 'bg-[#9A6B4C] text-white border-[#7c5338] shadow-[0_0_12px_rgba(154,107,76,0.4)]'
                          : theme === 'night'
                            ? 'music-gentle-glow border-[#e0bd82]/70 text-[#f3dfb8] hover:brightness-110'
                            : 'music-gentle-glow-light border-[#9A6B4C]/75 text-[#4a2e18] hover:brightness-95'
                      }`}
                    >
                      {isMusicPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Music className="w-3.5 h-3.5 shrink-0" />}
                      <span>{isMusicPlaying ? 'Pauzeer muziek' : 'Luister muziek'}</span>
                    </button>
                  )}
                  {fragmentData?.reflection_track_url && (
                    <button
                      type="button"
                      onClick={toggleFragmentReflection}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer border ${
                        isReflectionPlaying
                          ? theme === 'night'
                            ? 'bg-[#c69755] text-stone-950 border-[#e0bd82] shadow-[0_0_14px_rgba(224,189,130,0.45)]'
                            : 'bg-[#9A6B4C] text-white border-[#7c5338] shadow-[0_0_12px_rgba(154,107,76,0.4)]'
                          : theme === 'night'
                            ? 'border-[#e0bd82]/55 text-[#f3dfb8] hover:bg-[#e0bd82]/10'
                            : 'border-[#9A6B4C]/60 text-[#4a2e18] hover:bg-[#9A6B4C]/10'
                      }`}
                    >
                      {isReflectionPlaying ? <Pause className="w-3.5 h-3.5 shrink-0" /> : <Mic className="w-3.5 h-3.5 shrink-0" />}
                      <span>{isReflectionPlaying ? 'Pauzeer' : 'Podcast'}</span>
                    </button>
                  )}
                  {albumTracks.length > 0 && (
                    <button
                      type="button"
                      onClick={openAlbumExperience}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer border ${
                        isAlbumPlaying
                          ? theme === 'night'
                            ? 'bg-[#c69755] text-stone-950 border-[#e0bd82] shadow-[0_0_14px_rgba(224,189,130,0.45)]'
                            : 'bg-[#9A6B4C] text-white border-[#7c5338] shadow-[0_0_12px_rgba(154,107,76,0.4)]'
                          : theme === 'night'
                            ? 'border-[#e0bd82]/55 text-[#f3dfb8] hover:bg-[#e0bd82]/10'
                            : 'border-[#9A6B4C]/60 text-[#4a2e18] hover:bg-[#9A6B4C]/10'
                      }`}
                    >
                      <Disc3 className={`w-3.5 h-3.5 shrink-0 ${isAlbumPlaying ? 'animate-spin' : ''}`} style={isAlbumPlaying ? { animationDuration: '6s' } : undefined} />
                      <span>{isAlbumPlaying ? 'Album speelt' : 'Speel album'}</span>
                    </button>
                  )}
                </div>
              )}
          </header>

          {/* Typography: Font Size, Font Family & Reading Theme Popover */}
          {showTypography && (
            <div
              className={`absolute top-14 right-3 sm:right-5 z-40 w-76 rounded-2xl shadow-2xl border p-4 backdrop-blur-xl ${
                theme === 'night'
                  ? 'bg-[#232326]/95 border-white/15 text-stone-100'
                  : 'bg-white/95 border-stone-200 text-stone-800'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-semibold uppercase tracking-wider opacity-70">
                  Weergave &amp; Tekstopmaak
                </span>
                <button
                  type="button"
                  onClick={() => setShowTypography(false)}
                  className="p-1 rounded-md opacity-60 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Font size */}
              <div className="mb-4">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="opacity-75">Lettergrootte</span>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{fontSize}px</span>
                    {fontSize !== 16 && (
                      <button
                        type="button"
                        onClick={() => setFontSize(16)}
                        className="inline-flex items-center gap-1 text-[11px] text-earth-clay hover:underline"
                      >
                        <RotateCcw className="w-3 h-3" /> Reset
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.max(13, s - 1))}
                    disabled={fontSize <= 13}
                    className="flex-1 py-2 rounded-xl border border-current/15 flex items-center justify-center gap-1.5 text-sm font-serif disabled:opacity-35 hover:bg-black/5"
                  >
                    A-
                  </button>
                  <button
                    type="button"
                    onClick={() => setFontSize((s) => Math.min(24, s + 1))}
                    disabled={fontSize >= 24}
                    className="flex-1 py-2 rounded-xl border border-current/15 flex items-center justify-center gap-1.5 text-base font-serif font-semibold disabled:opacity-35 hover:bg-black/5"
                  >
                    A+
                  </button>
                </div>
                <input
                  type="range"
                  min={13}
                  max={24}
                  step={1}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full mt-2.5 accent-[#9A6B4C]"
                  aria-label="Lettergrootte schuifregelaar"
                />
              </div>

              {/* Font family */}
              <div className="mb-4">
                <span className="flex items-center gap-1.5 text-xs opacity-75 mb-2">
                  <Type className="w-3.5 h-3.5" /> Lettertype
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(Object.keys(FONT_FAMILIES) as ReaderFont[]).map((fk) => (
                    <button
                      key={fk}
                      type="button"
                      onClick={() => setFontFamily(fk)}
                      style={{ fontFamily: FONT_FAMILIES[fk].css }}
                      className={`py-2 px-2 rounded-xl border text-xs font-medium transition-all ${
                        fontFamily === fk
                          ? 'border-[#9A6B4C] ring-2 ring-[#9A6B4C]/30 bg-[#9A6B4C]/10'
                          : 'border-current/15 opacity-75 hover:opacity-100'
                      }`}
                    >
                      {FONT_FAMILIES[fk].label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Paper theme */}
              <div>
                <span className="block text-xs opacity-75 mb-2">Leesmodus</span>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setTheme('day')}
                    className={`py-2 px-2 rounded-xl border text-xs font-medium flex flex-col items-center gap-1 transition-all ${
                      theme === 'day'
                        ? 'border-[#9A6B4C] ring-2 ring-[#9A6B4C]/30 bg-[#f8f6f1] text-stone-900'
                        : 'border-current/15 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    Dag
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('sepia')}
                    className={`py-2 px-2 rounded-xl border text-xs font-medium flex flex-col items-center gap-1 transition-all ${
                      theme === 'sepia'
                        ? 'border-[#9A6B4C] ring-2 ring-[#9A6B4C]/30 bg-[#efe6d5] text-stone-900'
                        : 'border-current/15 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Coffee className="w-4 h-4" />
                    Sepia
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('night')}
                    className={`py-2 px-2 rounded-xl border text-xs font-medium flex flex-col items-center gap-1 transition-all ${
                      theme === 'night'
                        ? 'border-[#9A6B4C] ring-2 ring-[#9A6B4C]/30 bg-[#18181b] text-stone-100'
                        : 'border-current/15 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    Nacht
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Slide-over Table of Contents */}
          {showToc && (
            <div className="absolute inset-y-0 left-0 z-40 w-72 sm:w-80 shadow-2xl border-r border-current/10 backdrop-blur-xl bg-inherit flex flex-col pt-14">
              <div className="flex items-center justify-between px-5 py-3 border-b border-current/10">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-earth-clay" />
                  <span className="text-sm font-serif font-semibold">Inhoudsopgave</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowToc(false)}
                  className="p-1 rounded-md opacity-60 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="flex-1 overflow-y-auto p-3 space-y-1">
                {tocEntries.map((ch) => {
                  const isActive =
                    currentPage === ch.page ||
                    (isSpread && (leftPage === ch.page || rightPage === ch.page));
                  return (
                    <button
                      key={ch.sectionIndex}
                      type="button"
                      onClick={() => jumpToPage(ch.page)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm flex items-center justify-between transition-colors ${
                        isActive
                          ? 'bg-earth-clay/15 text-earth-clay font-semibold'
                          : 'hover:bg-black/5'
                      }`}
                    >
                      <span className="truncate pr-3">{ch.title}</span>
                      <span className="text-xs opacity-55 shrink-0">p. {ch.page}</span>
                    </button>
                  );
                })}
              </nav>
              <div className="p-4 border-t border-current/10 text-[11px] opacity-65 leading-relaxed">
                Pas lettergrootte en lettertype aan via <strong>AA</strong> — de tekst vloeit automatisch mee over de pagina&apos;s. Tik of scan een QR-code om de soundtrack te horen.
              </div>
            </div>
          )}

          {/* Main Book Stage */}
          <div
            ref={stageRef}
            onPointerDownCapture={handleStagePointerDown}
            onPointerUpCapture={handleStagePointerUp}
            className={`relative flex-1 flex items-center justify-center overflow-hidden p-2 sm:p-5 md:p-6 ${
              isPortraitViewport ? 'touch-none select-none' : ''
            }`}
          >
            {/* Left / Right page-curl arrows (always clear and accessible on all devices) */}
            <button
              type="button"
              onClick={goPrev}
              disabled={!canGoPrev}
              aria-label="Vorige pagina"
              className={`flex absolute left-2 sm:left-4 md:left-5 top-1/2 -translate-y-1/2 z-20 w-9 h-9 sm:w-12 sm:h-12 rounded-full items-center justify-center backdrop-blur-md transition-all cursor-pointer disabled:opacity-0 disabled:pointer-events-none hover:scale-105 ${
                theme === 'night'
                  ? 'bg-[#26201a]/90 hover:bg-[#352c22] border border-[#e0bd82]/55 text-[#f3dfb8] shadow-[0_6px_22px_rgba(0,0,0,0.65)]'
                  : 'bg-white/90 hover:bg-white border border-[#9A6B4C]/45 text-[#4a2e18] shadow-[0_6px_20px_rgba(0,0,0,0.18)]'
              }`}
            >
              <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            <button
              type="button"
              onClick={goNext}
              disabled={!canGoNext}
              aria-label={currentPage === 1 ? 'Open boek en lees verder' : 'Volgende pagina'}
              className={`flex absolute z-20 items-center justify-center backdrop-blur-md transition-all cursor-pointer disabled:opacity-0 disabled:pointer-events-none hover:scale-105 ${
                currentPage === 1
                  ? `bottom-4 right-4 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:right-5 px-4 py-2.5 sm:px-5 sm:py-3 rounded-full gap-1.5 font-semibold text-xs sm:text-sm ${
                      theme === 'night'
                        ? 'music-gentle-glow bg-[#2b2218]/95 border border-[#e0bd82]/80 text-[#f7e7c6] shadow-[0_8px_28px_rgba(0,0,0,0.7)]'
                        : 'music-gentle-glow-light bg-white/95 border border-[#9A6B4C]/75 text-[#4a2e18] shadow-[0_8px_24px_rgba(0,0,0,0.2)]'
                    }`
                  : `right-2 sm:right-4 md:right-5 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-12 sm:h-12 rounded-full ${
                      theme === 'night'
                        ? 'bg-[#26201a]/90 hover:bg-[#352c22] border border-[#e0bd82]/55 text-[#f3dfb8] shadow-[0_6px_22px_rgba(0,0,0,0.65)]'
                        : 'bg-white/90 hover:bg-white border border-[#9A6B4C]/45 text-[#4a2e18] shadow-[0_6px_20px_rgba(0,0,0,0.18)]'
                    }`
              }`}
            >
              {currentPage === 1 && <span>Open boek</span>}
              <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
            </button>

            {/* StPageFlip Host */}
            <div
              ref={bookHostRef}
              className="flex items-center justify-center drop-shadow-[0_24px_50px_rgba(0,0,0,0.32)]"
            />
          </div>

          {/* End-of-sample subtle footer banner */}
          {isAtSampleEnd && (
            <div className="px-4 py-2 bg-earth-clay/15 border-t border-earth-clay/25 flex flex-wrap items-center justify-center gap-3 text-xs">
              {isFragmentMode ? (
                <>
                  <span className="font-medium">
                    {fragmentData?.subtitle
                      ? `${fragmentData.title} — ${fragmentData.subtitle}`
                      : `Einde van "${fragmentData?.title || 'dit fragment'}"`}
                  </span>
                  <Link
                    to="/boeken"
                    className="font-semibold text-earth-clay hover:underline"
                  >
                    Bekijk alle boeken van Paul van Geenen →
                  </Link>
                </>
              ) : (
                <>
                  <span className="font-medium">
                    Einde van het inkijkexemplaar — verder lezen vanaf hoofdstuk 4 (<em>Warm Porselein</em>) in het volledige boek.
                  </span>
                  <Link
                    to={`/boeken/${book?.slug ?? 'de-geboorte-van-de-leeuw'}`}
                    className="font-semibold text-earth-clay hover:underline"
                  >
                    Terug naar boekinformatie →
                  </Link>
                </>
              )}
            </div>
          )}

          {/* Share Modal */}
          {showShareModal && (
            <div
              onClick={() => setShowShareModal(false)}
              className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-2xl bg-[#1c1917] text-stone-100 border border-[#c6a26c]/25 shadow-2xl p-6"
              >
                <div className="flex items-start justify-between gap-3 pb-4 border-b border-white/10">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#c6a26c]/15 border border-[#c6a26c]/30 flex items-center justify-center text-[#e0bd82]">
                      <Share2 className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-serif text-lg font-semibold leading-tight">
                        {isEbookStory ? 'Deel eBook' : 'Deel inkijkexemplaar'}
                      </h3>
                      <p className="text-xs text-stone-400">
                        Directe link met mooie social-preview
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowShareModal(false)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-white/10 transition-colors"
                    aria-label="Sluiten"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Book preview card */}
                <div className="mt-4 p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-center gap-3.5">
                  <img
                    src={isFragmentMode ? (fragmentData?.cover_image || '/images/lion-books-og.jpg') : COVER_IMAGE_URL}
                    alt={isFragmentMode ? (fragmentData?.title || 'Fragment') : (book?.title ?? 'De Geboorte van de Leeuw')}
                    className="w-12 h-16 rounded-md object-cover shadow-md border border-white/15 shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="block text-[10px] font-semibold uppercase tracking-widest text-[#e0bd82]">
                      {isFragmentMode ? (fragmentData?.subtitle || (isEbookStory ? 'eBook' : 'Fragment')) : 'Inkijkexemplaar • Proloog + H1 t/m H3'}
                    </span>
                    <span className="block font-serif font-semibold text-sm text-white truncate mt-0.5">
                      {isFragmentMode ? (fragmentData?.title || 'Fragment') : (book?.title ?? 'De Geboorte van de Leeuw')}
                    </span>
                    <span className="block text-xs text-stone-400">
                      {isFragmentMode ? (fragmentData?.author || 'Paul van Geenen') : 'Paul van Geenen'} • Lion Books Publishing
                    </span>
                  </div>
                </div>

                {/* URL box */}
                <div className="mt-4">
                  <span className="block text-[10px] font-semibold uppercase tracking-widest text-stone-400 mb-1.5">
                    {isEbookStory ? 'Link naar eBook:' : 'Link naar inkijkexemplaar:'}
                  </span>
                  <div className="px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 text-xs font-mono text-[#e0bd82] truncate select-all">
                    {shareUrl}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="mt-4 space-y-2.5">
                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#e0bd82] hover:bg-[#ebd09f] text-stone-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    {copiedShareUrl ? (
                      <>
                        <Check className="w-4 h-4" />
                        <span>Link gekopieerd!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Kopieer link naar klembord</span>
                      </>
                    )}
                  </button>

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 rounded-xl bg-[#1a472a] hover:bg-[#215935] border border-[#2d7a49]/50 text-[#6ee79b] font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Deel direct via WhatsApp</span>
                  </a>

                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="w-full py-2.5 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 text-stone-100 font-medium text-sm flex items-center justify-center gap-2 transition-colors"
                  >
                    <Share2 className="w-4 h-4 text-[#e0bd82]" />
                    <span>Deel via app...</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Reflection Timeline Bar (docked neatly above bottom scrubber without crowding top nav) */}
          {isFragmentMode && fragmentData?.reflection_track_url && isReflectionBarVisible && (
            <div
              className={`relative z-30 px-3 sm:px-8 py-2 border-t backdrop-blur-md flex items-center gap-2.5 sm:gap-3.5 ${toolbarClass}`}
            >
              <button
                type="button"
                onClick={toggleFragmentReflection}
                className={`p-1.5 rounded-full shrink-0 transition-all cursor-pointer border ${
                  isReflectionPlaying
                    ? theme === 'night'
                      ? 'bg-[#c69755] text-stone-950 border-[#e0bd82]'
                      : 'bg-[#9A6B4C] text-white border-[#7c5338]'
                    : theme === 'night'
                      ? 'border-[#e0bd82]/60 text-[#f3dfb8] hover:bg-[#e0bd82]/10'
                      : 'border-[#9A6B4C]/60 text-[#4a2e18] hover:bg-[#9A6B4C]/10'
                }`}
                aria-label={isReflectionPlaying ? 'Pauzeer' : 'Speel Podcast'}
              >
                {isReflectionPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>

              <div className="hidden sm:flex items-center gap-1.5 shrink-0 text-xs font-semibold opacity-85">
                <Mic className="w-3.5 h-3.5 text-[#c69755]" />
                <span>Podcast</span>
              </div>

              <span className="text-[11px] font-mono opacity-75 shrink-0 tabular-nums">
                {formatAudioTime(reflectionProgress.current)}
              </span>

              <input
                type="range"
                min={0}
                max={reflectionProgress.duration > 0 ? reflectionProgress.duration : 100}
                step={0.5}
                value={Math.min(
                  reflectionProgress.current,
                  reflectionProgress.duration > 0 ? reflectionProgress.duration : 100
                )}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (fragmentReflectionRef.current) {
                    fragmentReflectionRef.current.currentTime = val;
                    setReflectionProgress((p) => ({ ...p, current: val }));
                  }
                }}
                className="flex-1 h-1.5 accent-[#c69755] cursor-pointer"
                aria-label="Reflectie tijdlijn"
              />

              <span className="text-[11px] font-mono opacity-75 shrink-0 tabular-nums">
                {formatAudioTime(reflectionProgress.duration)}
              </span>

              <button
                type="button"
                onClick={closeReflectionBar}
                className="p-1 rounded-lg opacity-60 hover:opacity-100 hover:bg-black/10 transition-opacity shrink-0 cursor-pointer"
                title="Sluit reflectie-tijdlijn"
                aria-label="Sluit reflectie-tijdlijn"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Bottom Apple Books Scrubber Bar */}
          <footer
            className={`relative z-30 px-4 sm:px-8 py-2.5 border-t backdrop-blur-md flex items-center gap-3 sm:gap-5 ${toolbarClass}`}
          >
            <button
              type="button"
              onClick={goPrev}
              disabled={!canGoPrev}
              className="sm:hidden p-1.5 rounded-lg disabled:opacity-30"
              aria-label="Vorige pagina"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="text-[11px] font-medium opacity-65 shrink-0 hidden sm:inline">
              p. 1
            </span>

            <input
              type="range"
              min={1}
              max={totalPages}
              value={currentPage}
              onChange={(e) => jumpToPage(Number(e.target.value))}
              className="flex-1 h-1.5 accent-[#9A6B4C] cursor-pointer"
              aria-label="Paginaschuifregelaar"
            />

            <span className="text-[11px] font-medium opacity-65 shrink-0">
              {currentPage} / {totalPages}
            </span>

            <button
              type="button"
              onClick={goNext}
              disabled={!canGoNext}
              className="sm:hidden p-1.5 rounded-lg disabled:opacity-30"
              aria-label="Volgende pagina"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </footer>
          </div>

          {/* Fullscreen Album View Overlay (fades in smoothly over Book GUI) */}
          {isFragmentMode && albumTracks.length > 0 && (
            <div
              className={`absolute inset-0 z-40 flex flex-col justify-between bg-[#0c0a09] text-white transition-opacity duration-[1200ms] ease-in-out ${
                isAlbumViewOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              {/* Background Track / Album Cover Image (iPad-safe A/B GPU cross-dissolve, never dips to black) */}
              {albumLayerAUrl && (
                <img
                  src={albumLayerAUrl}
                  alt=""
                  aria-hidden="true"
                  style={{ willChange: 'opacity', transform: 'translateZ(0)' }}
                  className={`absolute inset-0 w-full h-full ${
                    albumLayerAVisible
                      ? 'opacity-100 transition-opacity duration-[1800ms] ease-in-out'
                      : 'opacity-0 transition-none'
                  } ${
                    isAlbumCompleted && activeAlbumLayer === 'A'
                      ? 'object-cover blur-2xl scale-110 brightness-50'
                      : 'object-cover'
                  } ${activeAlbumLayer === 'A' ? 'z-[2]' : 'z-[1]'}`}
                />
              )}
              {albumLayerBUrl && (
                <img
                  src={albumLayerBUrl}
                  alt=""
                  aria-hidden="true"
                  style={{ willChange: 'opacity', transform: 'translateZ(0)' }}
                  className={`absolute inset-0 w-full h-full ${
                    albumLayerBVisible
                      ? 'opacity-100 transition-opacity duration-[1800ms] ease-in-out'
                      : 'opacity-0 transition-none'
                  } ${
                    isAlbumCompleted && activeAlbumLayer === 'B'
                      ? 'object-cover blur-2xl scale-110 brightness-50'
                      : 'object-cover'
                  } ${activeAlbumLayer === 'B' ? 'z-[2]' : 'z-[1]'}`}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/75" />

              {/* Top bar: Terug naar boek */}
              <div className="relative z-10 flex items-center justify-between px-4 sm:px-6 py-4">
                <button
                  type="button"
                  onClick={() => setIsAlbumViewOpen(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black/55 hover:bg-black/75 border border-white/20 text-xs sm:text-sm font-semibold text-white backdrop-blur-md transition-all cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Terug naar het boek</span>
                </button>

                <div className="text-right">
                  <div className="text-[10px] uppercase tracking-[0.2em] text-[#e0bd82] font-semibold">
                    Soundtrack Album
                  </div>
                  <div className="text-xs sm:text-sm font-serif font-semibold text-white/95">
                    {fragmentData?.music_album_title}
                  </div>
                </div>
              </div>

              {/* Center Album Cover when album finishes */}
              {isAlbumCompleted && fragmentData?.album_cover_url && (
                <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center gap-4 transition-opacity duration-[1200ms] ease-in-out opacity-100">
                  <img
                    src={fragmentData.album_cover_url}
                    alt={fragmentData?.music_album_title || 'Album cover'}
                    className="w-48 h-48 sm:w-64 sm:h-64 rounded-2xl object-cover shadow-[0_24px_60px_rgba(0,0,0,0.85)] border border-[#e0bd82]/35"
                  />
                  <div className="space-y-1">
                    <div className="text-[11px] uppercase tracking-[0.2em] text-[#e0bd82] font-semibold">
                      Einde van het album
                    </div>
                    <h2 className="text-xl sm:text-2xl font-serif font-bold text-white">
                      {fragmentData?.music_album_title}
                    </h2>
                  </div>
                </div>
              )}

              {/* Bottom Player Controls */}
              <div className="relative z-10 px-4 sm:px-8 pb-6 sm:pb-8 pt-4 max-w-2xl w-full mx-auto space-y-4">
                {!isAlbumCompleted && (
                  <div className="text-center space-y-1">
                    <div className="text-[11px] uppercase tracking-widest text-white/65">
                      Nummer {albumTrackIndex + 1} van {albumTracks.length}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-serif font-bold text-white drop-shadow">
                      {currentAlbumTrack?.title}
                    </h2>
                  </div>
                )}

                {/* Progress bar */}
                {!isAlbumCompleted && (
                  <div className="space-y-1.5">
                    <input
                      type="range"
                      min={0}
                      max={albumProgress.duration || 100}
                      value={Math.min(albumProgress.current, albumProgress.duration || 100)}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (albumAudioRef.current) {
                          albumAudioRef.current.currentTime = val;
                          setAlbumProgress((p) => ({ ...p, current: val }));
                        }
                      }}
                      className="w-full h-1.5 accent-[#e0bd82] cursor-pointer"
                    />
                    <div className="flex justify-between text-[11px] text-white/65 font-mono">
                      <span>{formatAudioTime(albumProgress.current)}</span>
                      <span>{formatAudioTime(albumProgress.duration)}</span>
                    </div>
                  </div>
                )}

                {/* Controls */}
                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    disabled={albumTrackIndex === 0 && !isAlbumCompleted}
                    onClick={() => startAlbumTrackAtIndex(Math.max(0, albumTrackIndex - 1))}
                    className="p-3 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 text-white transition-all cursor-pointer"
                    aria-label="Vorig nummer"
                  >
                    <SkipBack className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={toggleAlbumPlayPause}
                    className="p-4 rounded-full bg-[#e0bd82] hover:bg-[#edd09c] text-stone-950 shadow-[0_0_24px_rgba(224,189,130,0.45)] transition-all cursor-pointer"
                    aria-label={isAlbumPlaying ? 'Pauzeer album' : 'Speel album'}
                  >
                    {isAlbumPlaying ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
                  </button>

                  <button
                    type="button"
                    disabled={albumTrackIndex >= albumTracks.length - 1 || isAlbumCompleted}
                    onClick={() =>
                      startAlbumTrackAtIndex(Math.min(albumTracks.length - 1, albumTrackIndex + 1))
                    }
                    className="p-3 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30 text-white transition-all cursor-pointer"
                    aria-label="Volgend nummer"
                  >
                    <SkipForward className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
