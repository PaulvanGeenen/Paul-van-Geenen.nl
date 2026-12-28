import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, Eye, Loader2, X } from 'lucide-react';
import { AiBlooperItem, fetchAiBloopers } from '../lib/aiBloopers';

export function AiBloopersGallery() {
  const [items, setItems] = useState<AiBlooperItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [acceptedWarning, setAcceptedWarning] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const list = await fetchAiBloopers();
      if (!cancelled) {
        setItems(list);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (lightboxIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowRight') {
        setLightboxIdx((prev) => (prev === null ? null : (prev + 1) % items.length));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIdx((prev) => (prev === null ? null : (prev - 1 + items.length) % items.length));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIdx, items.length]);

  return (
    <div className="min-h-screen bg-[#0c0a09] text-earth-light pt-24 pb-20 px-4 sm:px-8">
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <Link
              to="/de-echo"
              className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-earth-gold hover:text-amber-300 transition-colors mb-3"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Terug naar Achter de Schermen
            </Link>
            <h1 className="text-3xl sm:text-4xl font-serif text-white font-bold">
              Wanneer het beeld ontspoort
            </h1>
            <p className="text-sm text-earth-light/70 mt-2 max-w-2xl leading-relaxed">
              Een verzameling van ruwe, onbedoelde resultaten die ontstonden tijdens het werken met AI-beeldgeneratoren — misvormde gedaantes en bizarre vergissingen die zo vreemd zijn dat ze bijna een eigen, duistere kunstvorm vormen.
            </p>
          </div>
          {!loading && items.length > 0 && (
            <div className="text-xs font-mono text-earth-light/50 bg-white/5 border border-white/10 px-3.5 py-2 rounded-full">
              {items.length} {items.length === 1 ? 'beeld' : 'beelden'}
            </div>
          )}
        </div>

        {/* Content */}
        {loading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-3 text-earth-light/60 text-sm">
            <Loader2 className="w-6 h-6 animate-spin text-earth-gold" />
            <span>Galerij laden…</span>
          </div>
        ) : items.length === 0 ? (
          <div className="py-24 text-center text-sm text-earth-light/50 bg-white/5 border border-white/10 rounded-2xl">
            Er zijn nog geen beelden toegevoegd aan dit overzicht.
          </div>
        ) : !acceptedWarning ? (
          <div className="max-w-xl mx-auto my-12 bg-[#161210] border border-red-500/40 rounded-3xl p-8 text-center shadow-2xl space-y-5">
            <div className="w-14 h-14 rounded-full bg-red-500/15 border border-red-500/40 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7 text-red-400" />
            </div>
            <h2 className="text-2xl font-serif text-white font-bold">
              Waarschuwing: confronterende beelden
            </h2>
            <p className="text-sm text-earth-light/75 leading-relaxed">
              Deze galerij bevat gruwelijke, vervormde en soms verontrustende AI-afbeeldingen — directe voorbeelden van hoe het ook helemaal mis kan gaan. Bekijk dit overzicht alleen als je daar tegen kunt.
            </p>
            <button
              type="button"
              onClick={() => setAcceptedWarning(true)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold shadow-lg shadow-red-950/50 transition-all cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              Ik begrijp het — toon alle {items.length} beelden
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightboxIdx(idx)}
                className="group relative aspect-square rounded-2xl overflow-hidden bg-black/60 border border-white/10 hover:border-earth-gold/70 transition-all shadow-lg cursor-pointer"
              >
                <img
                  src={item.url}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightboxIdx !== null && items[lightboxIdx] && (
        <div
          onClick={() => setLightboxIdx(null)}
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
            aria-label="Sluiten"
          >
            <X className="w-5 h-5" />
          </button>

          {items.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((lightboxIdx - 1 + items.length) % items.length);
                }}
                className="absolute left-3 sm:left-6 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                aria-label="Vorige"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxIdx((lightboxIdx + 1) % items.length);
                }}
                className="absolute right-3 sm:right-6 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                aria-label="Volgende"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            </>
          )}

          <img
            src={items[lightboxIdx].url}
            alt=""
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] object-contain rounded-xl shadow-2xl border border-white/10"
            referrerPolicy="no-referrer"
          />

          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 text-xs font-mono text-white/60 bg-black/60 px-3 py-1 rounded-full">
            {lightboxIdx + 1} / {items.length}
          </div>
        </div>
      )}
    </div>
  );
}
