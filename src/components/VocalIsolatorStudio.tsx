import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Mic,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  isolateVocalFromFile,
  VOCAL_PRESETS,
  type VocalIsolationResult,
  type VocalPresetId,
} from '../lib/vocalIsolator';
import { triggerBlobDownload } from '../lib/slideshowVideoExporter';

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatBytesMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${mb.toFixed(1).replace('.', ',')} MB`;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

export function VocalIsolatorStudio() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [preset, setPreset] = useState<VocalPresetId>('lead_vocal');
  const [showAdvanced, setShowAdvanced] = useState(false);

  const defaultPreset = VOCAL_PRESETS[0];
  const [sideRejection, setSideRejection] = useState(defaultPreset.sideRejection);
  const [maskSharpness, setMaskSharpness] = useState(defaultPreset.maskSharpness);
  const [lowCutHz, setLowCutHz] = useState(defaultPreset.lowCutHz);
  const [highCutHz, setHighCutHz] = useState(defaultPreset.highCutHz);
  const [noiseGate, setNoiseGate] = useState(defaultPreset.noiseGate);
  const [presenceBoostDb, setPresenceBoostDb] = useState(defaultPreset.presenceBoostDb);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ phase: string; percent: number } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<VocalIsolationResult | null>(null);
  const [mp3Url, setMp3Url] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (mp3Url) URL.revokeObjectURL(mp3Url);
    };
  }, [sourceUrl, mp3Url]);

  const applyPreset = (id: VocalPresetId) => {
    setPreset(id);
    const cfg = VOCAL_PRESETS.find((p) => p.id === id);
    if (cfg) {
      setSideRejection(cfg.sideRejection);
      setMaskSharpness(cfg.maskSharpness);
      setLowCutHz(cfg.lowCutHz);
      setHighCutHz(cfg.highCutHz);
      setNoiseGate(cfg.noiseGate);
      setPresenceBoostDb(cfg.presenceBoostDb);
    }
  };

  const handleFileSelected = (selected: File | null) => {
    if (!selected) return;
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (mp3Url) URL.revokeObjectURL(mp3Url);
    setFile(selected);
    setSourceUrl(URL.createObjectURL(selected));
    setResult(null);
    setMp3Url(null);
    setProgress(null);
    setErrorMsg(null);
  };

  const handleReset = () => {
    abortRef.current?.abort();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    if (mp3Url) URL.revokeObjectURL(mp3Url);
    setFile(null);
    setSourceUrl(null);
    setResult(null);
    setMp3Url(null);
    setProgress(null);
    setErrorMsg(null);
  };

  const handleStart = async () => {
    if (!file || running) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setErrorMsg(null);
    if (mp3Url) {
      URL.revokeObjectURL(mp3Url);
      setMp3Url(null);
    }
    setResult(null);
    setProgress({ phase: 'Audiobestand voorbereiden…', percent: 1 });

    try {
      const isolated = await isolateVocalFromFile(file, {
        preset,
        sideRejection,
        maskSharpness,
        lowCutHz,
        highCutHz,
        noiseGate,
        presenceBoostDb,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      setResult(isolated);
      setMp3Url(URL.createObjectURL(isolated.mp3Blob));
    } catch (err: any) {
      if (controller.signal.aborted) {
        setErrorMsg('Stem-isolatie geannuleerd.');
      } else {
        setErrorMsg(err?.message || 'Kon de stem niet uit dit audiobestand isoleren.');
      }
    } finally {
      abortRef.current = null;
      setRunning(false);
    }
  };

  return (
    <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 shadow-xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h3 className="text-xl font-serif text-white font-bold flex items-center gap-2.5">
            <Mic className="w-5 h-5 text-earth-gold" />
            Stem Isoleren (Vocal Extractor)
          </h3>
          <p className="text-xs text-earth-light/60 mt-1">
            Filter begeleidende instrumenten weg en isoleer de zang- of spraakstem direct in je browser (MP3 &amp; WAV).
          </p>
        </div>
        {file && !running && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 text-xs text-earth-light/60 hover:text-white border border-white/10 hover:border-white/30 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Nieuw bestand
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="audio/*,video/mp4,.mp3,.wav,.m4a,.ogg,.flac,.aac,.mp4"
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
          if (running) return;
          const dropped = e.dataTransfer.files?.[0] || null;
          if (dropped) handleFileSelected(dropped);
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
          running
            ? 'border-white/10 bg-black/20 cursor-not-allowed opacity-60'
            : 'border-earth-gold/30 hover:border-earth-gold bg-black/30 hover:bg-earth-gold/5 cursor-pointer'
        }`}
      >
        <Upload className="w-8 h-8 text-earth-gold mx-auto mb-2" />
        {file ? (
          <div>
            <p className="text-sm font-medium text-white">{file.name}</p>
            <p className="text-xs text-earth-light/60 mt-1">
              {formatBytesMb(file.size)} — Klik of sleep een ander audiobestand om te wisselen
            </p>
          </div>
        ) : (
          <div>
            <p className="text-sm font-medium text-white">
              Klik om een audiobestand te kiezen of sleep het hierheen
            </p>
            <p className="text-xs text-earth-light/60 mt-1">
              Ondersteunt MP3, WAV, M4A, FLAC, OGG of MP4-audio
            </p>
          </div>
        )}
      </div>

      {/* Presets */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs uppercase tracking-wider text-earth-light/60 font-medium">
            Isolatiemodus
          </label>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-earth-gold hover:underline cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showAdvanced ? 'Verberg fijnafstelling' : 'Fijnafstelling tonen'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {VOCAL_PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                disabled={running}
                onClick={() => applyPreset(p.id)}
                className={`text-left p-3.5 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'bg-earth-gold/15 border-earth-gold text-white shadow-lg shadow-earth-gold/10'
                    : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{p.label}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-earth-gold">
                    {p.badge}
                  </span>
                </div>
                <p className="text-xs text-earth-light/60 mt-1.5 leading-relaxed">
                  {p.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Advanced Sliders */}
      {showAdvanced && (
        <div className="bg-black/30 border border-white/10 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-earth-light/70">Zij-onderdrukking (stereo)</span>
              <span className="text-earth-gold font-mono">{sideRejection.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0"
              max="3.5"
              step="0.1"
              disabled={running}
              value={sideRejection}
              onChange={(e) => setSideRejection(Number(e.target.value))}
              className="w-full accent-earth-gold"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-earth-light/70">Scheidingsscherpte</span>
              <span className="text-earth-gold font-mono">{maskSharpness.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min="0.5"
              max="3.0"
              step="0.1"
              disabled={running}
              value={maskSharpness}
              onChange={(e) => setMaskSharpness(Number(e.target.value))}
              className="w-full accent-earth-gold"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-earth-light/70">Ruispoort (tussen zinnen)</span>
              <span className="text-earth-gold font-mono">{Math.round(noiseGate * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="0.12"
              step="0.005"
              disabled={running}
              value={noiseGate}
              onChange={(e) => setNoiseGate(Number(e.target.value))}
              className="w-full accent-earth-gold"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-earth-light/70">Laag-af (bas/cello weg)</span>
              <span className="text-earth-gold font-mono">{lowCutHz} Hz</span>
            </div>
            <input
              type="range"
              min="50"
              max="220"
              step="5"
              disabled={running}
              value={lowCutHz}
              onChange={(e) => setLowCutHz(Number(e.target.value))}
              className="w-full accent-earth-gold"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-earth-light/70">Hoog-af (bekkens/ruis weg)</span>
              <span className="text-earth-gold font-mono">{highCutHz} Hz</span>
            </div>
            <input
              type="range"
              min="4000"
              max="14000"
              step="250"
              disabled={running}
              value={highCutHz}
              onChange={(e) => setHighCutHz(Number(e.target.value))}
              className="w-full accent-earth-gold"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-earth-light/70">Stem-helderheid (2,6 kHz)</span>
              <span className="text-earth-gold font-mono">+{presenceBoostDb.toFixed(1)} dB</span>
            </div>
            <input
              type="range"
              min="0"
              max="5"
              step="0.5"
              disabled={running}
              value={presenceBoostDb}
              onChange={(e) => setPresenceBoostDb(Number(e.target.value))}
              className="w-full accent-earth-gold"
            />
          </div>
        </div>
      )}

      {/* Action Button & Progress */}
      <div className="flex flex-wrap items-center gap-3">
        {!running ? (
          <button
            type="button"
            disabled={!file}
            onClick={handleStart}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${
              file
                ? 'bg-earth-gold text-black hover:bg-earth-gold/90 cursor-pointer shadow-lg shadow-earth-gold/20'
                : 'bg-white/10 text-white/40 cursor-not-allowed'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Isoleer stem
          </button>
        ) : (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-red-500/20 text-red-300 border border-red-400/40 hover:bg-red-500/30 cursor-pointer"
          >
            <Square className="w-4 h-4" />
            Annuleren
          </button>
        )}

        {running && progress && (
          <div className="flex-1 min-w-[220px] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-earth-light/80">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-earth-gold" />
                {progress.phase}
              </span>
              <span className="font-mono text-earth-gold">{progress.percent}%</span>
            </div>
            <div className="w-full h-2 bg-black/50 rounded-full overflow-hidden border border-white/10">
              <div
                className="h-full bg-earth-gold transition-all duration-200"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 text-xs text-red-300 bg-red-500/10 border border-red-400/30 rounded-xl px-4 py-3">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* A/B Audio Players & Downloads */}
      {(sourceUrl || mp3Url) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/10">
          {sourceUrl && (
            <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-medium text-earth-light/70">
                <Volume2 className="w-4 h-4 text-earth-light/50" />
                <span>Originele audio</span>
              </div>
              <audio src={sourceUrl} controls className="w-full h-10" />
            </div>
          )}

          {result && mp3Url && (
            <div className="bg-emerald-500/5 border border-emerald-400/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Geïsoleerde stem ({formatDuration(result.durationSec)})</span>
                </div>
                <span className="text-[11px] text-earth-light/50">
                  {result.elapsedSec.toFixed(1)}s • {result.wasStereo ? 'Stereo → Stem' : 'Mono → Bandpass'}
                </span>
              </div>
              <audio src={mp3Url} controls className="w-full h-10" />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(result.mp3Blob, result.mp3Filename)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-earth-gold text-black hover:bg-earth-gold/90 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download MP3 ({formatBytesMb(result.mp3Blob.size)})
                </button>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(result.wavBlob, result.wavFilename)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-white/10 text-white hover:bg-white/20 border border-white/15 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download WAV ({formatBytesMb(result.wavBlob.size)})
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-earth-light/45 leading-relaxed">
        Tip: Deze tool draait volledig lokaal in je browser (geen server-upload). Hij werkt het best bij stereo-opnames waarin de leadzang in het midden staat en instrumenten links/rechts zijn gemixt.
      </p>
    </div>
  );
}
