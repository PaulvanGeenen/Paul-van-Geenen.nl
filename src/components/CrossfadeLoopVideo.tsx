import React, { useEffect, useRef, useState } from 'react';

interface CrossfadeLoopVideoProps {
  src: string;
  alternateSrc?: string;
  isPlaying: boolean;
  className?: string;
}

/**
 * Plays a muted MP4 in a continuous, seamless loop using two stacked <video> decks.
 * Before the active deck finishes, the second deck starts from 0:00 and fades in
 * on top over ~1.1s while the outgoing deck stays opaque underneath, preventing any
 * black flash between loops.
 */
export function CrossfadeLoopVideo({ src, alternateSrc, isPlaying, className = '' }: CrossfadeLoopVideoProps) {
  const deckARef = useRef<HTMLVideoElement | null>(null);
  const deckBRef = useRef<HTMLVideoElement | null>(null);
  const [activeDeck, setActiveDeck] = useState<'A' | 'B'>('A');
  const [incomingDeck, setIncomingDeck] = useState<'A' | 'B' | null>(null);
  const [incomingVisible, setIncomingVisible] = useState(false);
  const isCrossfadingRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);

  const clearFadeTimer = () => {
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  };

  // Reset decks when video src changes
  useEffect(() => {
    clearFadeTimer();
    isCrossfadingRef.current = false;
    setActiveDeck('A');
    setIncomingDeck(null);
    setIncomingVisible(false);

    const a = deckARef.current;
    const b = deckBRef.current;
    if (b) {
      try {
        b.pause();
        b.currentTime = 0;
      } catch {}
    }
    if (a) {
      try {
        a.load();
        a.currentTime = 0;
        if (isPlaying) a.play().catch(() => {});
      } catch {}
    }
    return () => clearFadeTimer();
  }, [src]);

  // Sync play/pause with the active MP3 playback state
  useEffect(() => {
    const activeEl = activeDeck === 'A' ? deckARef.current : deckBRef.current;
    const idleEl = activeDeck === 'A' ? deckBRef.current : deckARef.current;

    if (isPlaying) {
      if (activeEl && activeEl.paused) {
        activeEl.play().catch(() => {});
      }
    } else {
      if (activeEl && !activeEl.paused) activeEl.pause();
      if (idleEl && !idleEl.paused) idleEl.pause();
    }
  }, [isPlaying, activeDeck]);

  const triggerCrossfade = (fromDeck: 'A' | 'B') => {
    if (isCrossfadingRef.current) return;
    const toDeck: 'A' | 'B' = fromDeck === 'A' ? 'B' : 'A';
    const outEl = fromDeck === 'A' ? deckARef.current : deckBRef.current;
    const inEl = toDeck === 'A' ? deckARef.current : deckBRef.current;
    if (!inEl) return;

    isCrossfadingRef.current = true;
    try {
      inEl.currentTime = 0;
    } catch {}
    if (isPlaying) {
      inEl.play().catch(() => {});
    }

    // Place incoming deck on top at opacity 0, then animate to opacity 100 over 1000ms
    setIncomingVisible(false);
    setIncomingDeck(toDeck);
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setIncomingVisible(true);
      });
    });

    clearFadeTimer();
    fadeTimerRef.current = window.setTimeout(() => {
      setActiveDeck(toDeck);
      setIncomingDeck(null);
      setIncomingVisible(false);
      isCrossfadingRef.current = false;
      if (outEl) {
        try {
          outEl.pause();
          outEl.currentTime = 0;
        } catch {}
      }
    }, 1100);
  };

  const handleTimeUpdate = (deck: 'A' | 'B', el: HTMLVideoElement) => {
    if (!isPlaying || isCrossfadingRef.current) return;
    if (deck !== activeDeck) return;
    const dur = el.duration;
    if (!dur || !isFinite(dur) || dur <= 0) return;
    const fadeWindow = Math.min(1.25, dur * 0.35);
    if (dur - el.currentTime <= fadeWindow) {
      triggerCrossfade(deck);
    }
  };

  const getDeckClass = (deck: 'A' | 'B') => {
    const isIncoming = incomingDeck === deck;
    const isActive = activeDeck === deck;
    if (isIncoming) {
      return `z-20 transition-opacity duration-1000 ease-in-out ${incomingVisible ? 'opacity-100' : 'opacity-0'}`;
    }
    if (isActive) {
      return 'z-10 opacity-100 transition-none';
    }
    return 'z-0 opacity-0 transition-none';
  };

  return (
    <div className={`relative w-full h-full bg-black overflow-hidden ${className}`}>
      <video
        ref={deckARef}
        src={src}
        muted
        playsInline
        preload="auto"
        onTimeUpdate={(e) => handleTimeUpdate('A', e.currentTarget)}
        onEnded={() => {
          if (activeDeck === 'A' && !isCrossfadingRef.current) triggerCrossfade('A');
        }}
        className={`absolute inset-0 w-full h-full object-contain pointer-events-none select-none ${getDeckClass('A')}`}
      />
      <video
        ref={deckBRef}
        src={src}
        muted
        playsInline
        preload="auto"
        onTimeUpdate={(e) => handleTimeUpdate('B', e.currentTarget)}
        onEnded={() => {
          if (activeDeck === 'B' && !isCrossfadingRef.current) triggerCrossfade('B');
        }}
        className={`absolute inset-0 w-full h-full object-contain pointer-events-none select-none ${getDeckClass('B')}`}
      />
      {/* Pre-buffer the alternate orientation MP4 so rotating the phone switches instantly */}
      {alternateSrc && alternateSrc !== src && (
        <video
          src={alternateSrc}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
          className="absolute w-px h-px opacity-0 pointer-events-none"
        />
      )}
    </div>
  );
}
