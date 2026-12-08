import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  HardDrive,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  XCircle,
  Zap,
} from 'lucide-react';
import { triggerBlobDownload } from '../lib/slideshowVideoExporter';

type CompressionPresetId = 'compact_hd' | 'master_hd' | 'whatsapp_720p';

interface CompressionPreset {
  id: CompressionPresetId;
  label: string;
  badge: string;
  description: string;
  maxLongEdge: number;
  crf: number;
  maxrate: string;
  bufsize: string;
  ffmpegPreset: 'veryfast' | 'fast';
  audioBitrate: string;
  estimatedSaving: string;
}

const PRESETS: CompressionPreset[] = [
  {
    id: 'compact_hd',
    label: 'Compact Full HD',
    badge: 'Aanbevolen (~70% kleiner)',
    description:
      'Hoge Full HD beeldkwaliteit (tot 1080p) met slimme bitrate-begrenzing en +faststart. Ideaal voor trailers, website en socials.',
    maxLongEdge: 1920,
    crf: 26,
    maxrate: '1800k',
    bufsize: '3600k',
    ffmpegPreset: 'veryfast',
    audioBitrate: '128k',
    estimatedSaving: '60% – 78% kleiner',
  },
  {
    id: 'master_hd',
    label: 'Master Full HD',
    badge: 'Maximale scherpte',
    description:
      'Extra hoge scherpte en detailbehoud (CRF 23, tot 1080p, 160 kbps audio) met +faststart. Perfect voor archief en groot scherm.',
    maxLongEdge: 1920,
    crf: 23,
    maxrate: '3200k',
    bufsize: '6400k',
    ffmpegPreset: 'fast',
    audioBitrate: '160k',
    estimatedSaving: '35% – 55% kleiner',
  },
  {
    id: 'whatsapp_720p',
    label: 'WhatsApp & Mobiel (720p)',
    badge: 'Extra klein bestand',
    description:
      'Schaalt netjes naar 720p HD met behoud van verhouding (9:16 of 16:9). Razendsnel te versturen via WhatsApp of mobiel netwerk.',
    maxLongEdge: 1280,
    crf: 27,
    maxrate: '1100k',
    bufsize: '2200k',
    ffmpegPreset: 'veryfast',
    audioBitrate: '128k',
    estimatedSaving: '75% – 88% kleiner',
  },
];

interface SourceVideoMeta {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  durationSec: number;
}

interface CompressedOutput {
  blob: Blob;
  url: string;
  filename: string;
  width: number;
  height: number;
  elapsedSec: number;
}

function formatBytesMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${mb.toFixed(1).replace('.', ',')} MB`;
  return `${mb.toFixed(2).replace('.', ',')} MB`;
}

function formatDuration(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  maxLongEdge: number
): { width: number; height: number } {
  if (srcW <= 0 || srcH <= 0) {
    return { width: 1280, height: 720 };
  }
  const longEdge = Math.max(srcW, srcH);
  const scale = longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;
  const evenW = Math.max(2, Math.floor((srcW * scale) / 2) * 2);
  const evenH = Math.max(2, Math.floor((srcH * scale) / 2) * 2);
  return { width: evenW, height: evenH };
}

function buildOutputFilename(originalName: string, presetId: CompressionPresetId): string {
  const base = originalName.replace(/\.[^.]+$/, '').trim() || 'video';
  const suffix =
    presetId === 'compact_hd'
      ? 'Compact HD'
      : presetId === 'master_hd'
        ? 'Master HD'
        : '720p Web';
  return `${base} (${suffix}).mp4`;
}

export function VideoCompressorStudio() {
  const [source, setSource] = useState<SourceVideoMeta | null>(null);
  const [presetId, setPresetId] = useState<CompressionPresetId>('compact_hd');
  const [keepAudio, setKeepAudio] = useState(true);
  const [autoDownload, setAutoDownload] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [encodedSec, setEncodedSec] = useState(0);
  const [etaSec, setEtaSec] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [result, setResult] = useState<CompressedOutput | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ffmpegRef = useRef<import('@ffmpeg/ffmpeg').FFmpeg | null>(null);
  const cancelledRef = useRef(false);

  // Cleanup object URLs and worker on unmount
  useEffect(() => {
    return () => {
      if (ffmpegRef.current) {
        try {
          ffmpegRef.current.terminate();
        } catch {}
        ffmpegRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (source?.previewUrl) URL.revokeObjectURL(source.previewUrl);
    };
  }, [source?.previewUrl]);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result?.url]);

  const activePreset = PRESETS.find((p) => p.id === presetId) || PRESETS[0];
  const targetDims = source
    ? computeTargetDimensions(source.width, source.height, activePreset.maxLongEdge)
    : null;

  const loadSelectedFile = (file: File) => {
    if (!file) return;
    setErrorMsg(null);
    setResult(null);
    setProgressPct(0);
    setEncodedSec(0);
    setEtaSec(null);

    const previewUrl = URL.createObjectURL(file);
    const probeVideo = document.createElement('video');
    probeVideo.preload = 'metadata';
    probeVideo.muted = true;
    probeVideo.playsInline = true;

    probeVideo.onloadedmetadata = () => {
      const width = probeVideo.videoWidth || 1920;
      const height = probeVideo.videoHeight || 1080;
      const durationSec = isFinite(probeVideo.duration) ? probeVideo.duration : 0;
      setSource({
        file,
        previewUrl,
        width,
        height,
        durationSec,
      });
    };

    probeVideo.onerror = () => {
      setSource({
        file,
        previewUrl,
        width: 1920,
        height: 1080,
        durationSec: 0,
      });
    };

    probeVideo.src = previewUrl;
  };

  const handleReset = () => {
    if (isRunning) return;
    setSource(null);
    setResult(null);
    setErrorMsg(null);
    setProgressPct(0);
    setEncodedSec(0);
    setEtaSec(null);
    setStatusText('');
  };

  const ensureFfmpeg = async (): Promise<import('@ffmpeg/ffmpeg').FFmpeg> => {
    if (ffmpegRef.current) return ffmpegRef.current;
    setStatusText('Video-engine eenmalig inladen…');
    const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
      import('@ffmpeg/ffmpeg'),
      import('@ffmpeg/util'),
    ]);
    const ffmpeg = new FFmpeg();
    const baseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.6/dist/esm';
    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
      toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
    ]);
    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegRef.current = ffmpeg;
    return ffmpeg;
  };

  const handleCancel = () => {
    cancelledRef.current = true;
    if (ffmpegRef.current) {
      try {
        ffmpegRef.current.terminate();
      } catch {}
      ffmpegRef.current = null;
    }
    setIsRunning(false);
    setStatusText('Geannuleerd.');
    setEtaSec(null);
  };

  const handleCompress = async () => {
    if (!source || isRunning) return;

    cancelledRef.current = false;
    setIsRunning(true);
    setErrorMsg(null);
    setResult(null);
    setProgressPct(1);
    setEncodedSec(0);
    setEtaSec(null);

    const startedAt = performance.now();

    try {
      const ffmpeg = await ensureFfmpeg();
      if (cancelledRef.current) return;

      const totalSec = source.durationSec;
      const onProgress = ({ progress, time }: { progress: number; time: number }) => {
        if (cancelledRef.current) return;
        const curSec = typeof time === 'number' && time > 0 ? time / 1_000_000 : 0;
        let pct = 0;
        if (totalSec > 0 && curSec > 0) {
          pct = Math.min(99, Math.max(1, Math.round((curSec / totalSec) * 100)));
        } else if (typeof progress === 'number' && isFinite(progress)) {
          pct = Math.min(99, Math.max(1, Math.round(progress * 100)));
        }
        setEncodedSec(curSec);
        setProgressPct(pct);

        const elapsed = (performance.now() - startedAt) / 1000;
        if (pct >= 4 && elapsed > 2) {
          const remaining = Math.max(1, Math.round((elapsed * (100 - pct)) / pct));
          setEtaSec(remaining);
        }
      };

      ffmpeg.on('progress', onProgress);

      setStatusText('Bronbestand voorbereiden…');
      const extMatch = source.file.name.match(/\.([a-zA-Z0-9]+)$/);
      const inputExt = extMatch ? extMatch[1].toLowerCase() : 'mp4';
      const inputName = `in_src.${inputExt}`;
      const outputName = 'out_compressed.mp4';

      const inputBytes = new Uint8Array(await source.file.arrayBuffer());
      if (cancelledRef.current) return;
      await ffmpeg.writeFile(inputName, inputBytes);

      const dims = computeTargetDimensions(
        source.width,
        source.height,
        activePreset.maxLongEdge
      );

      setStatusText(`Comprimeren in ${dims.width}×${dims.height} (${activePreset.label})…`);

      const args: string[] = ['-y', '-i', inputName];

      // Ensure exact even dimensions (and downscale only if larger than preset maxLongEdge)
      args.push('-vf', `scale=${dims.width}:${dims.height}:flags=bicubic`);

      args.push(
        '-c:v',
        'libx264',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-preset',
        activePreset.ffmpegPreset,
        '-crf',
        String(activePreset.crf),
        '-maxrate',
        activePreset.maxrate,
        '-bufsize',
        activePreset.bufsize,
        '-pix_fmt',
        'yuv420p',
        '-threads',
        '1'
      );

      if (keepAudio) {
        args.push('-c:a', 'aac', '-b:a', activePreset.audioBitrate);
      } else {
        args.push('-an');
      }

      args.push('-movflags', '+faststart', outputName);

      const exitCode = await ffmpeg.exec(args);
      ffmpeg.off('progress', onProgress);

      if (cancelledRef.current) return;

      if (exitCode !== 0) {
        try {
          await ffmpeg.deleteFile(inputName);
          await ffmpeg.deleteFile(outputName);
        } catch {}
        throw new Error(`Encoder gaf foutcode ${exitCode}. Probeer een kleiner bronbestand of een andere preset.`);
      }

      setStatusText('MP4 afronden…');
      const outData = await ffmpeg.readFile(outputName);

      try {
        await ffmpeg.deleteFile(inputName);
        await ffmpeg.deleteFile(outputName);
      } catch {}

      if (!(outData instanceof Uint8Array) || outData.byteLength === 0) {
        throw new Error('Gecomprimeerd bestand is leeg.');
      }

      const safeCopy = new Uint8Array(outData.byteLength);
      safeCopy.set(outData);
      const blob = new Blob([safeCopy.buffer], { type: 'video/mp4' });
      const url = URL.createObjectURL(blob);
      const filename = buildOutputFilename(source.file.name, activePreset.id);
      const elapsedSec = Math.max(1, Math.round((performance.now() - startedAt) / 1000));

      setProgressPct(100);
      setEtaSec(0);
      setStatusText('Klaar!');
      setResult({
        blob,
        url,
        filename,
        width: dims.width,
        height: dims.height,
        elapsedSec,
      });

      if (autoDownload) {
        triggerBlobDownload(blob, filename);
      }
    } catch (err: any) {
      if (!cancelledRef.current) {
        console.error('[VideoCompressorStudio] Error:', err);
        setErrorMsg(err?.message || 'Er ging iets mis tijdens het comprimeren.');
      }
    } finally {
      if (!cancelledRef.current) {
        setIsRunning(false);
      }
    }
  };

  const savingPct =
    source && result
      ? Math.round((1 - result.blob.size / Math.max(1, source.file.size)) * 100)
      : null;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="rounded-3xl border border-earth-gold/25 bg-gradient-to-br from-[#191510]/95 via-[#12100d]/95 to-black/95 p-6 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-earth-gold/15 border border-earth-gold/30 text-earth-gold text-[11px] font-semibold uppercase tracking-wider">
              <Zap className="w-3.5 h-3.5" />
              <span>High-Quality Video Compressor</span>
            </div>
            <h2 className="font-serif text-2xl md:text-3xl text-white">
              Video Comprimeren met Topkwaliteit
            </h2>
            <p className="text-sm text-white/65 max-w-2xl">
              Maak grote <code className="text-earth-gold">.mp4</code> of{' '}
              <code className="text-earth-gold">.mov</code> video&apos;s (bijv. uit Clipchamp, Grok of
              iPhone) tot 70–85% kleiner in MB&apos;s met behoud van haarscherpe Full HD kwaliteit en{' '}
              <code className="text-earth-gold">+faststart</code> voor direct afspelen op web en mobiel.
              Alles draait lokaal op je eigen laptop — niets hoeft eerst geüpload te worden.
            </p>
          </div>

          {source && !isRunning && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-medium text-white/80 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Andere video kiezen</span>
            </button>
          )}
        </div>
      </div>

      {/* Dropzone if no source selected yet */}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/mp4,video/quicktime,video/webm,video/x-m4v,.mp4,.mov,.webm,.m4v"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadSelectedFile(f);
          e.target.value = '';
        }}
        className="hidden"
      />

      {!source ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) loadSelectedFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-3xl border-2 border-dashed p-12 text-center transition-all cursor-pointer select-none ${
            isDragging
              ? 'border-earth-gold bg-earth-gold/15 scale-[1.01]'
              : 'border-white/20 bg-white/[0.02] hover:border-earth-gold/60 hover:bg-earth-gold/[0.05]'
          }`}
        >
          <div className="mx-auto w-16 h-16 rounded-2xl bg-earth-gold/15 border border-earth-gold/35 flex items-center justify-center text-earth-gold mb-4">
            <Upload className="w-7 h-7" />
          </div>
          <h3 className="font-serif text-xl text-white mb-1">
            Sleep je video hierheen of klik om te kiezen
          </h3>
          <p className="text-xs text-white/55">
            Ondersteunt MP4, MOV en WebM • Portrait (9:16), Landscape (16:9) &amp; Vierkant
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left column: Source info + Preset settings + Action */}
          <div className="lg:col-span-7 space-y-5">
            {/* Source File Card */}
            <div className="rounded-2xl border border-white/10 bg-[#14110e]/90 p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-earth-gold/15 border border-earth-gold/30 flex items-center justify-center text-earth-gold shrink-0">
                    <Film className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate" title={source.file.name}>
                      {source.file.name}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-white/60">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-amber-300 font-mono font-semibold">
                        <HardDrive className="w-3 h-3" />
                        {formatBytesMb(source.file.size)}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/5 font-mono">
                        {source.width}×{source.height}
                      </span>
                      {source.durationSec > 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white/5 font-mono">
                          Duur: {formatDuration(source.durationSec)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {!isRunning && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="p-2 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/50 hover:text-rose-300 transition-colors cursor-pointer"
                    title="Verwijder selectie"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Quality Presets */}
            <div className="rounded-2xl border border-white/10 bg-[#14110e]/90 p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-earth-gold">
                  1. Kies Kwaliteit &amp; Grootte
                </h3>
                {targetDims && (
                  <span className="text-[11px] font-mono text-white/55">
                    Uitvoer: {targetDims.width}×{targetDims.height} MP4
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {PRESETS.map((preset) => {
                  const active = preset.id === presetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isRunning}
                      onClick={() => setPresetId(preset.id)}
                      className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                        active
                          ? 'border-earth-gold bg-earth-gold/15 shadow-lg shadow-earth-gold/10'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/25 hover:bg-white/[0.04]'
                      } ${isRunning ? 'opacity-60 cursor-not-allowed' : ''}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="font-semibold text-sm text-white flex items-center gap-2">
                          <span
                            className={`w-2.5 h-2.5 rounded-full ${
                              active ? 'bg-earth-gold' : 'bg-white/25'
                            }`}
                          />
                          {preset.label}
                        </span>
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                            active
                              ? 'bg-earth-gold text-black'
                              : 'bg-white/10 text-white/70'
                          }`}
                        >
                          {preset.badge}
                        </span>
                      </div>
                      <p className="text-xs text-white/65 leading-relaxed pl-4">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Toggles: Audio & Auto-download */}
              <div className="pt-2 flex flex-wrap items-center gap-3 border-t border-white/10">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => setKeepAudio((v) => !v)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                    keepAudio
                      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                  } ${isRunning ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  {keepAudio ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      <span>Geluid behouden</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      <span>Geluid weglaten (extra klein voor B-roll / Home)</span>
                    </>
                  )}
                </button>

                <label className="inline-flex items-center gap-2 text-xs text-white/70 cursor-pointer select-none ml-auto">
                  <input
                    type="checkbox"
                    checked={autoDownload}
                    disabled={isRunning}
                    onChange={(e) => setAutoDownload(e.target.checked)}
                    className="accent-amber-400 rounded cursor-pointer"
                  />
                  <span>Automatisch downloaden zodra klaar</span>
                </label>
              </div>
            </div>

            {/* Start / Progress Card */}
            <div className="rounded-2xl border border-earth-gold/30 bg-[#17130e]/95 p-5 space-y-4">
              {!isRunning ? (
                <button
                  type="button"
                  onClick={() => void handleCompress()}
                  className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-amber-500 to-earth-gold hover:brightness-110 text-black font-bold text-sm shadow-lg shadow-earth-gold/20 flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Start Comprimeren ({activePreset.label})
                  </span>
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 text-earth-gold font-semibold">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{statusText || 'Bezig met comprimeren…'}</span>
                    </span>
                    <span className="font-mono text-white font-bold">{progressPct}%</span>
                  </div>

                  <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-earth-gold transition-all duration-300"
                      style={{ width: `${Math.max(2, progressPct)}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55 font-mono">
                    <span>
                      Verwerkt: {formatDuration(encodedSec)}
                      {source.durationSec > 0 ? ` / ${formatDuration(source.durationSec)}` : ''}
                    </span>
                    {etaSec !== null && etaSec > 0 && (
                      <span>Geschatte resterende tijd: ~{formatDuration(etaSec)}</span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleCancel}
                    className="w-full py-2 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Annuleren</span>
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
                  {errorMsg}
                </div>
              )}
            </div>
          </div>

          {/* Right column: Video Preview & Result Comparison */}
          <div className="lg:col-span-5 space-y-5">
            {result ? (
              <div className="rounded-2xl border border-emerald-400/40 bg-gradient-to-b from-emerald-950/35 to-[#14110e]/95 p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-emerald-300 font-semibold text-sm">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Gecomprimeerd in {result.elapsedSec}s!</span>
                  </div>
                  {savingPct !== null && (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-black font-bold text-xs">
                      {savingPct > 0 ? `-${savingPct}% kleiner` : 'Gereed'}
                    </span>
                  )}
                </div>

                {/* Before / After size comparison */}
                <div className="grid grid-cols-2 gap-3 text-center">
                  <div className="p-3 rounded-xl bg-black/40 border border-white/10">
                    <div className="text-[10px] uppercase tracking-wider text-white/45 mb-0.5">
                      Origineel
                    </div>
                    <div className="font-mono text-sm font-semibold text-white/80">
                      {formatBytesMb(source.file.size)}
                    </div>
                    <div className="text-[10px] font-mono text-white/40">
                      {source.width}×{source.height}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/35">
                    <div className="text-[10px] uppercase tracking-wider text-emerald-300/80 mb-0.5">
                      Nieuw Bestand
                    </div>
                    <div className="font-mono text-base font-bold text-emerald-300">
                      {formatBytesMb(result.blob.size)}
                    </div>
                    <div className="text-[10px] font-mono text-emerald-200/70">
                      {result.width}×{result.height} • +faststart
                    </div>
                  </div>
                </div>

                <div className="bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[420px]">
                  <video
                    key={result.url}
                    src={result.url}
                    controls
                    playsInline
                    className="max-h-[420px] w-auto max-w-full object-contain"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => triggerBlobDownload(result.blob, result.filename)}
                  className="w-full py-3 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-lg shadow-emerald-900/30"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {result.filename}</span>
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-[#14110e]/90 p-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-white/50">
                  Bron-voorbeeld
                </div>
                <div className="bg-black rounded-xl overflow-hidden flex items-center justify-center max-h-[440px]">
                  <video
                    key={source.previewUrl}
                    src={source.previewUrl}
                    controls
                    playsInline
                    className="max-h-[440px] w-auto max-w-full object-contain"
                  />
                </div>
                <p className="text-[11px] text-white/45 leading-relaxed">
                  Tip: je kunt tijdens het comprimeren dit tabblad gewoon open laten staan op de
                  achtergrond. Zodra hij klaar is verschijnt hier direct het resultaat met een
                  vergelijking van de bestandsgrootte.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
