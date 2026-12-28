import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { AiBlooperItem } from '../lib/aiBloopers';

interface AiBlooperLightboxProps {
  items: AiBlooperItem[];
  activeIndex: number | null;
  onChangeIndex: (index: number | null) => void;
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
}: AiBlooperLightboxProps) {
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onChangeIndex(null);
      else if (e.key === 'ArrowRight') {
        onChangeIndex((activeIndex + 1) % items.length);
      } else if (e.key === 'ArrowLeft') {
        onChangeIndex((activeIndex - 1 + items.length) % items.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeIndex, items.length, onChangeIndex]);

  if (activeIndex === null || !items[activeIndex]) return null;
  const activeItem = items[activeIndex];

  return (
    <div
      onClick={() => onChangeIndex(null)}
      className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex items-center justify-center p-2 sm:p-4"
    >
      {/* Top-right controls: Download + Close */}
      <div className="absolute top-3 right-3 sm:top-5 sm:right-5 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            downloadAiBlooperImage(activeItem);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-earth-gold hover:bg-amber-400 text-black text-xs font-bold shadow-lg transition-colors cursor-pointer"
          title="Afbeelding downloaden"
        >
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">Downloaden</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onChangeIndex(null);
          }}
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          aria-label="Sluiten"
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
            aria-label="Vorige"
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
            aria-label="Volgende"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </>
      )}

      <img
        src={activeItem.url}
        alt=""
        onClick={(e) => e.stopPropagation()}
        className="max-w-[96vw] max-h-[90vh] w-auto h-auto object-contain shadow-2xl select-none"
        referrerPolicy="no-referrer"
      />

      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 text-xs font-mono text-white/70 bg-black/70 px-3.5 py-1 rounded-full">
        {activeIndex + 1} / {items.length}
      </div>
    </div>
  );
}
