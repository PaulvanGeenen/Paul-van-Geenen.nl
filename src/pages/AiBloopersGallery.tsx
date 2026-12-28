import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, Download, Eye, Heart, Loader2 } from 'lucide-react';
import { AiBlooperItem, fetchAiBloopers, getLikedAiBlooperIds, markAiBloopersSeen, toggleAiBlooperLike } from '../lib/aiBloopers';
import { AiBlooperLightbox, downloadAiBlooperImage } from '../components/AiBlooperLightbox';

export function AiBloopersGallery() {
  const [items, setItems] = useState<AiBlooperItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [acceptedWarning, setAcceptedWarning] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [likedIds, setLikedIds] = useState<Set<number>>(() => getLikedAiBlooperIds());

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
            <div className="text-xs font-mono text-earth-light/50 bg-white/5 px-3.5 py-2 rounded-full">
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
          <div className="py-24 text-center text-sm text-earth-light/50 bg-white/5 rounded-2xl">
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
              onClick={() => {
                setAcceptedWarning(true);
                markAiBloopersSeen(items);
              }}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-bold shadow-lg shadow-red-950/50 transition-all cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              Ik begrijp het — toon alle {items.length} beelden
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
                  title="Vind ik leuk"
                  className={`absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md transition-all cursor-pointer ${
                    likedIds.has(item.id)
                      ? 'bg-rose-600 text-white'
                      : 'bg-black/75 hover:bg-black/90 text-white/90'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${likedIds.has(item.id) ? 'fill-current' : ''}`} />
                  <span>{item.likes ?? 0}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    downloadAiBlooperImage(item);
                  }}
                  title="Afbeelding downloaden"
                  className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/75 hover:bg-earth-gold text-white hover:text-black flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all shadow-md cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <AiBlooperLightbox
        items={items}
        activeIndex={lightboxIdx}
        onChangeIndex={setLightboxIdx}
        likedIds={likedIds}
        onToggleLike={handleToggleLike}
      />
    </div>
  );
}
