import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Hand, Heart, Mouse, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { AiBlooperItem } from '../lib/aiBloopers';
import { aiGalleryTranslations } from '../lib/aiGalleryTranslations';
import { getInitialMusicLanguage, MusicLanguage } from '../lib/musicTranslations';

interface AiBlooperLightboxProps {
  items: AiBlooperItem[];
  activeIndex: number | null;
  onChangeIndex: (index: number | null) => void;
  likedIds?: Set<number>;
  onToggleLike?: (item: AiBlooperItem) => void;
  lang?: MusicLanguage;
}

export async function downloadAiBlooperImage(item: AiBlooperItem): Promise<void> {
  const filename = item.filename || 'ai-beeld.jpg';
  try {
    const res = await fetch(item.url);
    if (!res.ok) throw new Error('fetch failed');
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
  } catch {
    const a = document.createElement('a');
    a.href = item.url;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

export function AiBlooperLightbox({
  items,
  activeIndex,
  onChangeIndex,
  likedIds,
  onToggleLike,
  lang,
}: AiBlooperLightboxProps) {
  const txt = aiGalleryTranslations[lang || getInitialMusicLanguage()];
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; startScale: number } | null>(null);
  const lastTapRef = useRef<number>(0);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia?.('(pointer: fine)')?.matches;
    const canHover = window.matchMedia?.('(hover: hover)')?.matches;
    const coarse = window.matchMedia?.('(pointer: coarse)')?.matches;
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    // Laptops/desktops met touchscreen hebben vaak maxTouchPoints > 0, maar wel een muis (pointer: fine / hover: hover).
    setIsTouchDevice(Boolean((coarse && !finePointer) || (hasTouch && !finePointer && !canHover)));
  }, []);

  const resetZoom = () => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  };

  useEffect(() => {
    resetZoom();
  }, [activeIndex]);

  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChangeIndex(null);
      else if (e.key === 'ArrowRight') {
        onChangeIndex((activeIndex + 1) % items.length);
      } else if (e.key === 'ArrowLeft') {
        onChangeIndex((activeIndex - 1 + items.length) % items.length);
      } else if (e.key === '+' || e.key === '=') {
        setScale((s) => Math.min(5, Number((s + 0.5).toFixed(2))));
      } else if (e.key === '-') {
        setScale((s) => {
          const next = Math.max(1, Number((s - 0.5).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        resetZoom();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, items.length, onChangeIndex]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    const nextScale = Math.min(5, Math.max(1, scale * factor));
    if (nextScale <= 1.02) {
      resetZoom();
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (rect) {
      const cx = e.clientX - (rect.left + rect.width / 2);
      const cy = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextScale / scale;
      setOffset((prev) => ({
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      }));
    }
    setScale(nextScale);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLImageElement>) => {
    setIsTouchDevice(false);
    if (scale <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    setOffset({
      x: dragStartRef.current.origX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.origY + (e.clientY - dragStartRef.current.y),
    });
  };

  const stopDragging = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const getTouchDist = (t1: React.Touch, t2: React.Touch) =>
    Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  const handleTouchStart = (e: React.TouchEvent<HTMLImageElement>) => {
    setIsTouchDevice(true);
    e.stopPropagation();
    if (e.touches.length === 2) {
      dragStartRef.current = null;
      setIsDragging(false);
      pinchStartRef.current = {
        dist: getTouchDist(e.touches[0], e.touches[1]),
        startScale: scale,
      };
    } else if (e.touches.length === 1) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        lastTapRef.current = 0;
        if (scale > 1) resetZoom();
        else setScale(2.5);
        return;
      }
      lastTapRef.current = now;

      if (scale > 1) {
        setIsDragging(true);
        dragStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          origX: offset.x,
          origY: offset.y,
        };
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLImageElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      const nextScale = Math.min(
        5,
        Math.max(1, pinchStartRef.current.startScale * (dist / Math.max(1, pinchStartRef.current.dist)))
      );
      if (nextScale <= 1.02) {
        resetZoom();
      } else {
        setScale(nextScale);
      }
    } else if (e.touches.length === 1 && dragStartRef.current && scale > 1) {
      setOffset({
        x: dragStartRef.current.origX + (e.touches[0].clientX - dragStartRef.current.x),
        y: dragStartRef.current.origY + (e.touches[0].clientY - dragStartRef.current.y),
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLImageElement>) => {
    if (e.touches.length < 2) {
      pinchStartRef.current = null;
    }
    if (e.touches.length === 0) {
      stopDragging();
    }
  };

  if (activeIndex === null || !items[activeIndex]) return null;
  const activeItem = items[activeIndex];

  return (
    <div
      ref={containerRef}
      onClick={() => {
        if (!isDragging) onChangeIndex(null);
      }}
      onWheel={handleWheel}
      onMouseMove={handleMouseMove}
      onMouseUp={stopDragging}
      onMouseLeave={stopDragging}
      style={{ touchAction: 'none' }}
      className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-hidden select-none"
    >
      {/* Top-right controls: Zoom + Like + Download + Close */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute top-3 right-3 sm:top-5 sm:right-5 z-20 flex flex-wrap items-center justify-end gap-2"
      >
        <div className="flex items-center gap-1 bg-white/10 rounded-full px-1.5 py-1">
          <button
            type="button"
            onClick={() => {
              const next = Math.max(1, Number((scale - 0.5).toFixed(2)));
              if (next <= 1) resetZoom();
              else setScale(next);
            }}
            className="w-7 h-7 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
            title={txt.zoomOutTitle}
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="text-[11px] font-mono text-white/85 px-1.5 min-w-[44px] text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(5, Number((s + 0.5).toFixed(2))))}
            className="w-7 h-7 rounded-full hover:bg-white/15 text-white flex items-center justify-center cursor-pointer"
            title={txt.zoomInTitle}
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          {scale > 1 && (
            <button
              type="button"
              onClick={resetZoom}
              className="w-7 h-7 rounded-full hover:bg-white/15 text-earth-gold flex items-center justify-center cursor-pointer"
              title={txt.zoomResetTitle}
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {onToggleLike && (
          <button
            type="button"
            onClick={() => onToggleLike(activeItem)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold shadow-lg transition-all cursor-pointer ${
              likedIds?.has(activeItem.id)
                ? 'bg-rose-600 hover:bg-rose-500 text-white'
                : 'bg-white/10 hover:bg-white/20 text-white'
            }`}
            title={txt.likeTitle}
          >
            <Heart className={`w-4 h-4 ${likedIds?.has(activeItem.id) ? 'fill-current' : ''}`} />
            {(activeItem.likes ?? 0) > 0 && <span>{activeItem.likes}</span>}
          </button>
        )}

        <button
          type="button"
          onClick={() => downloadAiBlooperImage(activeItem)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-earth-gold hover:bg-amber-400 text-black text-xs font-bold shadow-lg transition-colors cursor-pointer"
          title={txt.downloadTitle}
        >
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">{txt.downloadLabel}</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeIndex(null)}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label={txt.closeLabel}
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {items.length > 1 && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex - 1 + items.length) % items.length);
            }}
            className="absolute left-2 sm:left-6 z-20 w-11 h-11 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer transition-colors"
            aria-label={txt.prevLabel}
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((activeIndex + 1) % items.length);
            }}
            className="absolute right-2 sm:right-6 z-20 w-11 h-11 rounded-full bg-black/60 hover:bg-black/90 text-white flex items-center justify-center cursor-pointer transition-colors"
            aria-label={txt.nextLabel}
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      <img
        src={activeItem.url}
        alt=""
        draggable={false}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (scale > 1) resetZoom();
          else setScale(2.5);
        }}
        onMouseDown={handleMouseDown}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          touchAction: 'none',
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          transition: isDragging || pinchStartRef.current ? 'none' : 'transform 120ms ease-out',
        }}
        className={`max-w-[96vw] max-h-[86vh] w-auto h-auto object-contain shadow-2xl select-none ${
          scale > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
        }`}
        referrerPolicy="no-referrer"
      />

      <div className="absolute bottom-3 sm:bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-2 max-w-[94vw]">
        <span className="text-xs font-mono text-white/85 bg-black/80 border border-white/15 px-3.5 py-1.5 rounded-full shadow-lg">
          {activeIndex + 1} / {items.length}
        </span>
        <span className="inline-flex items-center gap-2 text-[11px] sm:text-xs font-medium text-earth-gold bg-black/85 border border-earth-gold/45 px-3.5 py-1.5 rounded-full shadow-lg text-center">
          {isTouchDevice ? (
            <>
              <Hand className="w-3.5 h-3.5 shrink-0" />
              {scale > 1 ? txt.hintTouchZoomed : txt.hintTouchIdle}
            </>
          ) : (
            <>
              <Mouse className="w-3.5 h-3.5 shrink-0" />
              {scale > 1 ? txt.hintDesktopZoomed : txt.hintDesktopIdle}
            </>
          )}
        </span>
      </div>
    </div>
  );
}
