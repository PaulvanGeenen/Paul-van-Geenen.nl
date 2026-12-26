import React, { useRef, useState } from 'react';
import { Smartphone, Upload, Play, Square, Sparkles, SlidersHorizontal, AlignCenter } from 'lucide-react';
import { convertLandscapeVideoToPortrait, triggerBlobDownload } from '../lib/slideshowVideoExporter';

export function PortraitVideoConverter() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const fullPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const portraitPreviewRef = useRef<HTMLCanvasElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const focalXRef = useRef<number>(0.5);

  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<'smart' | 'center' | 'manual'>('smart');
  const [focalX, setFocalX] = useState<number>(0.5);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{
    phase: string;
    percent: number;
    currentSec: number;
    totalSec: number;
  } | null>(null);
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleFileSelected = (selected: File | null) => {
    if (!selected) return;
    setFile(selected);
    setProgress(null);
    setStatus(null);
  };

  const handleStart = async () => {
    if (!file || running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setStatus(null);
    setProgress({ phase: 'Video inlezen…', percent: 1, currentSec: 0, totalSec: 0 });

    try {
      const result = await convertLandscapeVideoToPortrait({
        file,
        mode,
        focalX: focalXRef.current,
        getFocalX: () => focalXRef.current,
        previewCanvas: portraitPreviewRef.current,
        fullFramePreviewCanvas: fullPreviewRef.current,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      triggerBlobDownload(result.blob, result.filename);
      setStatus({ type: 'ok', text: `Klaar! Gedownload als ${result.filename}` });
    } catch (err: any) {
      if (controller.signal.aborted) {
        setStatus({ type: 'err', text: 'Omzetten geannuleerd.' });
      } else {
        setStatus({ type: 'err', text: err?.message || 'Omzetten naar 9:16 mislukt.' });
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  return (
    <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 shadow-xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h3 className="text-xl font-serif text-white font-bold flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-earth-gold" />
            16:9 → 9:16 Portrait Video Converter
          </h3>
          <p className="text-xs text-earth-light/60 mt-1">
            Zet elke 16:9 liggende video om naar 9:16 Portrait (720×1280) met behoud van geluid — vult het hele telefoonscherm.
          </p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
        onChange={(e) => {
          handleFileSelected(e.target.files?.[0] || null);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Upload / Dropzone */}
      <div
        onClick={() => !running && inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!running) handleFileSelected(e.dataTransfer.files?.[0] || null);
        }}
        className={`border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${
          running
            ? 'border-white/10 bg-black/20 cursor-not-allowed opacity-70'
            : 'border-earth-gold/35 hover:border-earth-gold bg-black/30 hover:bg-earth-gold/5 cursor-pointer'
        }`}
      >
        <Upload className="w-7 h-7 text-earth-gold mx-auto mb-2" />
        {file ? (
          <div className="space-y-1">
            <div className="text-sm font-bold text-white">{file.name}</div>
            <div className="text-xs text-earth-light/60">
              {(file.size / (1024 * 1024)).toFixed(1)} MB • Klik om een andere video te kiezen
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <div className="text-sm font-semibold text-white">
              Sleep een 16:9 MP4/MOV video hierheen of klik om te kiezen
            </div>
            <div className="text-xs text-earth-light/50">
              Wordt lokaal in je browser omgezet naar 9:16 Portrait MP4 (+faststart)
            </div>
          </div>
        )}
      </div>

      {/* Mode Selection */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          disabled={running}
          onClick={() => setMode('smart')}
          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            mode === 'smart'
              ? 'bg-earth-gold/15 border-earth-gold text-white'
              : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold mb-1">
            <Sparkles className="w-4 h-4 text-earth-gold" />
            <span>Slim (Auto-Pan)</span>
          </div>
          <p className="text-[11px] text-white/60">Volgt automatisch het onderwerp en beweging in beeld.</p>
        </button>

        <button
          type="button"
          disabled={running}
          onClick={() => setMode('center')}
          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            mode === 'center'
              ? 'bg-earth-gold/15 border-earth-gold text-white'
              : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold mb-1">
            <AlignCenter className="w-4 h-4 text-earth-gold" />
            <span>Midden (Vast)</span>
          </div>
          <p className="text-[11px] text-white/60">Snijdt rustig en strak uit het midden van de 16:9 video.</p>
        </button>

        <button
          type="button"
          disabled={running}
          onClick={() => setMode('manual')}
          className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            mode === 'manual'
              ? 'bg-earth-gold/15 border-earth-gold text-white'
              : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-bold mb-1">
            <SlidersHorizontal className="w-4 h-4 text-earth-gold" />
            <span>Handmatig (Live Pan)</span>
          </div>
          <p className="text-[11px] text-white/60">Schuif het 9:16 kader zelf links/rechts, ook tijdens opnemen.</p>
        </button>
      </div>

      {mode === 'manual' && (
        <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-white/80">
            <span className="font-semibold">Horizontale positie (0% = links, 50% = midden, 100% = rechts)</span>
            <span className="font-mono text-earth-gold">{Math.round(focalX * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={focalX}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              setFocalX(v);
              focalXRef.current = v;
            }}
            className="w-full accent-[#d4af37] cursor-pointer"
          />
        </div>
      )}

      {/* Previews */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-4 items-center justify-items-center bg-black/40 border border-white/10 rounded-2xl p-4">
        <div className="w-full flex flex-col items-center gap-2">
          <span className="text-[11px] font-mono text-white/50 uppercase tracking-wider">16:9 Bron + 9:16 Uitsnede</span>
          <canvas
            ref={fullPreviewRef}
            width={480}
            height={270}
            className="w-full max-w-[480px] aspect-video rounded-xl bg-black border border-white/15"
          />
        </div>
        <div className="flex flex-col items-center gap-2">
          <span className="text-[11px] font-mono text-earth-gold uppercase tracking-wider">9:16 Resultaat</span>
          <canvas
            ref={portraitPreviewRef}
            width={180}
            height={320}
            className="w-[180px] h-[320px] rounded-xl bg-black border border-earth-gold/40 shadow-lg"
          />
        </div>
      </div>

      {/* Progress & Status */}
      {progress && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white/85 font-medium">{progress.phase}</span>
            <span className="font-mono text-earth-gold">
              {progress.percent}%{progress.totalSec > 0 ? ` (${Math.round(progress.currentSec)}s / ${Math.round(progress.totalSec)}s)` : ''}
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-earth-gold transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {status && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium ${
            status.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
              : 'bg-red-500/15 border-red-400/40 text-red-200'
          }`}
        >
          {status.text}
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-3">
        {running ? (
          <button
            type="button"
            onClick={handleCancel}
            className="px-5 py-2.5 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-200 font-bold text-xs flex items-center gap-2 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Annuleren</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={!file}
            onClick={handleStart}
            className="px-6 py-2.5 rounded-xl bg-earth-gold hover:bg-amber-400 disabled:opacity-40 disabled:cursor-not-allowed text-black font-bold text-xs flex items-center gap-2 shadow-lg cursor-pointer transition-all"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Omzetten naar 9:16 Portrait</span>
          </button>
        )}
      </div>
    </div>
  );
}
