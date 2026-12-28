import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Images,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AiBlooperItem,
  deleteAiBloopers,
  fetchAiBloopers,
  uploadAiBlooperFiles,
} from '../lib/aiBloopers';

export function AiBloopersManager() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<AiBlooperItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    const list = await fetchAiBloopers();
    setItems(list);
    setSelectedIds(new Set());
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || uploading) return;
    const imageFiles = Array.from(fileList).filter((f) =>
      f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|avif)$/i.test(f.name)
    );
    if (imageFiles.length === 0) {
      setStatusMsg('Geen geldige afbeeldingen geselecteerd.');
      return;
    }

    setUploading(true);
    setStatusMsg(null);
    setUploadProgress({ done: 0, total: imageFiles.length });

    const { uploaded, errors } = await uploadAiBlooperFiles(imageFiles, (done, total) => {
      setUploadProgress({ done, total });
    });

    if (uploaded.length > 0) {
      setItems((prev) => [...uploaded.reverse(), ...prev]);
    }
    if (errors.length > 0) {
      setStatusMsg(`${uploaded.length} geüpload, ${errors.length} mislukt: ${errors[0]}`);
    } else {
      setStatusMsg(`${uploaded.length} afbeelding(en) succesvol toegevoegd aan de galerij.`);
    }

    setUploading(false);
    setUploadProgress(null);
  };

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Weet je zeker dat je ${selectedIds.size} afbeelding(en) wilt verwijderen?`)) {
      return;
    }
    const ids = Array.from(selectedIds);
    const ok = await deleteAiBloopers(ids);
    if (ok) {
      setItems((prev) => prev.filter((it) => !selectedIds.has(it.id)));
      setSelectedIds(new Set());
      setStatusMsg(`${ids.length} afbeelding(en) verwijderd.`);
    }
  };

  const handleDeleteOne = async (id: number) => {
    const ok = await deleteAiBloopers([id]);
    if (ok) {
      setItems((prev) => prev.filter((it) => it.id !== id));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  return (
    <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 shadow-xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h3 className="text-xl font-serif text-white font-bold flex items-center gap-2.5">
            <AlertTriangle className="w-5 h-5 text-red-400" />
            AI Gruwelgalerij (Achter de Schermen)
          </h3>
          <p className="text-xs text-earth-light/60 mt-1">
            Upload hier in één keer grote aantallen ontspoorde AI-afbeeldingen. Ze verschijnen achter een waarschuwing op <em>Achter de Schermen</em> en in het volledige overzicht.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="/de-echo/ai-gruwelen"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-earth-gold border border-earth-gold/30 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Bekijk galerij
          </a>
          <button
            type="button"
            onClick={load}
            disabled={loading || uploading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs bg-white/5 hover:bg-white/10 text-white/80 border border-white/10 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Vernieuwen
          </button>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/*"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Bulk Dropzone */}
      <div
        onClick={() => !uploading && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!uploading) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          if (!uploading) handleFiles(e.dataTransfer.files);
        }}
        className={`border-2 border-dashed rounded-xl p-8 text-center transition-colors ${
          uploading
            ? 'border-white/10 bg-black/20 cursor-not-allowed opacity-70'
            : isDragging
              ? 'border-red-400 bg-red-500/10 cursor-pointer'
              : 'border-earth-gold/30 hover:border-earth-gold bg-black/30 hover:bg-earth-gold/5 cursor-pointer'
        }`}
      >
        <Upload className="w-9 h-9 text-earth-gold mx-auto mb-2" />
        <p className="text-sm font-medium text-white">
          Sleep tientallen afbeeldingen tegelijk hierheen of klik om te selecteren
        </p>
        <p className="text-xs text-earth-light/60 mt-1">
          Bulk-upload in batches (JPG, PNG, WebP, GIF) — grote bestanden worden automatisch geoptimaliseerd.
        </p>
      </div>

      {uploading && uploadProgress && (
        <div className="space-y-1.5 bg-black/30 border border-white/10 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-white">
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-earth-gold" />
              Bezig met uploaden…
            </span>
            <span className="font-mono text-earth-gold">
              {uploadProgress.done} / {uploadProgress.total}
            </span>
          </div>
          <div className="w-full h-2 bg-black/60 rounded-full overflow-hidden">
            <div
              className="h-full bg-earth-gold transition-all duration-200"
              style={{
                width: `${Math.round((uploadProgress.done / Math.max(1, uploadProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="text-xs text-earth-gold bg-earth-gold/10 border border-earth-gold/30 rounded-xl px-4 py-2.5">
          {statusMsg}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-earth-light/70 flex items-center gap-2">
          <Images className="w-4 h-4 text-earth-gold" />
          <span>
            <strong className="text-white">{items.length}</strong> afbeelding(en) in de galerij
          </span>
        </div>

        {items.length > 0 && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (selectedIds.size === items.length) {
                  setSelectedIds(new Set());
                } else {
                  setSelectedIds(new Set(items.map((i) => i.id)));
                }
              }}
              className="px-3 py-1.5 rounded-lg text-xs bg-white/5 hover:bg-white/10 text-white/80 border border-white/10 cursor-pointer"
            >
              {selectedIds.size === items.length ? 'Deselecteer alles' : 'Selecteer alles'}
            </button>

            {selectedIds.size > 0 && (
              <button
                type="button"
                onClick={handleDeleteSelected}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-400/40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Verwijder geselecteerde ({selectedIds.size})
              </button>
            )}
          </div>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="py-12 text-center text-xs text-earth-light/50 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-earth-gold" />
          Galerij laden…
        </div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center text-xs text-earth-light/40 border border-white/5 rounded-xl bg-black/20">
          Nog geen afbeeldingen geüpload. Sleep hierboven je eerste set plaatjes naartoe.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
          {items.map((item) => {
            const selected = selectedIds.has(item.id);
            return (
              <div
                key={item.id}
                onClick={() => toggleSelect(item.id)}
                className={`group relative aspect-square rounded-xl overflow-hidden bg-black/60 border cursor-pointer transition-all ${
                  selected
                    ? 'border-earth-gold ring-2 ring-earth-gold'
                    : 'border-white/10 hover:border-white/30'
                }`}
              >
                <img
                  src={item.url}
                  alt=""
                  loading="lazy"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <div
                  className={`absolute top-1.5 left-1.5 w-5 h-5 rounded-md flex items-center justify-center border transition-all ${
                    selected
                      ? 'bg-earth-gold border-earth-gold text-black'
                      : 'bg-black/60 border-white/30 text-transparent group-hover:text-white/50'
                  }`}
                >
                  <Check className="w-3 h-3" />
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteOne(item.id);
                  }}
                  title="Verwijderen"
                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-md bg-black/75 hover:bg-red-600 text-white/80 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
