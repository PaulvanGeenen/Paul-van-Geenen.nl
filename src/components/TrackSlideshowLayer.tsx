import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface SlideshowMediaItem {
  seconds: number;
  mmSs: string;
  url: string;
  type: 'image' | 'video';
  filename?: string;
}

interface TimedSlide extends SlideshowMediaItem {
  triggerAt: number;
}

interface VisualLayer {
  key: string;
  url: string;
  type: 'image' | 'video';
}

interface TrackSlideshowLayerProps {
  baseImageUrl: string;
  alt: string;
  fallbackImageUrl?: string;
  slides: SlideshowMediaItem[];
  currentTime: number;
  isPlaying: boolean;
  trackKey: string;
}

const CROSSFADE_MS = 1350;

/**
 * Generates subtle, organic human-feeling timing offsets per slide (-0.65s to +0.65s)
 * so transitions breathe naturally slightly before or after the subtitle tick
 * instead of feeling mechanically locked to the subtitle timestamp.
 */
function buildOrganicSchedule(slides: SlideshowMediaItem[]): TimedSlide[] {
  if (!slides || slides.length === 0) return [];
  const sorted = slides.slice().sort((a, b) => a.seconds - b.seconds);
  const result: TimedSlide[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const slide = sorted[i];
    // Pick a gentle offset between -0.65s and +0.65s, avoiding exact 0.0
    let jitter = Math.random() * 1.3 - 0.65;
    if (Math.abs(jitter) < 0.15) {
      jitter = jitter < 0 ? -0.22 : 0.22;
    }
    let triggerAt = Math.max(0.8, slide.seconds + jitter);

    // Ensure strictly ascending spacing of at least 1.1s so slides never collide
    if (i > 0) {
      const prevTrigger = result[i - 1].triggerAt;
      if (triggerAt < prevTrigger + 1.1) {
        triggerAt = prevTrigger + 1.1;
      }
    }

    result.push({
      ...slide,
      triggerAt: Math.round(triggerAt * 100) / 100,
    });
  }

  return result;
}

function SlideSlotView({
  visual,
  isActive,
  alt,
  fallbackImageUrl,
  isPlaying,
  onMediaReady,
}: {
  visual: VisualLayer | null;
  isActive: boolean;
  alt: string;
  fallbackImageUrl?: string;
  isPlaying: boolean;
  onMediaReady?: (key: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const readyNotifiedKeyRef = useRef<string | null>(null);

  const notifyReady = (key: string) => {
    if (readyNotifiedKeyRef.current === key) return;
    readyNotifiedKeyRef.current = key;
    onMediaReady?.(key);
  };

  useEffect(() => {
    if (!visual || visual.type !== 'video') return;
    const fg = videoRef.current;
    if (!fg) return;

    if (fg.readyState >= 2) {
      notifyReady(visual.key);
    }

    if (isActive && isPlaying) {
      try {
        if (fg.paused) {
          fg.play().catch(() => {});
        }
      } catch {}
    } else if (!isActive) {
      // Keep incoming video pre-playing if it's about to fade in, or pause outgoing after fade-out
      const timer = window.setTimeout(() => {
        if (fg && !isActive) {
          fg.pause();
        }
      }, CROSSFADE_MS + 120);
      return () => window.clearTimeout(timer);
    } else if (!isPlaying) {
      fg.pause();
    }
  }, [visual, isActive, isPlaying]);

  if (!visual) return null;

  return (
    <div
      className="absolute inset-0 w-full h-full overflow-hidden pointer-events-none"
      style={{
        opacity: isActive ? 1 : 0,
        zIndex: isActive ? 12 : 11,
        transition: `opacity ${CROSSFADE_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
        willChange: 'opacity',
      }}
    >
      {visual.type === 'video' ? (
        <video
          ref={videoRef}
          key={`fg-vid-${visual.key}`}
          src={visual.url}
          muted
          loop
          playsInline
          autoPlay={isPlaying}
          preload="auto"
          onLoadedData={() => {
            if (videoRef.current && isPlaying) {
              videoRef.current.play().catch(() => {});
            }
            notifyReady(visual.key);
          }}
          onCanPlay={() => {
            if (videoRef.current && isPlaying) {
              videoRef.current.play().catch(() => {});
            }
            notifyReady(visual.key);
          }}
          className="w-full h-full object-cover object-center select-none pointer-events-none"
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
        />
      ) : (
        <img
          key={`fg-img-${visual.key}`}
          src={visual.url}
          alt={alt}
          className="w-full h-full object-cover object-center select-none pointer-events-none"
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
          referrerPolicy="no-referrer"
          onError={(e) => {
            const target = e.currentTarget;
            if (fallbackImageUrl && target.src !== fallbackImageUrl) {
              target.src = fallbackImageUrl;
            }
          }}
        />
      )}
    </div>
  );
}

export const TrackSlideshowLayer: React.FC<TrackSlideshowLayerProps> = ({
  baseImageUrl,
  alt,
  fallbackImageUrl,
  slides,
  currentTime,
  isPlaying,
  trackKey,
}) => {
  // Recompute subtle organic timing schedule once per track + slide-set
  const scheduleKey = useMemo(
    () => `${trackKey}::${slides.map((s) => `${s.mmSs}:${s.url}`).join('|')}`,
    [trackKey, slides]
  );

  const scheduledSlides = useMemo(() => buildOrganicSchedule(slides), [scheduleKey]);

  // Determine which visual should be shown at the current playback time
  const targetVisual: VisualLayer = useMemo(() => {
    if (scheduledSlides.length > 0) {
      let active: TimedSlide | null = null;
      for (let i = 0; i < scheduledSlides.length; i++) {
        if (currentTime >= scheduledSlides[i].triggerAt) {
          active = scheduledSlides[i];
        } else {
          break;
        }
      }
      if (active) {
        return {
          key: `slide:${active.url}`,
          url: active.url,
          type: active.type,
        };
      }
    }
    return {
      key: `base:${baseImageUrl}`,
      url: baseImageUrl,
      type: 'image',
    };
  }, [scheduledSlides, currentTime, baseImageUrl]);

  // Smart lookahead: find the next 2 upcoming video slides so the browser pre-buffers them well ahead of time
  const upcomingVideoUrls = useMemo(() => {
    if (scheduledSlides.length === 0) return [];
    const upcoming = scheduledSlides
      .filter((s) => s.type === 'video' && s.triggerAt > currentTime - 1 && s.url !== targetVisual.url)
      .slice(0, 2)
      .map((s) => s.url);
    return upcoming;
  }, [scheduledSlides, Math.floor(currentTime / 2), targetVisual.url]);

  // Dual-layer crossfade decks
  const [slotA, setSlotA] = useState<VisualLayer | null>(targetVisual);
  const [slotB, setSlotB] = useState<VisualLayer | null>(null);
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>('A');

  const activeSlotRef = useRef<'A' | 'B'>('A');
  const currentKeyRef = useRef<string>(targetVisual.key);
  const prevTrackKeyRef = useRef<string>(trackKey);
  const transitionTokenRef = useRef<number>(0);
  const pendingVideoFlipRef = useRef<{
    key: string;
    token: number;
    nextSlot: 'A' | 'B';
    timer: number;
  } | null>(null);

  const flipToSlot = (nextSlot: 'A' | 'B', token: number) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (transitionTokenRef.current !== token) return;
        activeSlotRef.current = nextSlot;
        setActiveSlot(nextSlot);
      });
    });
  };

  const handleVideoReady = (readyKey: string) => {
    const pending = pendingVideoFlipRef.current;
    if (!pending || pending.key !== readyKey) return;
    window.clearTimeout(pending.timer);
    pendingVideoFlipRef.current = null;
    flipToSlot(pending.nextSlot, pending.token);
  };

  // Instant reset when switching tracks (so swipe/next track never crossfades from previous track)
  useEffect(() => {
    if (prevTrackKeyRef.current !== trackKey) {
      prevTrackKeyRef.current = trackKey;
      transitionTokenRef.current += 1;
      if (pendingVideoFlipRef.current) {
        window.clearTimeout(pendingVideoFlipRef.current.timer);
        pendingVideoFlipRef.current = null;
      }
      const initial: VisualLayer = {
        key: `base:${baseImageUrl}`,
        url: baseImageUrl,
        type: 'image',
      };
      currentKeyRef.current = initial.key;
      activeSlotRef.current = 'A';
      setSlotA(initial);
      setSlotB(null);
      setActiveSlot('A');
    }
  }, [trackKey, baseImageUrl]);

  // Preload upcoming 3 image slides in memory for zero-flicker transitions
  useEffect(() => {
    if (scheduledSlides.length === 0) return;
    let nextIdx = scheduledSlides.findIndex((s) => s.triggerAt > currentTime);
    if (nextIdx === -1) nextIdx = 0;
    const toPreload = scheduledSlides.slice(nextIdx, nextIdx + 4);
    toPreload.forEach((s) => {
      if (s.type === 'image') {
        const img = new Image();
        img.src = s.url;
      }
    });
  }, [scheduledSlides, Math.floor(currentTime / 2)]);

  // Trigger simultaneous crossfade whenever targetVisual changes
  useEffect(() => {
    if (targetVisual.key === currentKeyRef.current) return;

    const token = ++transitionTokenRef.current;
    const nextSlot: 'A' | 'B' = activeSlotRef.current === 'A' ? 'B' : 'A';

    if (pendingVideoFlipRef.current) {
      window.clearTimeout(pendingVideoFlipRef.current.timer);
      pendingVideoFlipRef.current = null;
    }

    if (targetVisual.type === 'image') {
      const commitImageCrossfade = () => {
        if (transitionTokenRef.current !== token) return;
        currentKeyRef.current = targetVisual.key;
        if (nextSlot === 'A') {
          setSlotA(targetVisual);
        } else {
          setSlotB(targetVisual);
        }
        flipToSlot(nextSlot, token);
      };

      const preloader = new Image();
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        commitImageCrossfade();
      };
      const safetyTimer = window.setTimeout(done, 750);
      preloader.onload = () => {
        window.clearTimeout(safetyTimer);
        done();
      };
      preloader.onerror = () => {
        window.clearTimeout(safetyTimer);
        done();
      };
      preloader.src = targetVisual.url;
      if (preloader.complete) {
        window.clearTimeout(safetyTimer);
        done();
      }
      return () => {
        window.clearTimeout(safetyTimer);
      };
    } else {
      // Mount video into inactive slot immediately, wait for first decoded frame (or 600ms safety), then crossfade
      currentKeyRef.current = targetVisual.key;
      if (nextSlot === 'A') {
        setSlotA(targetVisual);
      } else {
        setSlotB(targetVisual);
      }

      const safetyTimer = window.setTimeout(() => {
        if (pendingVideoFlipRef.current?.token === token) {
          pendingVideoFlipRef.current = null;
          flipToSlot(nextSlot, token);
        }
      }, 600);

      pendingVideoFlipRef.current = {
        key: targetVisual.key,
        token,
        nextSlot,
        timer: safetyTimer,
      };
    }
  }, [targetVisual]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-black">
      <SlideSlotView
        visual={slotA}
        isActive={activeSlot === 'A'}
        alt={alt}
        fallbackImageUrl={fallbackImageUrl}
        isPlaying={isPlaying}
        onMediaReady={handleVideoReady}
      />
      <SlideSlotView
        visual={slotB}
        isActive={activeSlot === 'B'}
        alt={alt}
        fallbackImageUrl={fallbackImageUrl}
        isPlaying={isPlaying}
        onMediaReady={handleVideoReady}
      />

      {/* Hidden smart lookahead video preloader pool so upcoming video slides start on frame 1 with zero buffering */}
      {upcomingVideoUrls.length > 0 && (
        <div
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 w-px h-px overflow-hidden opacity-0 pointer-events-none"
        >
          {upcomingVideoUrls.map((url) => (
            <video
              key={`preload-${url}`}
              src={url}
              muted
              playsInline
              preload="auto"
            />
          ))}
        </div>
      )}
    </div>
  );
};
