import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eye,
  Heart,
  Loader2,
  Music,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AiBlooperAudioTrack,
  AiBlooperItem,
  fetchAiBlooperAudio,
  fetchAiBloopers,
  getLikedAiBlooperIds,
  markAiBloopersSeen,
  toggleAiBlooperLike,
} from '../lib/aiBloopers';
import { aiGalleryTranslations } from '../lib/aiGalleryTranslations';
import { getUserGeoLocation } from '../lib/analytics';
import {
  detectMusicLanguageFromCountry,
  getInitialMusicLanguage,
  getStoredMusicLanguage,
  setStoredMusicLanguage,
  MusicLanguage,
} from '../lib/musicTranslations';
import { AiBlooperLightbox, downloadAiBlooperImage } from '../components/AiBlooperLightbox';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { useAudio } from '../context/AudioContext';

const CROSSFADE_SEC = 5;

export function AiBloopersGallery({ skipWarning = false }: { skipWarning?: boolean }) {
  const { reportVideoAudioStatus } = useAudio();

  const [lang, setLang] = useState<MusicLanguage>(getInitialMusicLanguage);
  const handleSelectLang = (nextLang: MusicLanguage) => {
    setLang(nextLang);
    setStoredMusicLanguage(nextLang);
  };
  const txt = aiGalleryTranslations[lang];

  const [items, setItems] = useState<AiBlooperItem[]>([]);
  const [audioTracks, setAudioTracks] = useState<AiBlooperAudioTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [acceptedWarning, setAcceptedWarning] = useState(skipWarning);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [likedIds, setLikedIds] = useState<Set<number>>(() => getLikedAiBlooperIds());

  // Crossfading dual-deck playlist state
  const [currentTrackIdx, setCurrentTrackIdx] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(false);

  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');
  const currentIdxRef = useRef(0);
  const crossfadingRef = useRef(false);
  const audioTracksRef = useRef<AiBlooperAudioTrack[]>([]);
  const fadeTimersRef = useRef<WeakMap<HTMLAudioElement, number>>(new WeakMap());
  const autoStartAttemptedRef = useRef(false);

  useEffect(() => {
    if (getStoredMusicLanguage()) return;
    getUserGeoLocation()
      .then((geo) => {
        if (geo?.country && !getStoredMusicLanguage()) {
          setLang(detectMusicLanguageFromCountry(geo.country));
        }
      })
      .catch(() => {});
  }, []);

  // Probeer direct bij binnenkomst fullscreen te openen (net als de homepage);
  // als de browser dit blokkeert zonder klikgebaar, activeer dan bij de allereerste klik/tik.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const tryFullscreen = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      }
    };
    tryFullscreen();

    const onFirstGesture = () => {
      tryFullscreen();
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };
    window.addEventListener('pointerdown', onFirstGesture, true);
    window.addEventListener('keydown', onFirstGesture, true);
    return () => {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('keydown', onFirstGesture, true);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [list, tracks] = await Promise.all([fetchAiBloopers(), fetchAiBlooperAudio()]);
      if (!cancelled) {
        setItems(list);
        setAudioTracks(tracks);
        audioTracksRef.current = tracks;
        if (skipWarning) {
          markAiBloopersSeen(list);
        }
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [skipWarning]);

  // Onderdruk globale site-ambient audio zolang de galerij-afspeellijst actief is
  useEffect(() => {
    reportVideoAudioStatus(isAudioPlaying);
    return () => {
      reportVideoAudioStatus(false);
    };
  }, [isAudioPlaying, reportVideoAudioStatus]);

  // Cleanup audio bij verlaten van de pagina
  useEffect(() => {
    return () => {
      [deckARef.current, deckBRef.current].forEach((el) => {
        if (!el) return;
        const t = fadeTimersRef.current.get(el);
        if (t) window.clearInterval(t);
        try {
          el.pause();
          el.src = '';
        } catch {}
      });
    };
  }, []);

  const fadeAudio = (
    el: HTMLAudioElement,
    from: number,
    to: number,
    durationMs: number,
    onDone?: () => void
  ) => {
    const prevTimer = fadeTimersRef.current.get(el);
    if (prevTimer) window.clearInterval(prevTimer);

    const steps = 20;
    const stepMs = Math.max(20, Math.round(durationMs / steps));
    let step = 0;
    try {
      el.volume = Math.max(0, Math.min(1, from));
    } catch {}

    const timer = window.setInterval(() => {
      step++;
      const progress = Math.min(1, step / steps);
      const nextVol = from + (to - from) * progress;
      try {
        el.volume = Math.max(0, Math.min(1, nextVol));
      } catch {}
      if (progress >= 1) {
        window.clearInterval(timer);
        fadeTimersRef.current.delete(el);
        onDone?.();
      }
    }, stepMs);
    fadeTimersRef.current.set(el, timer);
  };

  const startTrackOnDeck = (
    trackIdx: number,
    fadeInMs = 1500,
    fadeOutCurrentMs = CROSSFADE_SEC * 1000,
    onBlocked?: () => void
  ) => {
    const list = audioTracksRef.current;
    if (list.length === 0) return;
    const safeIdx = ((trackIdx % list.length) + list.length) % list.length;
    const track = list[safeIdx];
    if (!track) return;

    const outgoingEl = activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
    const nextDeck: 'A' | 'B' = activeDeckRef.current === 'A' ? 'B' : 'A';
    const incomingEl = nextDeck === 'A' ? deckARef.current : deckBRef.current;
    if (!incomingEl) return;

    activeDeckRef.current = nextDeck;
    currentIdxRef.current = safeIdx;
    setCurrentTrackIdx(safeIdx);
    crossfadingRef.current = true;

    if (outgoingEl && outgoingEl !== incomingEl && !outgoingEl.paused) {
      const startVol = outgoingEl.volume;
      fadeAudio(outgoingEl, startVol, 0, fadeOutCurrentMs, () => {
        try {
          outgoingEl.pause();
          outgoingEl.currentTime = 0;
        } catch {}
      });
    }

    try {
      incomingEl.src = track.url;
      incomingEl.currentTime = 0;
      incomingEl.muted = isAudioMuted;
      incomingEl.volume = 0;
      const p = incomingEl.play();
      if (p !== undefined) {
        p.then(() => {
          setIsAudioPlaying(true);
          fadeAudio(incomingEl, 0, isAudioMuted ? 0 : 0.85, fadeInMs, () => {
            crossfadingRef.current = false;
          });
        }).catch(() => {
          crossfadingRef.current = false;
          setIsAudioPlaying(false);
          onBlocked?.();
        });
      } else {
        setIsAudioPlaying(true);
        fadeAudio(incomingEl, 0, isAudioMuted ? 0 : 0.85, fadeInMs, () => {
          crossfadingRef.current = false;
        });
      }
    } catch {
      crossfadingRef.current = false;
    }
  };

  // Bij directe link (skipWarning): probeer muziek meteen te starten, of anders bij de eerste klik/tik
  useEffect(() => {
    if (!skipWarning || loading || audioTracks.length === 0 || autoStartAttemptedRef.current) return;
    autoStartAttemptedRef.current = true;

    const attachGestureFallback = () => {
      const startOnGesture = () => {
        window.removeEventListener('pointerdown', startOnGesture);
        window.removeEventListener('keydown', startOnGesture);
        const activeEl = activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
        if (activeEl && activeEl.paused) {
          startTrackOnDeck(currentIdxRef.current, 1500, 0);
        }
      };
      window.addEventListener('pointerdown', startOnGesture, { once: true });
      window.addEventListener('keydown', startOnGesture, { once: true });
    };

    startTrackOnDeck(0, 1500, 0, attachGestureFallback);
  }, [skipWarning, loading, audioTracks.length]);

  const handleTimeUpdateForDeck = (deck: 'A' | 'B', el: HTMLAudioElement | null) => {
    if (!el || activeDeckRef.current !== deck || crossfadingRef.current) return;
    if (audioTracks.length === 0) return;
    const dur = el.duration;
    if (Number.isFinite(dur) && dur > CROSSFADE_SEC + 1) {
      const remaining = dur - el.currentTime;
      if (remaining <= CROSSFADE_SEC && remaining > 0.05) {
        startTrackOnDeck(currentIdxRef.current + 1, CROSSFADE_SEC * 1000, remaining * 1000);
      }
    }
  };

  const handleEndedForDeck = (deck: 'A' | 'B') => {
    if (activeDeckRef.current !== deck || crossfadingRef.current) return;
    if (audioTracks.length === 0) return;
    startTrackOnDeck(currentIdxRef.current + 1, 1200, 300);
  };

  const togglePlayPause = () => {
    if (audioTracks.length === 0) return;
    const activeEl = activeDeckRef.current === 'A' ? deckARef.current : deckBRef.current;
    if (!activeEl) return;

    if (isAudioPlaying && !activeEl.paused) {
      fadeAudio(activeEl, activeEl.volume, 0, 500, () => {
        try {
          activeEl.pause();
        } catch {}
      });
      setIsAudioPlaying(false);
    } else {
      if (!activeEl.src) {
        startTrackOnDeck(currentIdxRef.current, 1200, 0);
      } else {
        activeEl.muted = isAudioMuted;
        const p = activeEl.play();
        if (p !== undefined) {
          p.then(() => {
            setIsAudioPlaying(true);
            fadeAudio(activeEl, 0, isAudioMuted ? 0 : 0.85, 600);
          }).catch(() => {});
        }
      }
    }
  };

  const toggleMute = () => {
    const nextMuted = !isAudioMuted;
    setIsAudioMuted(nextMuted);
    [deckARef.current, deckBRef.current].forEach((el) => {
      if (!el) return;
      el.muted = nextMuted;
      if (!nextMuted && !el.paused && el.volume === 0) {
        el.volume = 0.85;
      }
    });
  };

  const handleToggleLike = async (target: AiBlooperItem) => {
    const wasLiked = likedIds.has(target.id);
    setLikedIds((prev) => {
      const next = new Set(prev);
      if (wasLiked) next.delete(target.id);
      else next.add(target.id);
      return next;
    });
    setItems((prev) =>
      prev.map((it) =>
        it.id === target.id
          ? { ...it, likes: Math.max(0, (it.likes ?? 0) + (wasLiked ? -1 : 1)) }
          : it
      )
    );
    const res = await toggleAiBlooperLike(target.id);
    if (res.likes !== null) {
      setItems((prev) =>
        prev.map((it) => (it.id === target.id ? { ...it, likes: res.likes! } : it))
      );
    }
  };

  const activeTrack = audioTracks[currentTrackIdx];

  return (
    <div className="min-h-screen bg-[#0c0a09] text-earth-light pt-24 pb-24 px-4 sm:px-8">
      <audio
        ref={deckARef}
        preload="auto"
        playsInline
        onTimeUpdate={() => handleTimeUpdateForDeck('A', deckARef.current)}
        onEnded={() => handleEndedForDeck('A')}
      />
      <audio
        ref={deckBRef}
        preload="auto"
        playsInline
        onTimeUpdate={() => handleTimeUpdateForDeck('B', deckBRef.current)}
        onEnded={() => handleEndedForDeck('B')}
      />

      <div className="max-w-6xl mx-auto space-y-10">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <Link
              to="/de-echo"
              className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-earth-gold hover:text-amber-300 transition-colors mb-3"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {txt.backToBehind}
            </Link>
            <h1 className="text-3xl sm:text-4xl font-serif text-white font-bold">
              {txt.title}
            </h1>
            <p className="text-sm text-earth-light/70 mt-2 max-w-2xl leading-relaxed">
              {txt.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            {!loading && items.length > 0 && (
              <div className="text-xs font-mono text-earth-light/50 bg-white/5 px-3.5 py-2 rounded-full">
                {items.length} {items.length === 1 ? txt.imageSingular : txt.imagePlural}
              </div>
            )}
            <LanguageSwitcher lang={lang} onSelect={handleSelectLang} align="right" size="sm" />
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-earth-light/60 text-sm">
            <Loader2 className="w-6 h-6 animate-spin text-earth-gold" />
            <span>{txt.loading}</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-sm text-earth-light/50 bg-white/5 rounded-2xl">
            {txt.empty}
          </div>
        ) : !acceptedWarning ? (
          <div className="max-w-xl mx-auto my-12 bg-[#161210] border border-red-500/40 rounded-3xl p-8 text-center shadow-2xl space-y-5">
            <div className="w-14 h-14 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7 text-red-400" />
            </div>
            <h2 className="text-2xl font-serif text-white font-bold">
              {txt.warningTitle}
            </h2>
            <p className="text-sm text-earth-light/75 leading-relaxed">
              {txt.warningBody}
            </p>
            <button
              type="button"
              onClick={() => {
                setAcceptedWarning(true);
                markAiBloopersSeen(items);
                if (!document.fullscreenElement) {
                  document.documentElement.requestFullscreen?.().catch(() => {});
                }
                if (audioTracks.length > 0) {
                  startTrackOnDeck(0, 1500, 0);
                }
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold shadow-lg shadow-red-950/50 transition-all cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              {txt.warningBtn(items.length)}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
            {items.map((item, idx) => (
              <div
                key={item.id}
                onClick={() => setLightboxIdx(idx)}
                className="group relative aspect-square rounded-2xl overflow-hidden bg-black shadow-lg cursor-pointer"
              >
                <img
                  src={item.url}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleLike(item);
                  }}
                  title={txt.likeTitle}
                  className={`absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md transition-all cursor-pointer ${
                    likedIds.has(item.id)
                      ? 'bg-rose-600 text-white opacity-100'
                      : (item.likes ?? 0) > 0
                        ? 'bg-black/75 hover:bg-black/90 text-white/90 opacity-100'
                        : 'bg-black/75 hover:bg-black/90 text-white/90 opacity-75 sm:opacity-0 sm:group-hover:opacity-100'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${likedIds.has(item.id) ? 'fill-current' : ''}`} />
                  {(item.likes ?? 0) > 0 && <span>{item.likes}</span>}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadAiBlooperImage(item);
                  }}
                  title={txt.downloadTitle}
                  className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/75 hover:bg-earth-gold text-white hover:text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-md cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Floating Soundtrack Bar (visible when warning accepted and playlist has tracks) */}
      {acceptedWarning && audioTracks.length > 0 && activeTrack && (
        <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2.5 bg-[#181411]/95 backdrop-blur-md border border-earth-gold/35 rounded-full px-3.5 py-2 shadow-2xl max-w-[92vw]">
          <Music className={`w-4 h-4 text-earth-gold shrink-0 ${isAudioPlaying ? 'animate-pulse' : ''}`} />
          <div className="min-w-0 max-w-[160px] sm:max-w-[220px]">
            {!/^\d+$/.test((activeTrack.title || '').trim()) && (
              <div className="text-xs font-medium text-white truncate">{activeTrack.title}</div>
            )}
            <div className="text-[10px] font-mono text-earth-light/50">
              {currentTrackIdx + 1} / {audioTracks.length}
            </div>
          </div>

          {audioTracks.length > 1 && (
            <button
              type="button"
              onClick={() => startTrackOnDeck(currentIdxRef.current - 1, 5000, 5000)}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
              title={txt.prevTrackTitle}
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={togglePlayPause}
            className="w-8 h-8 rounded-full bg-earth-gold hover:bg-amber-400 text-black flex items-center justify-center shrink-0 cursor-pointer"
            title={isAudioPlaying ? txt.pauseTitle : txt.playTitle}
          >
            {isAudioPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          {audioTracks.length > 1 && (
            <button
              type="button"
              onClick={() => startTrackOnDeck(currentIdxRef.current + 1, 5000, 5000)}
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
              title={txt.nextTrackTitle}
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={toggleMute}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
            title={isAudioMuted ? txt.unmuteTitle : txt.muteTitle}
          >
            {isAudioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}

      <AiBlooperLightbox
        items={items}
        activeIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        likedIds={likedIds}
        onToggleLike={handleToggleLike}
        lang={lang}
      />
    </div>
  );
}
