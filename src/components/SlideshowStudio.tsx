import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Images,
  Smartphone,
  Monitor,
  Upload,
  RefreshCw,
  Search,
  Trash2,
  Play,
  Pause,
  X,
  Loader2,
  Eye,
  Film,
  Image as ImageIcon,
  Music,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  FolderOpen,
  Download,
  Scissors,
  Sliders,
  ArrowLeft,
  Camera,
} from 'lucide-react';
import {
  exportTrackMasterVideo,
  convertLandscapeVideoToPortrait,
  cropSteadyClipToPortrait,
  triggerBlobDownload,
  type ExportSlideInput,
} from '../lib/slideshowVideoExporter';
import { TrackSlideshowLayer, type SlideshowMediaItem } from './TrackSlideshowLayer';

interface TrackSummary {
  folder: string;
  trackNumber: number | null;
  title: string;
  hasSrt: boolean;
  srtFile: string | null;
  hasTxt: boolean;
  audioUrl: string | null;
  coverUrl: string | null;
  portraitCount: number;
  landscapeCount: number;
}

interface SlideMedia {
  mmSs: string;
  filename: string;
  url: string;
  type: 'image' | 'video';
  ext: string;
  size: number;
  updatedAt?: string;
}

interface LyricCue {
  index: number;
  startSeconds: number;
  endSeconds: number;
  mmSs: string;
  text: string;
  sectionId: number;
  sectionType: string;
  sectionLabel: string;
  portrait: SlideMedia | null;
  landscape: SlideMedia | null;
}

interface TrackDetail {
  folder: string;
  title: string;
  srtFile: string | null;
  txtFile: string | null;
  audioUrl: string | null;
  coverUrl: string | null;
  landscapeCoverUrl?: string | null;
  portraitCoverUrl?: string | null;
  hasSlideshowDir: boolean;
  portraitCount: number;
  landscapeCount: number;
  cues: LyricCue[];
}

const IS_LOCAL =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

const API_BASE = IS_LOCAL
  ? 'https://paulvangeenen.nl/api/slideshow_studio.php'
  : '/api/slideshow_studio.php';

const MEDIA_ORIGIN = IS_LOCAL ? 'https://paulvangeenen.nl' : '';

const ACCEPT_MEDIA = 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/quicktime,video/webm,.jpg,.jpeg,.png,.webp,.gif,.mp4,.mov,.webm';

const TARGET_DIMENSIONS = {
  portrait: { width: 1080, height: 1920 }, // Exact 9:16
  landscape: { width: 1920, height: 1080 }, // Exact 16:9
} as const;

/**
 * Renders any static image (JPG/PNG/WebP) to exact 9:16 (1080x1920) for Portrait
 * or exact 16:9 (1920x1080) for Landscape using high-quality cover-crop framing.
 * Slightly upper-weighted vertical framing protects faces/heads from being clipped.
 */
async function renderImageToExactAspect(
  source: File | Blob,
  orientation: 'portrait' | 'landscape'
): Promise<File> {
  const { width: targetW, height: targetH } = TARGET_DIMENSIONS[orientation];
  const targetRatio = targetW / targetH;

  const objectUrl = URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Kon afbeelding niet inlezen voor bijsnijden.'));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error('Ongeldige afbeeldingsafmetingen.');
    }

    const srcRatio = srcW / srcH;
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (srcRatio > targetRatio) {
      // Source is wider than target -> crop left & right evenly
      sw = srcH * targetRatio;
      sx = (srcW - sw) / 2;
    } else if (srcRatio < targetRatio) {
      // Source is taller than target -> crop top & bottom (slightly upper-weighted to preserve faces)
      sh = srcW / targetRatio;
      const verticalBias = orientation === 'landscape' ? 0.38 : 0.42;
      sy = (srcH - sh) * verticalBias;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context niet beschikbaar.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Kon gerenderde afbeelding niet exporteren.'))),
        'image/jpeg',
        0.92
      );
    });

    return new File([blob], `slide_${orientation}.jpg`, { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function isStaticImageFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (type === 'image/gif' || name.endsWith('.gif')) return false;
  return (
    type.startsWith('image/') ||
    /\.(jpe?g|png|webp)$/i.test(name)
  );
}

function toFullMediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${MEDIA_ORIGIN}${url}`;
}

async function downloadSlideMedia(media: SlideMedia): Promise<void> {
  const fullUrl = toFullMediaUrl(media.url);
  if (!fullUrl) return;
  const filename = media.filename || `slide.${media.type === 'video' ? 'mp4' : 'jpg'}`;
  try {
    const res = await fetch(fullUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    triggerBlobDownload(blob, filename);
  } catch {
    const a = document.createElement('a');
    a.href = fullUrl;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

async function downloadVideoLastFrame(media: SlideMedia): Promise<void> {
  const fullUrl = toFullMediaUrl(media.url);
  if (!fullUrl) return;

  const res = await fetch(fullUrl);
  if (!res.ok) throw new Error(`Kon video niet ophalen (HTTP ${res.status})`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);

  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        cleanup();
        reject(new Error('Kon video metadata niet laden'));
      };
      const cleanup = () => {
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('error', onErr);
      };
      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('error', onErr);
    });

    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    const targetTime = Math.max(0, duration - 0.03);

    if (targetTime > 0) {
      await new Promise<void>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener('seeked', onSeeked);
          resolve();
        };
        video.addEventListener('seeked', onSeeked);
        video.currentTime = targetTime;
      });
      await new Promise((r) => setTimeout(r, 40));
    }

    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas niet beschikbaar');
    ctx.drawImage(video, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Kon afbeelding niet genereren'))),
        'image/png'
      );
    });

    const baseName = (media.filename || 'video').replace(/\.[^.]+$/, '');
    triggerBlobDownload(pngBlob, `${baseName}_laatste_frame.png`);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function MediaSlot({
  orientation,
  media,
  busy,
  onUpload,
  onDelete,
  onPreview,
}: {
  orientation: 'portrait' | 'landscape';
  media: SlideMedia | null;
  busy: boolean;
  onUpload: (file: File) => void;
  onDelete: () => void;
  onPreview: (media: SlideMedia) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [extractingFrame, setExtractingFrame] = useState(false);

  const isPortrait = orientation === 'portrait';
  const boxSizeClass = isPortrait ? 'w-[76px] h-[112px]' : 'w-[144px] h-[86px]';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUpload(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUpload(file);
    }
  };

  const fullSrc = media ? toFullMediaUrl(media.url) : '';

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!media || !fullSrc) return;
    await downloadSlideMedia(media);
  };

  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_MEDIA}
        onChange={handleFileChange}
        className="hidden"
      />

      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
        }}
        onDrop={handleDrop}
        onClick={() => {
          if (busy) return;
          if (media) {
            onPreview(media);
          } else {
            inputRef.current?.click();
          }
        }}
        className={`relative group rounded-xl overflow-hidden border transition-all cursor-pointer select-none flex items-center justify-center ${boxSizeClass} ${
          dragOver
            ? 'border-earth-gold bg-earth-gold/20 scale-[1.03] shadow-lg shadow-earth-gold/20'
            : media
              ? 'border-earth-gold/50 bg-black shadow-md shadow-black/40'
              : 'border-dashed border-white/20 bg-white/[0.03] hover:border-earth-gold/60 hover:bg-earth-gold/[0.07]'
        }`}
        title={
          media
            ? `Klik om te bekijken • Sleep een nieuw bestand om te vervangen`
            : `Klik of sleep een ${isPortrait ? 'Portrait' : 'Landscape'} afbeelding of video`
        }
      >
        {busy ? (
          <div className="flex flex-col items-center justify-center gap-1 text-earth-gold">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span className="text-[9px] uppercase tracking-wider font-semibold">Opslaan…</span>
          </div>
        ) : media ? (
          <>
            {media.type === 'video' ? (
              <video
                src={`${fullSrc}#t=0.3`}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={fullSrc}
                alt=""
                loading="lazy"
                className="w-full h-full object-cover"
              />
            )}

            {/* Type badge top-left */}
            <div className="absolute top-1 left-1 z-10 px-1.5 py-0.5 rounded bg-black/75 border border-white/15 flex items-center gap-0.5 text-[9px] font-bold uppercase text-white/90">
              {media.type === 'video' ? (
                <Film className="w-2.5 h-2.5 text-amber-300" />
              ) : (
                <ImageIcon className="w-2.5 h-2.5 text-emerald-300" />
              )}
            </div>

            {/* Hover action bar */}
            <div className="absolute inset-0 bg-black/65 opacity-0 group-hover:opacity-100 transition-opacity flex flex-wrap content-center items-center justify-center gap-1.5 p-1.5 z-20">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPreview(media);
                }}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer"
                title="Bekijken"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="p-1.5 rounded-lg bg-emerald-600/85 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                title="Downloaden"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              {media.type === 'video' && (
                <button
                  type="button"
                  disabled={extractingFrame}
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (extractingFrame) return;
                    setExtractingFrame(true);
                    try {
                      await downloadVideoLastFrame(media);
                    } catch (err: any) {
                      alert(err?.message || 'Kon laatste frame niet downloaden.');
                    } finally {
                      setExtractingFrame(false);
                    }
                  }}
                  className="p-1.5 rounded-lg bg-sky-600/85 hover:bg-sky-500 text-white transition-colors cursor-pointer disabled:opacity-50"
                  title="Laatste frame downloaden (PNG)"
                >
                  {extractingFrame ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  inputRef.current?.click();
                }}
                className="p-1.5 rounded-lg bg-earth-gold/80 hover:bg-earth-gold text-black transition-colors cursor-pointer"
                title="Vervangen"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                className="p-1.5 rounded-lg bg-rose-600/85 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                title="Verwijderen"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center gap-1 text-white/40 group-hover:text-earth-gold transition-colors px-1 text-center">
            {isPortrait ? <Smartphone className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
            <span className="text-[10px] font-medium leading-tight">
              {isPortrait ? 'Portrait' : 'Landscape'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

export function SlideshowStudio() {
  const [tracks, setTracks] = useState<TrackSummary[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(true);
  const [trackSearch, setTrackSearch] = useState('');
  const [onlyWithSrt, setOnlyWithSrt] = useState(true);

  const [selectedFolder, setSelectedFolder] = useState<string>('');
  const [trackDetail, setTrackDetail] = useState<TrackDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [selectedCueIndex, setSelectedCueIndex] = useState<number | null>(null);
  const [cueFilter, setCueFilter] = useState<'all' | 'filled' | 'empty'>('all');
  const [busySlots, setBusySlots] = useState<Record<string, boolean>>({});
  const [batchResizing, setBatchResizing] = useState(false);

  // Master Export (16:9 / 9:16) & Landscape->Portrait Converter state
  const [exportModal, setExportModal] = useState<'master16x9' | 'master9x16' | 'converter16to9' | null>(null);
  const [converterFile, setConverterFile] = useState<File | null>(null);
  const [converterMode, setConverterMode] = useState<'smart' | 'center' | 'manual'>('smart');
  const [converterFocalX, setConverterFocalX] = useState<number>(0.5);
  const converterFocalXRef = useRef<number>(0.5);
  const [exportRunning, setExportRunning] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    phase: string;
    percent: number;
    currentSec: number;
    totalSec: number;
  } | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const exportFullFrameCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const converterInputRef = useRef<HTMLInputElement | null>(null);

  // Live Studio Preview Player state (Portrait / Landscape with timeline scrubbing)
  const [studioPreviewOpen, setStudioPreviewOpen] = useState(false);
  const [studioPreviewOrientation, setStudioPreviewOrientation] = useState<'landscape' | 'portrait'>('landscape');
  const [studioPreviewPlaying, setStudioPreviewPlaying] = useState(false);
  const [studioPreviewTime, setStudioPreviewTime] = useState(0);
  const [studioPreviewDuration, setStudioPreviewDuration] = useState(0);
  const studioPreviewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [steadyCropCue, setSteadyCropCue] = useState<LyricCue | null>(null);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    media: SlideMedia;
    lyric: string;
    orientation: 'portrait' | 'landscape';
  } | null>(null);
  const [previewDuration, setPreviewDuration] = useState<number | null>(null);
  const [previewCurrentTime, setPreviewCurrentTime] = useState<number>(0);

  const formatDurationSec = (sec: number | null) => {
    if (sec === null || !isFinite(sec) || sec < 0) return '…';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const tenths = Math.floor((sec % 1) * 10);
    return m > 0
      ? `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      : `${s},${tenths}s`;
  };

  // Subtle audio audition state (optional play from any lyric line)
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingCueIndex, setPlayingCueIndex] = useState<number | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3800);
  };

  const fetchTracks = async (autoSelect = false) => {
    setLoadingTracks(true);
    try {
      const res = await fetch(`${API_BASE}?action=list_tracks&_=${Date.now()}`);
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Kon tracks niet laden.');
      const list: TrackSummary[] = data.tracks || [];
      setTracks(list);

      if (autoSelect && !selectedFolder && list.length > 0) {
        const lonely = list.find((t) => t.folder.toLowerCase().includes('lonely christmas'));
        const firstWithSrt = list.find((t) => t.hasSrt);
        const initial = lonely || firstWithSrt || list[0];
        if (initial) {
          setSelectedFolder(initial.folder);
        }
      }
    } catch (err: any) {
      showToast('err', err.message || 'Fout bij ophalen van muziekmappen.');
    } finally {
      setLoadingTracks(false);
    }
  };

  const fetchTrackDetail = async (folder: string) => {
    if (!folder) return;
    setLoadingDetail(true);
    stopAudio();
    try {
      const res = await fetch(
        `${API_BASE}?action=get_track&folder=${encodeURIComponent(folder)}&_=${Date.now()}`
      );
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Kon trackdetails niet laden.');
      setTrackDetail(data.track);
      setSelectedCueIndex(null);
    } catch (err: any) {
      showToast('err', err.message || 'Fout bij laden van songtekst/SRT.');
      setTrackDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    fetchTracks(true);
  }, []);

  useEffect(() => {
    if (selectedFolder) {
      fetchTrackDetail(selectedFolder);
    }
  }, [selectedFolder]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setPlayingCueIndex(null);
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const handleTogglePlayCue = (cue: LyricCue) => {
    if (!trackDetail?.audioUrl) return;
    const audio = audioRef.current;
    if (!audio) return;

    if (playingCueIndex === cue.index && !audio.paused) {
      audio.pause();
      setPlayingCueIndex(null);
      return;
    }

    const fullAudioUrl = toFullMediaUrl(trackDetail.audioUrl);
    if (audio.src !== fullAudioUrl) {
      audio.src = fullAudioUrl;
    }
    try {
      audio.currentTime = Math.max(0, cue.startSeconds);
    } catch {
      // ignore if metadata not yet loaded
    }
    audio.play().catch(() => {});
    setPlayingCueIndex(cue.index);
  };

  const handleUploadSlot = async (
    cue: LyricCue,
    orientation: 'portrait' | 'landscape',
    file: File
  ) => {
    if (!trackDetail) return;
    const slotKey = `${cue.mmSs}:${orientation}`;
    setBusySlots((prev) => ({ ...prev, [slotKey]: true }));

    try {
      // Automatisch bijsnijden & renderen naar exact 9:16 (Portrait) of 16:9 (Landscape) voor foto's
      let fileToUpload: File = file;
      let wasRendered = false;
      if (isStaticImageFile(file)) {
        fileToUpload = await renderImageToExactAspect(file, orientation);
        wasRendered = true;
      }

      const formData = new FormData();
      formData.append('action', 'upload');
      formData.append('folder', trackDetail.folder);
      formData.append('orientation', orientation);
      formData.append('mmSs', cue.mmSs);
      formData.append('lyricText', cue.text);
      formData.append('file', fileToUpload);

      const res = await fetch(API_BASE, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Upload mislukt.');

      const savedItem: SlideMedia = data.item;

      // Update detail state immediately
      setTrackDetail((prev) => {
        if (!prev) return prev;
        const nextCues = prev.cues.map((c) => {
          if (c.mmSs !== cue.mmSs) return c;
          return {
            ...c,
            [orientation]: savedItem,
          };
        });
        const portraitCount = nextCues.filter((c) => c.portrait).length;
        const landscapeCount = nextCues.filter((c) => c.landscape).length;
        return {
          ...prev,
          hasSlideshowDir: true,
          portraitCount,
          landscapeCount,
          cues: nextCues,
        };
      });

      // Update sidebar counts
      setTracks((prev) =>
        prev.map((t) => {
          if (t.folder !== trackDetail.folder) return t;
          const hadAlready = orientation === 'portrait' ? !!cue.portrait : !!cue.landscape;
          return {
            ...t,
            portraitCount:
              orientation === 'portrait' && !hadAlready ? t.portraitCount + 1 : t.portraitCount,
            landscapeCount:
              orientation === 'landscape' && !hadAlready ? t.landscapeCount + 1 : t.landscapeCount,
          };
        })
      );

      showToast(
        'ok',
        wasRendered
          ? `${orientation === 'portrait' ? 'Portrait (9:16)' : 'Landscape (16:9)'} gerenderd & opgeslagen!`
          : `${orientation === 'portrait' ? 'Portrait' : 'Landscape'} opgeslagen in slideshow/${orientation}/`
      );
    } catch (err: any) {
      showToast('err', err.message || 'Kon bestand niet opslaan.');
    } finally {
      setBusySlots((prev) => {
        const copy = { ...prev };
        delete copy[slotKey];
        return copy;
      });
    }
  };

  const handleBatchRenderExisting = async () => {
    if (!trackDetail || batchResizing) return;
    const jobs: Array<{ cue: LyricCue; orientation: 'portrait' | 'landscape'; media: SlideMedia }> = [];
    for (const cue of trackDetail.cues) {
      if (cue.portrait && cue.portrait.type === 'image' && cue.portrait.ext !== 'gif') {
        jobs.push({ cue, orientation: 'portrait', media: cue.portrait });
      }
      if (cue.landscape && cue.landscape.type === 'image' && cue.landscape.ext !== 'gif') {
        jobs.push({ cue, orientation: 'landscape', media: cue.landscape });
      }
    }
    if (jobs.length === 0) {
      showToast('err', 'Geen bestaande afbeeldingen gevonden om te renderen.');
      return;
    }

    setBatchResizing(true);
    let okCount = 0;
    try {
      for (const job of jobs) {
        const slotKey = `${job.cue.mmSs}:${job.orientation}`;
        setBusySlots((prev) => ({ ...prev, [slotKey]: true }));
        try {
          const resp = await fetch(toFullMediaUrl(job.media.url));
          if (!resp.ok) throw new Error('Kon bronafbeelding niet ophalen.');
          const srcBlob = await resp.blob();
          const renderedFile = await renderImageToExactAspect(srcBlob, job.orientation);

          const formData = new FormData();
          formData.append('action', 'upload');
          formData.append('folder', trackDetail.folder);
          formData.append('orientation', job.orientation);
          formData.append('mmSs', job.cue.mmSs);
          formData.append('lyricText', job.cue.text);
          formData.append('file', renderedFile);

          const upRes = await fetch(API_BASE, { method: 'POST', body: formData });
          const upData = await upRes.json();
          if (upData.success && upData.item) {
            okCount++;
            setTrackDetail((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                cues: prev.cues.map((c) =>
                  c.mmSs === job.cue.mmSs ? { ...c, [job.orientation]: upData.item } : c
                ),
              };
            });
          }
        } catch {
          // continue with next image
        } finally {
          setBusySlots((prev) => {
            const copy = { ...prev };
            delete copy[slotKey];
            return copy;
          });
        }
      }
      showToast('ok', `${okCount} bestaande foto('s) exact gerenderd naar 9:16 & 16:9!`);
    } finally {
      setBatchResizing(false);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
    exportAbortRef.current = null;
    setExportRunning(false);
  };

  const closeExportModal = () => {
    if (exportRunning) {
      handleCancelExport();
    }
    setExportModal(null);
    setExportProgress(null);
  };

  const handleStartTrackMasterExport = async (orientation: 'landscape' | 'portrait') => {
    if (!trackDetail || exportRunning) return;
    if (!trackDetail.audioUrl) {
      showToast('err', 'Deze track heeft geen MP3-audiobestand voor de master-export.');
      return;
    }

    const slides: ExportSlideInput[] = [];
    const hasOwnOrientationSlides = trackDetail.cues.some((c) =>
      orientation === 'landscape' ? Boolean(c.landscape) : Boolean(c.portrait)
    );
    for (const cue of trackDetail.cues) {
      const preferred =
        orientation === 'landscape'
          ? hasOwnOrientationSlides
            ? cue.landscape
            : cue.portrait
          : hasOwnOrientationSlides
            ? cue.portrait
            : cue.landscape;
      if (preferred) {
        slides.push({
          startSeconds: cue.startSeconds,
          url: toFullMediaUrl(preferred.url),
          type: preferred.type,
        });
      }
    }

    if (slides.length === 0 && !trackDetail.coverUrl) {
      showToast('err', 'Voeg eerst minstens één afbeelding of video toe aan deze track.');
      return;
    }

    stopAudio();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportRunning(true);
    setExportProgress({ phase: 'Voorbereiden…', percent: 1, currentSec: 0, totalSec: 0 });

    try {
      const preferredCover =
        orientation === 'landscape'
          ? trackDetail.landscapeCoverUrl || trackDetail.coverUrl
          : trackDetail.portraitCoverUrl || trackDetail.coverUrl;

      const result = await exportTrackMasterVideo({
        title: trackDetail.title,
        orientation,
        audioUrl: toFullMediaUrl(trackDetail.audioUrl),
        coverUrl: preferredCover ? toFullMediaUrl(preferredCover) : null,
        slides,
        previewCanvas: exportPreviewCanvasRef.current,
        signal: controller.signal,
        onProgress: (p) => setExportProgress(p),
      });

      triggerBlobDownload(result.blob, result.filename);
      showToast(
        'ok',
        `${orientation === 'landscape' ? '16:9 Master' : '9:16 Portrait Master'} gedownload: ${result.filename}`
      );
    } catch (err: any) {
      if (!controller.signal.aborted) {
        showToast('err', err?.message || 'Master-export mislukt.');
      } else {
        showToast('err', 'Export geannuleerd.');
      }
    } finally {
      exportAbortRef.current = null;
      setExportRunning(false);
    }
  };

  const handleStartPortraitFileConvert = async () => {
    if (!converterFile || exportRunning) return;

    stopAudio();
    const controller = new AbortController();
    exportAbortRef.current = controller;
    setExportRunning(true);
    setExportProgress({ phase: 'Video inlezen…', percent: 1, currentSec: 0, totalSec: 0 });

    try {
      const firstCueSec = trackDetail?.cues?.[0]?.startSeconds ?? 0;
      const portraitIntroCover = trackDetail?.portraitCoverUrl
        ? toFullMediaUrl(trackDetail.portraitCoverUrl)
        : null;

      const result = await convertLandscapeVideoToPortrait({
        file: converterFile,
        mode: converterMode,
        focalX: converterFocalXRef.current,
        getFocalX: () => converterFocalXRef.current,
        introPortraitCoverUrl: portraitIntroCover,
        introCoverDuration: portraitIntroCover && firstCueSec > 1 ? firstCueSec : 0,
        outroCoverStartSec: 0,
        previewCanvas: exportPreviewCanvasRef.current,
        fullFramePreviewCanvas: exportFullFrameCanvasRef.current,
        signal: controller.signal,
        onProgress: (p) => setExportProgress(p),
      });

      triggerBlobDownload(result.blob, result.filename);
      showToast('ok', `9:16 Portrait video opgeslagen: ${result.filename}`);
    } catch (err: any) {
      if (!controller.signal.aborted) {
        showToast('err', err?.message || 'Conversie naar 9:16 mislukt.');
      } else {
        showToast('err', 'Conversie geannuleerd.');
      }
    } finally {
      exportAbortRef.current = null;
      setExportRunning(false);
    }
  };

  const handleDeleteSlot = async (cue: LyricCue, orientation: 'portrait' | 'landscape') => {
    if (!trackDetail) return;
    const slotKey = `${cue.mmSs}:${orientation}`;
    setBusySlots((prev) => ({ ...prev, [slotKey]: true }));

    try {
      const res = await fetch(`${API_BASE}?action=delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          folder: trackDetail.folder,
          orientation,
          mmSs: cue.mmSs,
        }),
      });
      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Verwijderen mislukt.');

      setTrackDetail((prev) => {
        if (!prev) return prev;
        const nextCues = prev.cues.map((c) => {
          if (c.mmSs !== cue.mmSs) return c;
          return {
            ...c,
            [orientation]: null,
          };
        });
        return {
          ...prev,
          portraitCount: nextCues.filter((c) => c.portrait).length,
          landscapeCount: nextCues.filter((c) => c.landscape).length,
          cues: nextCues,
        };
      });

      setTracks((prev) =>
        prev.map((t) => {
          if (t.folder !== trackDetail.folder) return t;
          return {
            ...t,
            portraitCount:
              orientation === 'portrait' ? Math.max(0, t.portraitCount - 1) : t.portraitCount,
            landscapeCount:
              orientation === 'landscape' ? Math.max(0, t.landscapeCount - 1) : t.landscapeCount,
          };
        })
      );

      showToast('ok', `${orientation === 'portrait' ? 'Portrait' : 'Landscape'} verwijderd.`);
    } catch (err: any) {
      showToast('err', err.message || 'Kon bestand niet verwijderen.');
    } finally {
      setBusySlots((prev) => {
        const copy = { ...prev };
        delete copy[slotKey];
        return copy;
      });
    }
  };

  const filteredTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    return tracks
      .filter((t) => (!onlyWithSrt ? true : t.hasSrt))
      .filter((t) => (!q ? true : t.folder.toLowerCase().includes(q) || t.title.toLowerCase().includes(q)))
      .slice()
      .sort((a, b) => {
        // Put tracks with slideshow media or higher track numbers cleanly in natural descending order?
        // Keep highest track number first when filtering by SRT so 136..142 appear right at the top!
        const numA = a.trackNumber ?? -1;
        const numB = b.trackNumber ?? -1;
        if (numA !== numB) return numB - numA;
        return a.folder.localeCompare(b.folder);
      });
  }, [tracks, trackSearch, onlyWithSrt]);

  const groupedSections = useMemo(() => {
    if (!trackDetail) return [];
    const filteredCues = trackDetail.cues.filter((cue) => {
      if (cueFilter === 'filled') return Boolean(cue.portrait || cue.landscape);
      if (cueFilter === 'empty') return !cue.portrait && !cue.landscape;
      return true;
    });

    const groups: Array<{
      key: string;
      sectionId: number;
      sectionType: string;
      sectionLabel: string;
      cues: LyricCue[];
    }> = [];

    for (const cue of filteredCues) {
      const last = groups[groups.length - 1];
      if (last && last.sectionId === cue.sectionId && last.sectionLabel === cue.sectionLabel) {
        last.cues.push(cue);
      } else {
        groups.push({
          key: `${cue.sectionId}-${cue.sectionLabel}-${groups.length}`,
          sectionId: cue.sectionId,
          sectionType: cue.sectionType,
          sectionLabel: cue.sectionLabel,
          cues: [cue],
        });
      }
    }
    return groups;
  }, [trackDetail, cueFilter]);

  const totalCues = trackDetail?.cues.length || 0;
  const filledPortrait = trackDetail?.cues.filter((c) => c.portrait).length || 0;
  const filledLandscape = trackDetail?.cues.filter((c) => c.landscape).length || 0;
  const linesWithAnyMedia = trackDetail?.cues.filter((c) => c.portrait || c.landscape).length || 0;

  const studioPreviewSlides = useMemo<SlideshowMediaItem[]>(() => {
    if (!trackDetail) return [];
    const items: SlideshowMediaItem[] = [];
    const hasOwnOrientationSlides = trackDetail.cues.some((c) =>
      studioPreviewOrientation === 'landscape' ? Boolean(c.landscape) : Boolean(c.portrait)
    );
    for (const cue of trackDetail.cues) {
      const m =
        studioPreviewOrientation === 'landscape'
          ? hasOwnOrientationSlides
            ? cue.landscape
            : cue.portrait
          : hasOwnOrientationSlides
            ? cue.portrait
            : cue.landscape;
      if (m) {
        items.push({
          seconds: cue.startSeconds,
          mmSs: cue.mmSs,
          url: toFullMediaUrl(m.url),
          type: m.type,
          filename: m.filename,
        });
      }
    }
    return items.sort((a, b) => a.seconds - b.seconds);
  }, [trackDetail, studioPreviewOrientation]);

  const activeStudioPreviewLyric = useMemo(() => {
    if (!trackDetail) return '';
    for (let i = trackDetail.cues.length - 1; i >= 0; i--) {
      const c = trackDetail.cues[i];
      if (studioPreviewTime >= c.startSeconds && studioPreviewTime <= c.endSeconds + 0.4) {
        return c.text;
      }
    }
    return '';
  }, [trackDetail, studioPreviewTime]);

  const openStudioPreview = (orientation: 'landscape' | 'portrait') => {
    stopAudio();
    setStudioPreviewOrientation(orientation);
    setStudioPreviewTime(0);
    setStudioPreviewPlaying(false);
    setStudioPreviewOpen(true);
    window.setTimeout(() => {
      const a = studioPreviewAudioRef.current;
      if (a) {
        a.currentTime = 0;
        a.play().then(() => setStudioPreviewPlaying(true)).catch(() => {});
      }
    }, 120);
  };

  const closeStudioPreview = () => {
    if (studioPreviewAudioRef.current) {
      studioPreviewAudioRef.current.pause();
    }
    setStudioPreviewPlaying(false);
    setStudioPreviewOpen(false);
  };

  return (
    <div className="space-y-6">
      <audio ref={audioRef} onEnded={() => setPlayingCueIndex(null)} className="hidden" />

      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-stone-900/70 border border-earth-gold/25 rounded-2xl p-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-earth-gold/15 border border-earth-gold/30 flex items-center justify-center shrink-0">
            <Images className="w-5 h-5 text-earth-gold" />
          </div>
          <div>
            <h2 className="font-serif text-2xl text-white flex items-center gap-2">
              Slideshow Studio
              <span className="text-[11px] font-sans uppercase tracking-wider px-2 py-0.5 rounded-full bg-earth-gold/15 text-earth-gold border border-earth-gold/30">
                Portrait & Landscape
              </span>
            </h2>
            <p className="text-xs text-earth-light/65 mt-1 max-w-2xl">
              Kies een nummer en koppel per gezongen regel een afbeelding of video voor Portrait en/of Landscape.
              Mappen (<code className="text-earth-gold/90">slideshow/portrait</code> en{' '}
              <code className="text-earth-gold/90">slideshow/landscape</code>) en de bestandsnaam met tijdcode worden automatisch geregeld.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            fetchTracks(false);
            if (selectedFolder) fetchTrackDetail(selectedFolder);
          }}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs text-white/90 transition-colors cursor-pointer self-start md:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingTracks || loadingDetail ? 'animate-spin' : ''}`} />
          <span>Vernieuwen</span>
        </button>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-xl border text-xs font-medium ${
            toast.type === 'ok'
              ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/70 border-rose-500/40 text-rose-200'
          }`}
        >
          {toast.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Main 2-column Studio Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: TRACK PICKER */}
        <div className="lg:col-span-4 xl:col-span-3 bg-stone-900/60 border border-white/10 rounded-2xl overflow-hidden flex flex-col max-h-[78vh]">
          <div className="p-3.5 border-b border-white/10 space-y-2.5 bg-black/30">
            <div className="relative">
              <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={trackSearch}
                onChange={(e) => setTrackSearch(e.target.value)}
                placeholder="Zoek nummer..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-earth-gold"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setOnlyWithSrt(true)}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  onlyWithSrt
                    ? 'bg-earth-gold text-black border-earth-gold font-bold'
                    : 'bg-white/5 text-white/70 border-white/10 hover:text-white'
                }`}
              >
                Met SRT ({tracks.filter((t) => t.hasSrt).length})
              </button>
              <button
                type="button"
                onClick={() => setOnlyWithSrt(false)}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  !onlyWithSrt
                    ? 'bg-earth-gold text-black border-earth-gold font-bold'
                    : 'bg-white/5 text-white/70 border-white/10 hover:text-white'
                }`}
              >
                Alle ({tracks.length})
              </button>
            </div>
          </div>

          <div className="overflow-y-auto divide-y divide-white/5 flex-1">
            {loadingTracks ? (
              <div className="p-8 flex flex-col items-center justify-center gap-2 text-white/50 text-xs">
                <Loader2 className="w-5 h-5 animate-spin text-earth-gold" />
                <span>Muziekmappen laden…</span>
              </div>
            ) : filteredTracks.length === 0 ? (
              <div className="p-6 text-center text-xs text-white/45">
                Geen nummers gevonden.
              </div>
            ) : (
              filteredTracks.map((track) => {
                const active = track.folder === selectedFolder;
                const totalSlides = track.portraitCount + track.landscapeCount;
                return (
                  <button
                    key={track.folder}
                    type="button"
                    onClick={() => setSelectedFolder(track.folder)}
                    className={`w-full text-left p-3 flex items-center gap-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-earth-gold/15 border-l-2 border-l-earth-gold'
                        : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg overflow-hidden bg-black/60 border border-white/10 shrink-0 flex items-center justify-center">
                      {track.coverUrl ? (
                        <img
                          src={toFullMediaUrl(track.coverUrl)}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music className="w-4 h-4 text-white/30" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {track.trackNumber !== null && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-earth-gold shrink-0">
                            {track.trackNumber}
                          </span>
                        )}
                        <span
                          className={`text-xs font-medium truncate ${
                            active ? 'text-white font-semibold' : 'text-white/85'
                          }`}
                        >
                          {track.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1 text-[10px]">
                        {track.hasSrt ? (
                          <span className="text-emerald-400/90">SRT gereed</span>
                        ) : (
                          <span className="text-white/35">Geen SRT</span>
                        )}

                        {totalSlides > 0 && (
                          <span className="px-1.5 py-0.2 rounded-full bg-earth-gold/20 text-earth-gold font-semibold">
                            P:{track.portraitCount} · L:{track.landscapeCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: LYRIC OVERVIEW & SLOTS */}
        <div className="lg:col-span-8 xl:col-span-9 space-y-4">
          {loadingDetail ? (
            <div className="bg-stone-900/60 border border-white/10 rounded-2xl p-16 flex flex-col items-center justify-center gap-3 text-white/55">
              <Loader2 className="w-7 h-7 animate-spin text-earth-gold" />
              <span className="text-sm">Songtekst en slideshow laden…</span>
            </div>
          ) : !trackDetail ? (
            <div className="bg-stone-900/60 border border-white/10 rounded-2xl p-16 text-center text-white/50 text-sm">
              Kies links een nummer om de songtekst te openen.
            </div>
          ) : (
            <>
              {/* Track Overview Card */}
              <div className="bg-stone-900/75 border border-earth-gold/25 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-black border border-earth-gold/30 shrink-0 flex items-center justify-center">
                      {trackDetail.coverUrl ? (
                        <img
                          src={toFullMediaUrl(trackDetail.coverUrl)}
                          alt={trackDetail.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Music className="w-6 h-6 text-white/30" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-serif text-xl sm:text-2xl text-white truncate">
                        {trackDetail.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-white/75">
                          <FolderOpen className="w-3 h-3 text-earth-gold" />
                          {trackDetail.folder}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-medium">
                          <Smartphone className="w-3 h-3" />
                          Portrait: {filledPortrait} / {totalCues}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-200 font-medium">
                          <Monitor className="w-3 h-3" />
                          Landscape: {filledLandscape} / {totalCues}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Cue Filter Pills */}
                  <div className="flex items-center gap-1 bg-black/45 p-1 rounded-xl border border-white/10 self-start xl:self-auto shrink-0">
                    <button
                      type="button"
                      onClick={() => setCueFilter('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        cueFilter === 'all'
                          ? 'bg-earth-gold text-black font-bold'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      Alles ({totalCues})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCueFilter('filled')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        cueFilter === 'filled'
                          ? 'bg-earth-gold text-black font-bold'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      Met beeld ({linesWithAnyMedia})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCueFilter('empty')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        cueFilter === 'empty'
                          ? 'bg-earth-gold text-black font-bold'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      Nog leeg ({totalCues - linesWithAnyMedia})
                    </button>
                  </div>
                </div>

                {/* Clean Studio Export & Tools Bar */}
                <div className="pt-3.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <span className="text-[11px] uppercase tracking-widest text-white/40 font-semibold flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-earth-gold/80" />
                    <span>Video Export & Tools</span>
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={exportRunning || !trackDetail.audioUrl}
                      onClick={() => openStudioPreview(filledLandscape > 0 ? 'landscape' : 'portrait')}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.08] hover:bg-earth-gold/20 border border-earth-gold/50 hover:border-earth-gold text-earth-gold text-xs font-bold transition-all cursor-pointer disabled:opacity-45"
                      title="Speel de hele slideshow-clip nu direct af in Landscape of Portrait om te zien wat je tot nu toe hebt gemaakt"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Preview Afspelen</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportRunning || !trackDetail.audioUrl}
                      onClick={() => {
                        setExportProgress(null);
                        setExportModal('master16x9');
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-earth-gold to-amber-500 hover:from-amber-300 hover:to-earth-gold text-black text-xs font-bold shadow-md shadow-earth-gold/15 transition-all cursor-pointer disabled:opacity-45"
                      title="Exporteer de Landscape-slots (+ MP3) als één 16:9 Master video voor YouTube"
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      <span>16:9 Master Export</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportRunning || !trackDetail.audioUrl}
                      onClick={() => {
                        setExportProgress(null);
                        setExportModal('master9x16');
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-earth-gold/15 border border-earth-gold/40 hover:border-earth-gold text-white hover:text-earth-gold text-xs font-semibold transition-all cursor-pointer disabled:opacity-45"
                      title="Exporteer de Portrait-slots (+ MP3) als één 9:16 Master video voor Reels & Shorts"
                    >
                      <Smartphone className="w-3.5 h-3.5 text-earth-gold" />
                      <span>9:16 Master Export</span>
                    </button>

                    <button
                      type="button"
                      disabled={exportRunning}
                      onClick={() => {
                        setExportProgress(null);
                        setExportModal('converter16to9');
                      }}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-earth-gold/15 border border-white/15 hover:border-earth-gold/50 text-white/85 hover:text-earth-gold text-xs font-medium transition-all cursor-pointer disabled:opacity-45"
                      title="Zet een bestaande 16:9 video met slimme positionering in één keer om naar 9:16 Portrait"
                    >
                      <Scissors className="w-3.5 h-3.5 text-earth-gold/90" />
                      <span>16:9 → 9:16 Converter</span>
                    </button>

                    {linesWithAnyMedia > 0 && (
                      <button
                        type="button"
                        disabled={batchResizing}
                        onClick={handleBatchRenderExisting}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/15 hover:border-white/30 text-white/75 hover:text-white text-xs font-medium transition-all cursor-pointer disabled:opacity-50"
                        title="Snijd alle al geüploade foto's van dit nummer automatisch bij naar exact 9:16 (Portrait) en 16:9 (Landscape)"
                      >
                        {batchResizing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-earth-gold" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5 text-earth-gold/80" />
                        )}
                        <span>{batchResizing ? 'Renderen…' : 'Foto’s → 9:16 / 16:9'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* No SRT notice */}
              {!trackDetail.srtFile || trackDetail.cues.length === 0 ? (
                <div className="bg-stone-900/60 border border-amber-500/30 rounded-2xl p-10 text-center space-y-2">
                  <AlertCircle className="w-7 h-7 text-amber-400 mx-auto" />
                  <p className="text-sm text-white font-medium">
                    Geen Engelse SRT gevonden in {trackDetail.folder}
                  </p>
                  <p className="text-xs text-white/55">
                    Plaats eerst een <code className="text-amber-300">_EN.srt</code> bestand in deze trackmap om de regels te kunnen koppelen.
                  </p>
                </div>
              ) : groupedSections.length === 0 ? (
                <div className="bg-stone-900/60 border border-white/10 rounded-2xl p-10 text-center text-xs text-white/50">
                  Geen regels in dit filter.
                </div>
              ) : (
                /* Sections & Lyric Lines */
                <div className="space-y-5">
                  {groupedSections.map((group) => {
                    const isChorus = group.sectionType.includes('chorus');
                    const isBridge = group.sectionType.includes('bridge');
                    return (
                      <div
                        key={group.key}
                        className={`rounded-2xl border overflow-hidden ${
                          isChorus
                            ? 'bg-gradient-to-b from-earth-gold/[0.08] to-stone-950/80 border-earth-gold/35'
                            : isBridge
                              ? 'bg-gradient-to-b from-amber-500/[0.07] to-stone-950/80 border-amber-400/25'
                              : 'bg-stone-900/60 border-white/10'
                        }`}
                      >
                        {/* Section Header */}
                        <div
                          className={`px-4 py-2.5 border-b flex items-center justify-between ${
                            isChorus
                              ? 'bg-earth-gold/15 border-earth-gold/25'
                              : 'bg-black/30 border-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Sparkles
                              className={`w-3.5 h-3.5 ${
                                isChorus ? 'text-earth-gold' : 'text-white/45'
                              }`}
                            />
                            <span
                              className={`text-xs font-bold uppercase tracking-widest ${
                                isChorus ? 'text-earth-gold' : 'text-white/75'
                              }`}
                            >
                              {group.sectionLabel}
                            </span>
                          </div>
                          <span className="text-[11px] text-white/45">
                            {group.cues.filter((c) => c.portrait || c.landscape).length} /{' '}
                            {group.cues.length} regels gekoppeld
                          </span>
                        </div>

                        {/* Lyric Rows */}
                        <div className="divide-y divide-white/[0.06]">
                          {group.cues.map((cue) => {
                            const isSelected = selectedCueIndex === cue.index;
                            const isPlaying = playingCueIndex === cue.index;
                            const hasAny = Boolean(cue.portrait || cue.landscape);

                            return (
                              <div
                                key={cue.index}
                                onClick={() => setSelectedCueIndex(cue.index)}
                                className={`px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'bg-earth-gold/[0.09]'
                                    : hasAny
                                      ? 'bg-white/[0.015] hover:bg-white/[0.04]'
                                      : 'hover:bg-white/[0.03]'
                                }`}
                              >
                                {/* Left: Clean Lyric Line (NO timestamp shown!) */}
                                <div className="flex items-start gap-3 min-w-0 flex-1">
                                  {trackDetail.audioUrl && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleTogglePlayCue(cue);
                                      }}
                                      className={`mt-0.5 w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-all cursor-pointer ${
                                        isPlaying
                                          ? 'bg-earth-gold text-black border-earth-gold shadow-md shadow-earth-gold/30'
                                          : 'bg-white/5 text-white/60 border-white/15 hover:border-earth-gold hover:text-earth-gold'
                                      }`}
                                      title={isPlaying ? 'Pauzeer voorbeluistering' : 'Beluister vanaf deze regel'}
                                    >
                                      {isPlaying ? (
                                        <Pause className="w-3.5 h-3.5" />
                                      ) : (
                                        <Play className="w-3.5 h-3.5 ml-0.5" />
                                      )}
                                    </button>
                                  )}

                                  <div className="min-w-0 flex-1">
                                    <p
                                      className={`font-serif text-base sm:text-lg leading-snug ${
                                        hasAny ? 'text-white' : 'text-white/85'
                                      }`}
                                    >
                                      {cue.text}
                                    </p>

                                    {hasAny && (
                                      <div className="flex flex-wrap items-center gap-2 mt-1.5">
                                        {cue.portrait && (
                                          <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                                            <Smartphone className="w-2.5 h-2.5" />
                                            Portrait gekoppeld
                                          </span>
                                        )}
                                        {cue.landscape && (
                                          <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/25">
                                            <Monitor className="w-2.5 h-2.5" />
                                            Landscape gekoppeld
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Right: Portrait + Landscape Media Slots */}
                                <div
                                  className="flex items-center gap-3 self-end md:self-center shrink-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <MediaSlot
                                    orientation="portrait"
                                    media={cue.portrait}
                                    busy={Boolean(busySlots[`${cue.mmSs}:portrait`])}
                                    onUpload={(file) => handleUploadSlot(cue, 'portrait', file)}
                                    onDelete={() => handleDeleteSlot(cue, 'portrait')}
                                    onPreview={(media) =>
                                      setPreviewModal({
                                        media,
                                        lyric: cue.text,
                                        orientation: 'portrait',
                                      })
                                    }
                                  />
                                  {cue.landscape?.type === 'video' && (
                                    <button
                                      type="button"
                                      onClick={() => setSteadyCropCue(cue)}
                                      disabled={Boolean(busySlots[`${cue.mmSs}:portrait`])}
                                      title="Steady 9:16 video uitsnijden vanuit deze 16:9 clip en links plaatsen"
                                      className="flex flex-col items-center justify-center gap-0.5 px-2 py-2 rounded-xl bg-earth-gold/15 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 hover:border-earth-gold transition-all cursor-pointer disabled:opacity-40 shrink-0 shadow-sm"
                                    >
                                      <Scissors className="w-3.5 h-3.5" />
                                      <span className="inline-flex items-center gap-0.5 text-[9px] font-bold tracking-tight leading-none">
                                        <ArrowLeft className="w-2.5 h-2.5" />
                                        9:16
                                      </span>
                                    </button>
                                  )}
                                  <MediaSlot
                                    orientation="landscape"
                                    media={cue.landscape}
                                    busy={Boolean(busySlots[`${cue.mmSs}:landscape`])}
                                    onUpload={(file) => handleUploadSlot(cue, 'landscape', file)}
                                    onDelete={() => handleDeleteSlot(cue, 'landscape')}
                                    onPreview={(media) =>
                                      setPreviewModal({
                                        media,
                                        lyric: cue.text,
                                        orientation: 'landscape',
                                      })
                                    }
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Lightbox Preview Modal */}
      {previewModal && (
        <div
          onClick={() => {
            setPreviewModal(null);
            setPreviewDuration(null);
            setPreviewCurrentTime(0);
          }}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full bg-stone-950 border border-earth-gold/30 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2 text-xs font-medium text-earth-gold uppercase tracking-wider">
                  {previewModal.orientation === 'portrait' ? (
                    <Smartphone className="w-4 h-4" />
                  ) : (
                    <Monitor className="w-4 h-4" />
                  )}
                  <span>{previewModal.orientation === 'portrait' ? 'Portrait' : 'Landscape'}</span>
                </div>
                {previewModal.media.type === 'video' && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-earth-gold/15 border border-earth-gold/35 text-earth-gold text-xs font-mono font-semibold">
                    <Film className="w-3 h-3" />
                    <span>
                      Duur: {formatDurationSec(previewDuration)}
                      {previewDuration !== null ? ` (${formatDurationSec(previewCurrentTime)} / ${formatDurationSec(previewDuration)})` : ''}
                    </span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {previewModal.media.type === 'video' && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await downloadVideoLastFrame(previewModal.media);
                      } catch (err: any) {
                        alert(err?.message || 'Kon laatste frame niet downloaden.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/85 hover:bg-sky-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                    title="Download allerlaatste frame als PNG"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Laatste frame</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void downloadSlideMedia(previewModal.media)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/85 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  title="Download bestand"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Downloaden</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewModal(null);
                    setPreviewDuration(null);
                    setPreviewCurrentTime(0);
                  }}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-black flex items-center justify-center max-h-[70vh] overflow-hidden p-3">
              {previewModal.media.type === 'video' ? (
                <video
                  key={previewModal.media.url}
                  src={toFullMediaUrl(previewModal.media.url)}
                  controls
                  autoPlay
                  loop
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration;
                    setPreviewDuration(isFinite(dur) ? dur : null);
                    setPreviewCurrentTime(0);
                  }}
                  onTimeUpdate={(e) => {
                    setPreviewCurrentTime(e.currentTarget.currentTime || 0);
                  }}
                  className="max-h-[66vh] max-w-full rounded-lg object-contain"
                />
              ) : (
                <img
                  src={toFullMediaUrl(previewModal.media.url)}
                  alt={previewModal.lyric}
                  className="max-h-[66vh] max-w-full rounded-lg object-contain"
                />
              )}
            </div>

            <div className="px-5 py-4 border-t border-white/10 space-y-1">
              <p className="font-serif text-lg text-white">“{previewModal.lyric}”</p>
              <p className="text-[11px] font-mono text-white/40 truncate">
                slideshow/{previewModal.orientation}/{previewModal.media.filename}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 16:9 Master Export & 16:9 -> 9:16 Portrait Converter Modal */}
      {exportModal && trackDetail && (
        <div
          onClick={() => {
            if (!exportRunning) closeExportModal();
          }}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full bg-stone-950 border border-earth-gold/35 rounded-2xl overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-stone-900/70">
              <div className="flex items-center gap-2.5">
                {exportModal === 'master16x9' ? (
                  <Monitor className="w-5 h-5 text-earth-gold" />
                ) : exportModal === 'master9x16' ? (
                  <Smartphone className="w-5 h-5 text-earth-gold" />
                ) : (
                  <Scissors className="w-5 h-5 text-earth-gold" />
                )}
                <div>
                  <h3 className="font-serif text-lg text-white leading-tight">
                    {exportModal === 'master16x9'
                      ? '16:9 Master Video Export (YouTube)'
                      : exportModal === 'master9x16'
                        ? '9:16 Master Video Export (Reels / Shorts)'
                        : '16:9 → 9:16 Video Converter'}
                  </h3>
                  <p className="text-[11px] text-white/50">{trackDetail.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeExportModal}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                title={exportRunning ? 'Stoppen & sluiten' : 'Sluiten'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              {exportModal === 'master16x9' ? (
                <>
                  <div className="rounded-xl bg-white/[0.04] border border-earth-gold/25 p-4 text-xs text-white/85 space-y-1.5">
                    <p className="font-semibold text-earth-gold">
                      Volledige track exporteren als één 16:9 HD-video (1280×720) met MP3-audio
                    </p>
                    <p className="text-white/65">
                      Gebruikt alle <strong>{filledLandscape}</strong> Landscape-slots en jouw echte Landscape-cover voor de intro met vloeiende 1,35s overgangen.
                    </p>
                  </div>

                  {/* Live Preview Canvas (16:9) */}
                  <div className="flex flex-col items-center">
                    <canvas
                      ref={exportPreviewCanvasRef}
                      width={480}
                      height={270}
                      className="w-full max-w-[480px] aspect-video rounded-xl bg-black border border-white/15 shadow-lg"
                    />
                  </div>
                </>
              ) : exportModal === 'master9x16' ? (
                <>
                  <div className="rounded-xl bg-white/[0.04] border border-earth-gold/25 p-4 text-xs text-white/85 space-y-1.5">
                    <p className="font-semibold text-earth-gold">
                      Volledige track exporteren als één 9:16 Portrait Master (720×1280) met MP3-audio
                    </p>
                    <p className="text-white/65">
                      Gebruikt alle <strong>{filledPortrait}</strong> Portrait-slots en jouw echte Portrait-cover voor de intro met vloeiende 1,35s overgangen. Klaar voor Reels & Shorts!
                    </p>
                    <p className="text-[11px] text-amber-300/85">
                      Let op: laat dit browsertabblad geopend en zichtbaar tot de opname op 100% staat (tabblad minimaliseren of wisselen laat de browser frames overslaan).
                    </p>
                  </div>

                  {/* Live Preview Canvas (9:16) */}
                  <div className="flex justify-center">
                    <canvas
                      ref={exportPreviewCanvasRef}
                      width={180}
                      height={320}
                      className="w-[180px] h-[320px] rounded-xl bg-black border border-white/15 shadow-lg"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-4">
                    <input
                      ref={converterInputRef}
                      type="file"
                      accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                      onChange={(e) => {
                        const f = e.target.files?.[0] || null;
                        setConverterFile(f);
                        setExportProgress(null);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />

                    <div
                      onClick={() => !exportRunning && converterInputRef.current?.click()}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (exportRunning) return;
                        const f = e.dataTransfer.files?.[0];
                        if (f) {
                          setConverterFile(f);
                          setExportProgress(null);
                        }
                      }}
                      className="rounded-xl border border-dashed border-earth-gold/45 bg-earth-gold/[0.04] hover:bg-earth-gold/[0.09] p-5 text-center cursor-pointer transition-colors"
                    >
                      <Upload className="w-6 h-6 text-earth-gold mx-auto mb-2" />
                      {converterFile ? (
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-white truncate">
                            {converterFile.name}
                          </p>
                          <p className="text-[11px] text-earth-gold/85">
                            {(converterFile.size / (1024 * 1024)).toFixed(1)} MB · Klik om een andere 16:9 video te kiezen
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-white">
                            Sleep je 16:9 video hierheen of klik om te kiezen
                          </p>
                          <p className="text-[11px] text-white/50">
                            MP4, WebM of MOV — zet jouw 16:9 video met behoud van audio om naar 9:16
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Framing Mode Picker */}
                    <div className="space-y-2">
                      <label className="text-[11px] uppercase tracking-wider text-white/60 font-semibold flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-earth-gold" />
                        <span>Positionering (16:9 → 9:16)</span>
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {[
                          { id: 'smart', label: 'Slimme Actie-volger', sub: 'Volgt onderwerp' },
                          { id: 'center', label: 'Midden', sub: 'Exact gecentreerd' },
                          { id: 'manual', label: 'Handmatig', sub: 'Links / Rechts' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={exportRunning}
                            onClick={() => setConverterMode(opt.id as 'smart' | 'center' | 'manual')}
                            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              converterMode === opt.id
                                ? 'bg-earth-gold/20 border-earth-gold text-white'
                                : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
                            }`}
                          >
                            <div className="text-xs font-semibold">{opt.label}</div>
                            <div className="text-[10px] opacity-70">{opt.sub}</div>
                          </button>
                        ))}
                      </div>

                      {converterMode === 'manual' && (
                        <div className="pt-2 space-y-1.5">
                          <div className="flex justify-between text-[11px] text-white/60">
                            <span>Links</span>
                            <span className="text-earth-gold font-mono">
                              Live Focus: {Math.round(converterFocalX * 100)}%
                            </span>
                            <span>Rechts</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={converterFocalX}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value);
                              converterFocalXRef.current = val;
                              setConverterFocalX(val);
                            }}
                            className="w-full accent-amber-400 cursor-pointer"
                          />
                          <p className="text-[10px] text-white/45">
                            Je kunt deze schuifbalk (of het gouden kader hieronder) <strong>live tijdens het opnemen</strong> naar links en rechts sturen!
                          </p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Full 16:9 Overview Preview with Dimmed Sides + Bright Golden 9:16 Active Window */}
                  <div className="flex flex-col items-center gap-1.5">
                    <canvas
                      ref={exportFullFrameCanvasRef}
                      width={480}
                      height={270}
                      onMouseDown={(e) => {
                        if (converterMode !== 'manual') return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        converterFocalXRef.current = ratio;
                        setConverterFocalX(ratio);
                      }}
                      onMouseMove={(e) => {
                        if (converterMode !== 'manual' || e.buttons !== 1) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        converterFocalXRef.current = ratio;
                        setConverterFocalX(ratio);
                      }}
                      className={`w-full max-w-[480px] aspect-video rounded-xl bg-black border border-white/15 shadow-lg ${
                        converterMode === 'manual' ? 'cursor-ew-resize' : ''
                      }`}
                    />
                    <span className="text-[10px] text-white/45">
                      Volledig 16:9 totaalbeeld · het heldere gouden kader is jouw 9:16 Portrait-uitsnede
                    </span>
                  </div>
                </>
              )}

              {/* Progress Bar */}
              {exportProgress && (
                <div className="space-y-1.5 bg-black/50 border border-white/10 rounded-xl p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/90 font-medium">{exportProgress.phase}</span>
                    <span className="font-mono text-earth-gold font-semibold">
                      {exportProgress.percent}%
                      {exportProgress.totalSec > 0
                        ? ` · ${formatDurationSec(exportProgress.currentSec)} / ${formatDurationSec(exportProgress.totalSec)}`
                        : ''}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-earth-gold to-emerald-400 transition-all duration-200"
                      style={{ width: `${exportProgress.percent}%` }}
                    />
                  </div>
                  {exportRunning && (
                    <p className="text-[10px] text-white/45">
                      Houd dit tabblad open tijdens het opnemen (loopt realtime op 1× snelheid voor perfecte audio-sync).
                    </p>
                  )}
                </div>
              )}

              {/* Footer Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-1">
                {exportRunning ? (
                  <button
                    type="button"
                    onClick={handleCancelExport}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Annuleren</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={closeExportModal}
                      className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs text-white/80 transition-colors cursor-pointer"
                    >
                      Sluiten
                    </button>

                    {exportModal === 'master16x9' ? (
                      <button
                        type="button"
                        disabled={!trackDetail.audioUrl}
                        onClick={() => handleStartTrackMasterExport('landscape')}
                        className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-earth-gold to-amber-500 hover:from-amber-300 hover:to-earth-gold text-black text-xs font-bold transition-colors cursor-pointer disabled:opacity-45"
                      >
                        <Download className="w-4 h-4" />
                        <span>Start 16:9 Master Export</span>
                      </button>
                    ) : exportModal === 'master9x16' ? (
                      <button
                        type="button"
                        disabled={!trackDetail.audioUrl}
                        onClick={() => handleStartTrackMasterExport('portrait')}
                        className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-earth-gold to-amber-500 hover:from-amber-300 hover:to-earth-gold text-black text-xs font-bold transition-colors cursor-pointer disabled:opacity-45"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Start 9:16 Master Export</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!converterFile}
                        onClick={handleStartPortraitFileConvert}
                        className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-earth-gold to-amber-500 hover:from-amber-300 hover:to-earth-gold text-black text-xs font-bold transition-colors cursor-pointer disabled:opacity-45"
                      >
                        <Scissors className="w-4 h-4" />
                        <span>Converteer 16:9 → 9:16</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Live Slideshow Studio Preview Player Modal (Portrait & Landscape with Timeline Scrubber) */}
      {studioPreviewOpen && trackDetail && trackDetail.audioUrl && (
        <div
          onClick={closeStudioPreview}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full bg-stone-950 border border-earth-gold/35 rounded-2xl overflow-hidden shadow-2xl"
          >
            <audio
              ref={studioPreviewAudioRef}
              src={toFullMediaUrl(trackDetail.audioUrl)}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                setStudioPreviewDuration(isFinite(dur) ? dur : 0);
              }}
              onTimeUpdate={(e) => setStudioPreviewTime(e.currentTarget.currentTime || 0)}
              onEnded={() => setStudioPreviewPlaying(false)}
              className="hidden"
            />

            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 bg-stone-900/75">
              <div className="flex items-center gap-2.5 min-w-0">
                <Film className="w-5 h-5 text-earth-gold shrink-0" />
                <div className="min-w-0">
                  <h3 className="font-serif text-lg text-white truncate leading-tight">
                    Live Preview · {trackDetail.title}
                  </h3>
                  <p className="text-[11px] text-white/50">
                    {studioPreviewSlides.length} gekoppelde beelden/video’s
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center bg-black/60 p-1 rounded-xl border border-white/15">
                  <button
                    type="button"
                    onClick={() => setStudioPreviewOrientation('landscape')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      studioPreviewOrientation === 'landscape'
                        ? 'bg-earth-gold text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    <span>16:9 Landscape</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStudioPreviewOrientation('portrait')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      studioPreviewOrientation === 'portrait'
                        ? 'bg-earth-gold text-black'
                        : 'text-white/70 hover:text-white'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>9:16 Portrait</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={closeStudioPreview}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Video Stage */}
            <div className="bg-black flex items-center justify-center p-4">
              <div
                className={`relative overflow-hidden rounded-xl border border-white/15 bg-black shadow-2xl ${
                  studioPreviewOrientation === 'landscape'
                    ? 'w-full max-w-[760px] aspect-video'
                    : 'h-[62vh] max-h-[540px] aspect-[9/16]'
                }`}
              >
                <TrackSlideshowLayer
                  baseImageUrl={toFullMediaUrl(
                    studioPreviewOrientation === 'landscape'
                      ? trackDetail.landscapeCoverUrl || trackDetail.coverUrl
                      : trackDetail.portraitCoverUrl || trackDetail.coverUrl
                  )}
                  alt={trackDetail.title}
                  slides={studioPreviewSlides}
                  currentTime={studioPreviewTime}
                  isPlaying={studioPreviewPlaying}
                  trackKey={`studio-preview-${trackDetail.folder}-${studioPreviewOrientation}`}
                />

                {/* Live Lyric Overlay */}
                {activeStudioPreviewLyric && (
                  <div className="absolute inset-x-3 bottom-4 z-30 flex justify-center pointer-events-none">
                    <div className="px-4 py-1.5 rounded-xl bg-black/70 backdrop-blur-sm border border-white/15 text-center max-w-[92%]">
                      <p className="font-serif text-sm sm:text-base text-white leading-snug drop-shadow">
                        {activeStudioPreviewLyric}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Playback & Timeline Scrubber Controls */}
            <div className="px-5 py-4 border-t border-white/10 bg-stone-900/60 flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  const a = studioPreviewAudioRef.current;
                  if (!a) return;
                  if (a.paused) {
                    a.play().then(() => setStudioPreviewPlaying(true)).catch(() => {});
                  } else {
                    a.pause();
                    setStudioPreviewPlaying(false);
                  }
                }}
                className="w-10 h-10 rounded-full bg-earth-gold hover:bg-amber-300 text-black flex items-center justify-center shrink-0 transition-colors cursor-pointer shadow-md"
                title={studioPreviewPlaying ? 'Pauzeren' : 'Afspelen'}
              >
                {studioPreviewPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4 ml-0.5 fill-current" />
                )}
              </button>

              <span className="text-xs font-mono text-earth-gold w-12 text-right shrink-0">
                {formatDurationSec(studioPreviewTime)}
              </span>

              <input
                type="range"
                min={0}
                max={studioPreviewDuration || 1}
                step={0.1}
                value={studioPreviewTime}
                onChange={(e) => {
                  const t = parseFloat(e.target.value);
                  setStudioPreviewTime(t);
                  if (studioPreviewAudioRef.current) {
                    studioPreviewAudioRef.current.currentTime = t;
                  }
                }}
                className="flex-1 accent-amber-400 cursor-pointer"
              />

              <span className="text-xs font-mono text-white/55 w-12 shrink-0">
                {formatDurationSec(studioPreviewDuration)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Steady 16:9 -> 9:16 Single-Clip Crop Modal */}
      {steadyCropCue && steadyCropCue.landscape && (
        <SteadyPortraitCropModal
          cue={steadyCropCue}
          videoUrl={toFullMediaUrl(steadyCropCue.landscape.url)}
          onClose={() => setSteadyCropCue(null)}
          onComplete={async (file) => {
            await handleUploadSlot(steadyCropCue, 'portrait', file);
            setSteadyCropCue(null);
          }}
        />
      )}
    </div>
  );
}

interface SteadyPortraitCropModalProps {
  cue: LyricCue;
  videoUrl: string;
  onClose: () => void;
  onComplete: (file: File) => Promise<void>;
}

function SteadyPortraitCropModal({
  cue,
  videoUrl,
  onClose,
  onComplete,
}: SteadyPortraitCropModalProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [videoAspect, setVideoAspect] = useState<number>(16 / 9);
  const [focalX, setFocalX] = useState<number>(0.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [progress, setProgress] = useState<{
    phase: string;
    percent: number;
    currentSec?: number;
    totalSec?: number;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  // Buffer video into local Blob URL for smooth scrubbing + CORS-safe canvas recording
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setBlobUrl(null);
    setLoadError(null);

    fetch(videoUrl, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setLoadError(err?.message || 'Kon 16:9 video niet laden.');
      });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [videoUrl]);

  // Exact 9:16 crop window width as a percentage of the 16:9 stage width
  const frameWidthPct = Math.min(100, ((9 / 16) / Math.max(0.5, videoAspect)) * 100);
  const maxLeftPct = Math.max(0, 100 - frameWidthPct);
  const leftPct = focalX * maxLeftPct;

  const updateFocalFromClientX = (clientX: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const framePx = (frameWidthPct / 100) * rect.width;
    const usableW = Math.max(1, rect.width - framePx);
    // Center the 9:16 frame on the pointer's X coordinate
    const rawLeft = clientX - rect.left - framePx / 2;
    const nextFocal = Math.max(0, Math.min(1, rawLeft / usableW));
    setFocalX(nextFocal);
  };

  const handleTogglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const handleRenderAndPlace = async () => {
    if (!blobUrl || isRendering) return;
    setIsRendering(true);
    setLoadError(null);
    setProgress({ phase: 'Voorbereiden…', percent: 2 });

    // Pause preview playback while rendering
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await cropSteadyClipToPortrait({
        sourceUrl: blobUrl,
        focalX,
        baseName: `${cue.mmSs}_${cue.text.slice(0, 32)}`,
        signal: controller.signal,
        onProgress: (p) =>
          setProgress({
            phase: p.phase,
            percent: p.percent,
            currentSec: p.currentSec,
            totalSec: p.totalSec,
          }),
      });

      const file = new File([result.blob], result.filename, {
        type: result.mimeType,
      });

      setProgress({ phase: 'Plaatsen in Portrait-slot (9:16)…', percent: 99 });
      await onComplete(file);
    } catch (err: any) {
      if (!controller.signal.aborted) {
        setLoadError(err?.message || 'Uitsnijden naar 9:16 is mislukt.');
      }
      setIsRendering(false);
      setProgress(null);
    } finally {
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    onClose();
  };

  const fmtTime = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  return (
    <div
      onClick={() => {
        if (!isRendering) handleCancel();
      }}
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl bg-[#16110d] border border-earth-gold/35 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[94vh]"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4 bg-black/30">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-earth-gold text-xs font-bold uppercase tracking-wider">
              <Scissors className="w-3.5 h-3.5" />
              <span>Steady 16:9 → 9:16 Clip Maker</span>
            </div>
            <p className="text-sm font-serif text-white/90 truncate mt-0.5">
              &ldquo;{cue.text}&rdquo;
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            title="Sluiten"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          <p className="text-xs text-white/65">
            Sleep het gouden <strong className="text-earth-gold">9:16 kader</strong> naar de gewenste plek op de 16:9 video (of gebruik de slider hieronder). De clip wordt precies op deze vaste positie uitgesneden en direct in het <strong className="text-emerald-300">Portrait-slot links</strong> geplaatst.
          </p>

          {/* Interactive 16:9 Stage with Draggable 9:16 Frame */}
          <div className="flex justify-center">
            <div
              ref={stageRef}
              onPointerDown={(e) => {
                if (isRendering || !blobUrl) return;
                draggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateFocalFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current || isRendering) return;
                updateFocalFromClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                if (!draggingRef.current) return;
                draggingRef.current = false;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {}
              }}
              className={`relative w-full max-w-3xl aspect-video bg-black rounded-xl overflow-hidden border border-white/15 select-none touch-none ${
                isRendering ? 'cursor-wait' : 'cursor-ew-resize'
              }`}
            >
              {!blobUrl && !loadError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/60 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-earth-gold" />
                  <span>16:9 video laden…</span>
                </div>
              )}

              {loadError && (
                <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-red-300 text-xs">
                  {loadError}
                </div>
              )}

              {blobUrl && (
                <>
                  <video
                    ref={videoRef}
                    src={blobUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      if (v.videoWidth > 0 && v.videoHeight > 0) {
                        setVideoAspect(v.videoWidth / v.videoHeight);
                      }
                      setDuration(isFinite(v.duration) ? v.duration : 0);
                    }}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    className="w-full h-full object-contain pointer-events-none"
                  />

                  {/* Dimmed outer areas (left & right of the 9:16 crop window) */}
                  <div
                    className="absolute top-0 bottom-0 left-0 bg-black/65 pointer-events-none"
                    style={{ width: `${leftPct}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 right-0 bg-black/65 pointer-events-none"
                    style={{ width: `${Math.max(0, 100 - leftPct - frameWidthPct)}%` }}
                  />

                  {/* Bright Golden 9:16 Selection Frame */}
                  <div
                    className="absolute top-0 bottom-0 border-2 border-earth-gold shadow-[0_0_24px_rgba(212,175,55,0.5)] pointer-events-none"
                    style={{
                      left: `${leftPct}%`,
                      width: `${frameWidthPct}%`,
                    }}
                  >
                    {/* Subtle rule-of-thirds guides */}
                    <div className="absolute inset-y-0 left-1/3 w-px bg-earth-gold/25" />
                    <div className="absolute inset-y-0 left-2/3 w-px bg-earth-gold/25" />
                    <div className="absolute inset-x-0 top-1/3 h-px bg-earth-gold/25" />
                    <div className="absolute inset-x-0 top-2/3 h-px bg-earth-gold/25" />

                    {/* Top badge inside frame */}
                    <div className="absolute top-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/80 border border-earth-gold/60 text-[10px] font-bold text-earth-gold whitespace-nowrap">
                      9:16 · {Math.round(focalX * 100)}%
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Video Timeline + Play/Pause */}
          {blobUrl && (
            <div className="flex items-center gap-3 px-1">
              <button
                type="button"
                onClick={handleTogglePlay}
                disabled={isRendering}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-earth-gold hover:text-black text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40"
                title={isPlaying ? 'Pauzeer' : 'Speel af'}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
              </button>
              <span className="text-[11px] font-mono text-white/70 w-10 text-right shrink-0">
                {fmtTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.05}
                value={currentTime}
                disabled={isRendering}
                onChange={(e) => {
                  const t = parseFloat(e.target.value);
                  setCurrentTime(t);
                  if (videoRef.current) videoRef.current.currentTime = t;
                }}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[11px] font-mono text-white/45 w-10 shrink-0">
                {fmtTime(duration)}
              </span>
            </div>
          )}

          {/* Horizontal Frame Position Slider + Quick Presets */}
          <div className="bg-white/[0.03] border border-white/10 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white/80">
                Horizontale positie 9:16 kader
              </span>
              <div className="flex items-center gap-1.5">
                {[
                  { label: 'Links', val: 0 },
                  { label: 'Midden', val: 0.5 },
                  { label: 'Rechts', val: 1 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={isRendering}
                    onClick={() => setFocalX(preset.val)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer disabled:opacity-40 ${
                      Math.abs(focalX - preset.val) < 0.03
                        ? 'bg-earth-gold text-black border-earth-gold'
                        : 'bg-white/5 text-white/70 border-white/15 hover:border-earth-gold/50 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[10px] text-white/45 w-10">Links</span>
              <input
                type="range"
                min={0}
                max={100}
                step={0.5}
                value={Math.round(focalX * 1000) / 10}
                disabled={isRendering}
                onChange={(e) => setFocalX(parseFloat(e.target.value) / 100)}
                className="flex-1 accent-amber-400 cursor-pointer"
              />
              <span className="text-[10px] text-white/45 w-10 text-right">Rechts</span>
            </div>
          </div>

          {/* Progress Bar while Rendering */}
          {progress && (
            <div className="bg-earth-gold/10 border border-earth-gold/30 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-earth-gold font-medium flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {progress.phase}
                </span>
                <span className="font-mono text-earth-gold">
                  {progress.totalSec && progress.totalSec > 0
                    ? `${fmtTime(progress.currentSec || 0)} / ${fmtTime(progress.totalSec)} · `
                    : ''}
                  {progress.percent}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-black/50 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-earth-gold to-emerald-400 transition-all duration-200"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-black/30 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 rounded-xl text-xs font-medium text-white/70 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
          >
            {isRendering ? 'Annuleren' : 'Sluiten'}
          </button>
          <button
            type="button"
            onClick={handleRenderAndPlace}
            disabled={!blobUrl || isRendering}
            className="px-5 py-2.5 rounded-xl text-xs font-bold bg-earth-gold hover:bg-amber-300 text-black flex items-center gap-2 shadow-lg shadow-earth-gold/25 transition-all cursor-pointer disabled:opacity-40"
          >
            {isRendering ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Bezig met uitsnijden…</span>
              </>
            ) : (
              <>
                <Scissors className="w-4 h-4" />
                <span>Maak steady 9:16 &amp; plaats in Portrait-slot</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
