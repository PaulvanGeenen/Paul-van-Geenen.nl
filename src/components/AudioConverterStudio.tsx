import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileAudio,
  Loader2,
  Music,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Upload,
  Volume2,
  XCircle,
} from 'lucide-react';
import { triggerBlobDownload } from '../lib/slideshowVideoExporter';

type AudioFormatId = 'mp3' | 'wav' | 'm4a' | 'ogg' | 'flac' | 'opus';

interface AudioFormatOption {
  id: AudioFormatId;
  label: string;
  ext: string;
  mime: string;
  badge: string;
  description: string;
  lossless: boolean;
}

const AUDIO_FORMATS: AudioFormatOption[] = [
  {
    id: 'mp3',
    label: 'MP3',
    ext: 'mp3',
    mime: 'audio/mpeg',
    badge: 'Universeel',
    description: 'Werkt overal (websites, WhatsApp, telefoons, auto). Compact en snel.',
    lossless: false,
  },
  {
    id: 'wav',
    label: 'WAV',
    ext: 'wav',
    mime: 'audio/wav',
    badge: 'Lossless PCM',
    description: 'Ongecomprimeerde studiokwaliteit (16-bit PCM). Ideaal voor montage en DAW.',
    lossless: true,
  },
  {
    id: 'm4a',
    label: 'M4A (AAC)',
    ext: 'm4a',
    mime: 'audio/mp4',
    badge: 'Apple / Modern',
    description: 'Hoge audiokwaliteit bij kleiner formaat. Veel gebruikt op iPhone/Mac.',
    lossless: false,
  },
  {
    id: 'flac',
    label: 'FLAC',
    ext: 'flac',
    mime: 'audio/flac',
    badge: 'Lossless',
    description: 'Zonder kwaliteitsverlies gecomprimeerd (ca. 40-50% kleiner dan WAV).',
    lossless: true,
  },
  {
    id: 'ogg',
    label: 'OGG (Vorbis)',
    ext: 'ogg',
    mime: 'audio/ogg',
    badge: 'Web / Open',
    description: 'Open-source formaat, populair voor webgames en browsers.',
    lossless: false,
  },
  {
    id: 'opus',
    label: 'OPUS',
    ext: 'opus',
    mime: 'audio/opus',
    badge: 'Ultra-compact',
    description: 'Zeer efficiënt modern spraak- en muziekformaat bij lage bitrates.',
    lossless: false,
  },
];

const BITRATE_OPTIONS = ['128k', '192k', '256k', '320k'] as const;
type BitrateOption = (typeof BITRATE_OPTIONS)[number];

interface SourceAudioMeta {
  file: File;
  previewUrl: string;
  durationSec: number;
  sourceExt: string;
}

interface ConvertedAudioOutput {
  blob: Blob;
  url: string;
  filename: string;
  format: AudioFormatOption;
  elapsedSec: number;
}

function formatBytesMb(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `${mb.toFixed(1).replace('.', ',')} MB`;
  if (mb >= 0.1) return `${mb.toFixed(2).replace('.', ',')} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDuration(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function buildOutputFilename(originalName: string, targetExt: string): string {
  const base = originalName.replace(/\.[^.]+$/, '').trim() || 'audio';
  return `${base}.${targetExt}`;
}

export function AudioConverterStudio() {
  const [source, setSource] = useState<SourceAudioMeta | null>(null);
  const [targetFormat, setTargetFormat] = useState<AudioFormatId>('mp3');
  const [bitrate, setBitrate] = useState<BitrateOption>('192k');
  const [sampleRate, setSampleRate] = useState<'original' | '44100' | '48000'>('original');
  const [channels, setChannels] = useState<'original' | '2' | '1'>('original');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [autoDownload, setAutoDownload] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const [isRunning, setIsRunning] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<ConvertedAudioOutput | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const ffmpegRef = useRef<import('@ffmpeg/ffmpeg').FFmpeg | null>(null);
  const cancelledRef = useRef(false);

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

  const activeFormat = AUDIO_FORMATS.find((f) => f.id === targetFormat) || AUDIO_FORMATS[0];

  const loadSelectedFile = (file: File) => {
    if (!file) return;
    setErrorMsg(null);
    setResult(null);
    setProgressPct(0);
    setStatusText('');

    const extMatch = file.name.match(/\.([a-zA-Z0-9]+)$/);
    const sourceExt = extMatch ? extMatch[1].toLowerCase() : 'audio';
    const previewUrl = URL.createObjectURL(file);

    // Auto-pick a different target format if user uploads e.g. an MP3
    if (sourceExt === 'mp3' && targetFormat === 'mp3') {
      setTargetFormat('wav');
    } else if (sourceExt === 'wav' && targetFormat === 'wav') {
      setTargetFormat('mp3');
    }

    const probeAudio = document.createElement('audio');
    probeAudio.preload = 'metadata';

    probeAudio.onloadedmetadata = () => {
      const durationSec = isFinite(probeAudio.duration) ? probeAudio.duration : 0;
      setSource({ file, previewUrl, durationSec, sourceExt });
    };

    probeAudio.onerror = () => {
      setSource({ file, previewUrl, durationSec: 0, sourceExt });
    };

    probeAudio.src = previewUrl;
  };

  const handleReset = () => {
    if (isRunning) return;
    setSource(null);
    setResult(null);
    setErrorMsg(null);
    setProgressPct(0);
    setStatusText('');
  };

  const ensureFfmpeg = async (): Promise<import('@ffmpeg/ffmpeg').FFmpeg> => {
    if (ffmpegRef.current) return ffmpegRef.current;
    setStatusText('Audio-engine eenmalig inladen…');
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
    setStatusText('Omzetten geannuleerd.');
  };

  const handleConvert = async () => {
    if (!source || isRunning) return;

    cancelledRef.current = false;
    setIsRunning(true);
    setErrorMsg(null);
    setResult(null);
    setProgressPct(2);

    const startedAt = performance.now();

    try {
      const ffmpeg = await ensureFfmpeg();
      if (cancelledRef.current) return;

      const totalSec = source.durationSec;
      const onProgress = ({ progress, time }: { progress: number; time: number }) => {
        if (cancelledRef.current) return;
        const curSec = typeof time === 'number' && time > 0 ? time / 1_000_000 : 0;
        let pct = 5;
        if (totalSec > 0 && curSec > 0) {
          pct = Math.min(99, Math.max(2, Math.round((curSec / totalSec) * 100)));
        } else if (typeof progress === 'number' && isFinite(progress)) {
          pct = Math.min(99, Math.max(2, Math.round(progress * 100)));
        }
        setProgressPct(pct);
      };

      ffmpeg.on('progress', onProgress);

      setStatusText('Bronbestand inlezen…');
      const inputName = `in_audio.${source.sourceExt || 'bin'}`;
      const outputName = `out_audio.${activeFormat.ext}`;

      const inputBytes = new Uint8Array(await source.file.arrayBuffer());
      if (cancelledRef.current) return;
      await ffmpeg.writeFile(inputName, inputBytes);

      const args: string[] = ['-y', '-i', inputName, '-vn'];

      if (sampleRate !== 'original') {
        args.push('-ar', sampleRate);
      }
      if (channels !== 'original') {
        args.push('-ac', channels);
      }

      switch (activeFormat.id) {
        case 'mp3':
          args.push('-c:a', 'libmp3lame', '-b:a', bitrate);
          break;
        case 'wav':
          args.push('-c:a', 'pcm_s16le');
          break;
        case 'm4a':
          args.push('-c:a', 'aac', '-b:a', bitrate, '-movflags', '+faststart');
          break;
        case 'flac':
          args.push('-c:a', 'flac');
          break;
        case 'ogg':
          args.push('-c:a', 'libvorbis', '-b:a', bitrate);
          break;
        case 'opus':
          args.push('-c:a', 'libopus', '-b:a', bitrate === '320k' ? '256k' : bitrate);
          break;
      }

      args.push(outputName);

      setStatusText(`Omzetten naar ${activeFormat.label}…`);
      const exitCode = await ffmpeg.exec(args);
      ffmpeg.off('progress', onProgress);

      if (cancelledRef.current) return;
      if (exitCode !== 0) {
        throw new Error(`FFmpeg stopte met code ${exitCode}. Controleer of het bronbestand geldig is.`);
      }

      const data = await ffmpeg.readFile(outputName);
      if (typeof data === 'string') {
        throw new Error('Onverwacht tekstresultaat uit audio-engine.');
      }

      const outCopy = new Uint8Array(data.byteLength);
      outCopy.set(data);
      const blob = new Blob([outCopy.buffer], { type: activeFormat.mime });
      const url = URL.createObjectURL(blob);
      const filename = buildOutputFilename(source.file.name, activeFormat.ext);
      const elapsedSec = (performance.now() - startedAt) / 1000;

      try {
        await ffmpeg.deleteFile(inputName);
        await ffmpeg.deleteFile(outputName);
      } catch {}

      setProgressPct(100);
      setStatusText('Omzetten voltooid!');
      setResult({
        blob,
        url,
        filename,
        format: activeFormat,
        elapsedSec,
      });

      if (autoDownload) {
        triggerBlobDownload(blob, filename);
      }
    } catch (err: any) {
      if (!cancelledRef.current) {
        setErrorMsg(err?.message || 'Omzetten van het audiobestand is mislukt.');
      }
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 shadow-xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <h3 className="text-xl font-serif text-white font-bold flex items-center gap-2.5">
            <FileAudio className="w-5 h-5 text-earth-gold" />
            Audio Formaat Converter
          </h3>
          <p className="text-xs text-earth-light/60 mt-1">
            Zet audiobestanden (of het geluid uit een MP4-video) direct in je browser om tussen MP3, WAV, M4A, FLAC, OGG en OPUS.
          </p>
        </div>
        {source && !isRunning && (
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
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/mp4,video/quicktime,video/webm,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.wma,.aiff,.mp4,.mov,.webm"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) loadSelectedFile(file);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Dropzone */}
      <div
        onClick={() => !isRunning && fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!isRunning) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          if (isRunning) return;
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) loadSelectedFile(dropped);
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors ${
          isRunning
            ? 'border-white/10 bg-black/20 cursor-not-allowed opacity-60'
            : isDragging
              ? 'border-earth-gold bg-earth-gold/10 cursor-pointer'
              : 'border-earth-gold/30 hover:border-earth-gold bg-black/30 hover:bg-earth-gold/5 cursor-pointer'
        }`}
      >
        <Upload className="w-8 h-8 text-earth-gold mx-auto mb-2" />
        {source ? (
          <div>
            <p className="text-sm font-medium text-white flex items-center justify-center gap-2">
              <Music className="w-4 h-4 text-earth-gold" />
              <span>{source.file.name}</span>
            </p>
            <p className="text-xs text-earth-light/60 mt-1">
              Formaat: <span className="uppercase font-mono text-white/80">{source.sourceExt}</span> •{' '}
              {formatBytesMb(source.file.size)}
              {source.durationSec > 0 ? ` • ${formatDuration(source.durationSec)}` : ''} — Klik of sleep een ander bestand om te wisselen
            </p>
          </div>
        ) : (
          <div>
            <p className="text-sm font-medium text-white">
              Klik om een audiobestand te kiezen of sleep het hierheen
            </p>
            <p className="text-xs text-earth-light/60 mt-1">
              Ondersteunt o.a. MP3, WAV, M4A, AAC, FLAC, OGG, OPUS, AIFF en video&apos;s (MP4/MOV)
            </p>
          </div>
        )}
      </div>

      {/* Target Format Selection */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-xs uppercase tracking-wider text-earth-light/60 font-medium">
            Doelformaat kiezen
          </label>
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs text-earth-gold hover:underline cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            {showAdvanced ? 'Verberg audio-opties' : 'Bitrate & opties tonen'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {AUDIO_FORMATS.map((fmt) => {
            const active = targetFormat === fmt.id;
            return (
              <button
                key={fmt.id}
                type="button"
                disabled={isRunning}
                onClick={() => setTargetFormat(fmt.id)}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'bg-earth-gold/15 border-earth-gold text-white shadow-lg shadow-earth-gold/10'
                    : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25 hover:text-white'
                }`}
              >
                <div className="text-sm font-bold">{fmt.label}</div>
                <div className="text-[10px] text-earth-gold mt-0.5">{fmt.badge}</div>
              </button>
            );
          })}
        </div>
        <p className="text-xs text-earth-light/55">{activeFormat.description}</p>
      </div>

      {/* Advanced options */}
      {showAdvanced && (
        <div className="bg-black/30 border border-white/10 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-earth-light/70 mb-1.5">
              Bitrate {activeFormat.lossless ? '(n.v.t. voor lossless)' : ''}
            </label>
            <select
              disabled={isRunning || activeFormat.lossless}
              value={bitrate}
              onChange={(e) => setBitrate(e.target.value as BitrateOption)}
              className="w-full bg-[#121212] border border-white/15 rounded-lg px-3 py-2 text-xs text-white disabled:opacity-40"
            >
              {BITRATE_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b === '128k'
                    ? '128 kbps (Compact)'
                    : b === '192k'
                      ? '192 kbps (Aanbevolen)'
                      : b === '256k'
                        ? '256 kbps (Hoog)'
                        : '320 kbps (Maximaal)'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-earth-light/70 mb-1.5">Sample rate</label>
            <select
              disabled={isRunning}
              value={sampleRate}
              onChange={(e) => setSampleRate(e.target.value as 'original' | '44100' | '48000')}
              className="w-full bg-[#121212] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
            >
              <option value="original">Origineel behouden</option>
              <option value="44100">44.100 Hz (CD / Muziek)</option>
              <option value="48000">48.000 Hz (Video / Studio)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-earth-light/70 mb-1.5">Kanalen</label>
            <select
              disabled={isRunning}
              value={channels}
              onChange={(e) => setChannels(e.target.value as 'original' | '2' | '1')}
              className="w-full bg-[#121212] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
            >
              <option value="original">Origineel behouden</option>
              <option value="2">Stereo (2 kanalen)</option>
              <option value="1">Mono (1 kanaal)</option>
            </select>
          </div>
        </div>
      )}

      {/* Action row */}
      <div className="flex flex-wrap items-center gap-4">
        {!isRunning ? (
          <button
            type="button"
            disabled={!source}
            onClick={handleConvert}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${
              source
                ? 'bg-earth-gold text-black hover:bg-earth-gold/90 cursor-pointer shadow-lg shadow-earth-gold/20'
                : 'bg-white/10 text-white/40 cursor-not-allowed'
            }`}
          >
            <span>Omzetten naar {activeFormat.label}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={handleCancel}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-red-500/20 text-red-300 border border-red-400/40 hover:bg-red-500/30 cursor-pointer"
          >
            <Square className="w-4 h-4" />
            Annuleren
          </button>
        )}

        <label className="inline-flex items-center gap-2 text-xs text-earth-light/70 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoDownload}
            onChange={(e) => setAutoDownload(e.target.checked)}
            className="accent-earth-gold"
          />
          <span>Direct downloaden na voltooiing</span>
        </label>

        {isRunning && (
          <div className="flex-1 min-w-[220px] space-y-1.5">
            <div className="flex items-center justify-between text-xs text-earth-light/80">
              <span className="flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-earth-gold" />
                {statusText || 'Bezig met omzetten…'}
              </span>
              <span className="font-mono text-earth-gold">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-black/50 rounded-full overflow-hidden border border-white/10">
              <div
                className="h-full bg-earth-gold transition-all duration-200"
                style={{ width: `${progressPct}%` }}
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

      {/* Result & Preview */}
      {(source || result) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-white/10">
          {source && (
            <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-earth-light/70">
                <span className="flex items-center gap-2">
                  <Volume2 className="w-4 h-4 text-earth-light/50" />
                  Origineel ({source.sourceExt.toUpperCase()})
                </span>
                <span className="text-earth-light/50">{formatBytesMb(source.file.size)}</span>
              </div>
              <audio src={source.previewUrl} controls className="w-full h-10" />
            </div>
          )}

          {result && (
            <div className="bg-emerald-500/5 border border-emerald-400/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Geconverteerd ({result.format.label})</span>
                </div>
                <span className="text-[11px] text-earth-light/60">
                  {formatBytesMb(result.blob.size)} • {result.elapsedSec.toFixed(1)}s
                </span>
              </div>
              <audio src={result.url} controls className="w-full h-10" />
              <div>
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(result.blob, result.filename)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-earth-gold text-black hover:bg-earth-gold/90 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download {result.filename}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
