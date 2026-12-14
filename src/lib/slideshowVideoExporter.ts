export interface ExportSlideInput {
  startSeconds: number;
  url: string;
  type: 'image' | 'video';
}

export interface MasterExportOptions {
  title: string;
  orientation: 'landscape' | 'portrait';
  audioUrl: string;
  coverUrl?: string | null;
  slides: ExportSlideInput[];
  previewCanvas?: HTMLCanvasElement | null;
  signal?: AbortSignal;
  onProgress?: (progress: {
    phase: string;
    percent: number;
    currentSec: number;
    totalSec: number;
  }) => void;
}

export interface ConvertVideoToPortraitOptions {
  file: File;
  mode: 'smart' | 'center' | 'manual';
  /** 0 = far left, 0.5 = center, 1 = far right (used when mode === 'manual') */
  focalX?: number;
  /** Optional live getter for focalX so the user can smoothly pan left/right in real time while recording */
  getFocalX?: () => number;
  /** Optional 9:16 portrait cover image to show during the intro before the first lyric */
  introPortraitCoverUrl?: string | null;
  /** Duration in seconds for the intro portrait cover (e.g. first cue's startSeconds) */
  introCoverDuration?: number;
  /** Optional start timestamp (in seconds) after which the 9:16 portrait cover fades back in for the outro */
  outroCoverStartSec?: number;
  previewCanvas?: HTMLCanvasElement | null;
  /** Optional 16:9 full-frame preview canvas showing dimmed outer areas + bright 9:16 crop window */
  fullFramePreviewCanvas?: HTMLCanvasElement | null;
  signal?: AbortSignal;
  onProgress?: (progress: {
    phase: string;
    percent: number;
    currentSec: number;
    totalSec: number;
  }) => void;
}

export interface ExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

const CROSSFADE_SECONDS = 1.35;

// Singleton lazy-loaded ffmpeg.wasm instance for instant -c copy -movflags +faststart remuxing
let ffmpegInstance: import('@ffmpeg/ffmpeg').FFmpeg | null = null;
let ffmpegLoadingPromise: Promise<import('@ffmpeg/ffmpeg').FFmpeg> | null = null;

async function getFfmpegInstance(): Promise<import('@ffmpeg/ffmpeg').FFmpeg> {
  if (ffmpegInstance) return ffmpegInstance;
  if (ffmpegLoadingPromise) return ffmpegLoadingPromise;

  ffmpegLoadingPromise = (async () => {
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
    ffmpegInstance = ffmpeg;
    return ffmpeg;
  })();

  try {
    return await ffmpegLoadingPromise;
  } catch (err) {
    ffmpegLoadingPromise = null;
    throw err;
  }
}

/**
 * Remuxes a browser-recorded fragmented MP4 into a standard seekable MP4
 * with the moov atom at the beginning (-c copy -movflags +faststart).
 * Zero re-encoding, zero quality loss, finishes in ~1-2 seconds.
 */
async function remuxMp4Faststart(
  blob: Blob,
  onStatus?: (phase: string) => void
): Promise<Blob> {
  try {
    onStatus?.('Seek-index toevoegen (+faststart)…');
    const ffmpeg = await getFfmpegInstance();
    const inputBytes = new Uint8Array(await blob.arrayBuffer());
    await ffmpeg.writeFile('input.mp4', inputBytes);
    const exitCode = await ffmpeg.exec([
      '-y',
      '-i',
      'input.mp4',
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      'output.mp4',
    ]);
    if (exitCode !== 0) {
      throw new Error(`ffmpeg remux exit code ${exitCode}`);
    }
    const outData = await ffmpeg.readFile('output.mp4');
    try {
      await ffmpeg.deleteFile('input.mp4');
      await ffmpeg.deleteFile('output.mp4');
    } catch {}
    if (outData instanceof Uint8Array && outData.byteLength > 0) {
      // Copy into a fresh standard ArrayBuffer so Blob accepts it cleanly under strict TS
      const copy = new Uint8Array(outData.byteLength);
      copy.set(outData);
      return new Blob([copy.buffer], { type: 'video/mp4' });
    }
    return blob;
  } catch (err) {
    console.warn('[SlideshowExporter] Faststart remux fallback to raw blob:', err);
    return blob;
  }
}

/**
 * Picks the best supported MediaRecorder MIME type in the current browser.
 * Prefers native H.264/AAC MP4 (Chrome/Edge 126+), falls back to VP9/VP8 WebM.
 */
export function pickBestVideoMimeType(): { mimeType: string; extension: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Deze browser ondersteunt geen video-export (MediaRecorder ontbreekt).');
  }
  // Prefer H.264 Level 4.0+ (avc1.640028 / avc1.4D0028) which natively supports BOTH 1280x720 (16:9)
  // AND 720x1280 (9:16 Portrait). Avoid avc1.42E01E (Level 3.0), whose 720px max height breaks 9:16!
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.640028,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.4D0028,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

function sanitizeFileName(name: string): string {
  return name.replace(/[<>:"/\\|?*\x00-\x1F]/g, '').trim() || 'export';
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/**
 * Draws an image or video onto ctx using cover-crop framing.
 * focalX in [0..1] controls horizontal crop center (0.5 = centered).
 * zoom >= 1 adds subtle Ken Burns zoom.
 */
function drawCoverFrame(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  targetW: number,
  targetH: number,
  focalX = 0.5,
  focalY = 0.42,
  zoom = 1
) {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth || source.width;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight || source.height;
  if (!srcW || !srcH) return;

  const targetRatio = targetW / targetH;
  const srcRatio = srcW / srcH;

  let baseSw = srcW;
  let baseSh = srcH;

  if (srcRatio > targetRatio) {
    baseSw = srcH * targetRatio;
  } else {
    baseSh = srcW / targetRatio;
  }

  const sw = baseSw / Math.max(1, zoom);
  const sh = baseSh / Math.max(1, zoom);

  const clampedX = Math.max(0, Math.min(1, focalX));
  const clampedY = Math.max(0, Math.min(1, focalY));

  const sx = (srcW - sw) * clampedX;
  const sy = (srcH - sh) * clampedY;

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Kon afbeelding niet laden: ${url}`));
    img.src = url;
  });
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.muted = true;
    vid.playsInline = true;
    vid.loop = true;
    vid.preload = 'auto';
    const onReady = () => {
      cleanup();
      resolve(vid);
    };
    const onErr = () => {
      cleanup();
      reject(new Error(`Kon video niet laden: ${url}`));
    };
    const cleanup = () => {
      vid.removeEventListener('loadeddata', onReady);
      vid.removeEventListener('error', onErr);
    };
    vid.addEventListener('loadeddata', onReady);
    vid.addEventListener('error', onErr);
    vid.src = url;
    vid.load();
  });
}

function loadAudio(url: string): Promise<HTMLAudioElement> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'auto';
    const onReady = () => {
      cleanup();
      resolve(audio);
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Kon de MP3-audio van deze track niet laden.'));
    };
    const cleanup = () => {
      audio.removeEventListener('loadedmetadata', onReady);
      audio.removeEventListener('error', onErr);
    };
    audio.addEventListener('loadedmetadata', onReady);
    audio.addEventListener('error', onErr);
    audio.src = url;
    audio.load();
  });
}

/**
 * Exports a full track slideshow (images + video clips + MP3 audio) into a single
 * 16:9 (1280x720) or 9:16 (720x1280) master video file directly in the browser.
 */
export async function exportTrackMasterVideo(options: MasterExportOptions): Promise<ExportResult> {
  const {
    title,
    orientation,
    audioUrl,
    coverUrl,
    slides,
    previewCanvas,
    signal,
    onProgress,
  } = options;

  const isPortrait = orientation === 'portrait';
  const width = isPortrait ? 720 : 1280;
  const height = isPortrait ? 1280 : 720;

  const { mimeType, extension } = pickBestVideoMimeType();

  onProgress?.({ phase: 'Audio en media voorbereiden…', percent: 2, currentSec: 0, totalSec: 0 });

  const sortedSlides = [...slides].sort((a, b) => a.startSeconds - b.startSeconds);

  const audio = await loadAudio(audioUrl);
  const totalSec = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 180;

  if (signal?.aborted) throw new Error('Export geannuleerd.');

  // Preload cover (for intro before first slide) and all slide assets.
  // For video slides, buffer into local blob: URLs and play them via a reusable 2-deck
  // DOM-mounted <video> pool so we NEVER exceed Chromium's hardware decoder limit (~8-12)
  // and NEVER suffer offscreen detached-video throttling!
  interface LoadedAsset {
    startSeconds: number;
    type: 'image' | 'video';
    el?: HTMLImageElement;
    blobUrl?: string;
    isCover?: boolean;
  }

  const assets: LoadedAsset[] = [];
  const createdBlobUrls: string[] = [];

  if (coverUrl) {
    try {
      const coverImg = await loadImage(coverUrl);
      // Use cover at t=0 if first slide starts after 0.5s
      if (sortedSlides.length === 0 || sortedSlides[0].startSeconds > 0.5) {
        assets.push({ startSeconds: 0, type: 'image', el: coverImg, isCover: true });
      }
    } catch {
      // ignore missing cover
    }
  }

  for (let i = 0; i < sortedSlides.length; i++) {
    if (signal?.aborted) {
      createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
      throw new Error('Export geannuleerd.');
    }
    const s = sortedSlides[i];
    onProgress?.({
      phase: `Media laden (${i + 1}/${sortedSlides.length})…`,
      percent: 2 + Math.round(((i + 1) / Math.max(1, sortedSlides.length)) * 8),
      currentSec: 0,
      totalSec,
    });
    try {
      if (s.type === 'video') {
        const res = await fetch(s.url, { signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const b = await res.blob();
        const blobUrl = URL.createObjectURL(b);
        createdBlobUrls.push(blobUrl);
        assets.push({ startSeconds: s.startSeconds, type: 'video', blobUrl });
      } else {
        const img = await loadImage(s.url);
        assets.push({ startSeconds: s.startSeconds, type: 'image', el: img });
      }
    } catch {
      // Skip broken media gracefully rather than aborting the whole export
    }
  }

  if (assets.length === 0) {
    createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
    throw new Error('Geen bruikbare afbeeldingen of video’s gevonden om te exporteren.');
  }

  // Create 2 reusable DOM-mounted <video> decks kept inside the viewport (at low opacity behind content)
  // so Chromium/Edge NEVER throttles or drops decoded video frames as "offscreen".
  const createHiddenDeck = (): HTMLVideoElement => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.loop = true;
    v.preload = 'auto';
    v.style.position = 'fixed';
    v.style.left = '0';
    v.style.top = '0';
    v.style.width = '32px';
    v.style.height = '32px';
    v.style.opacity = '0.004';
    v.style.zIndex = '-1';
    v.style.pointerEvents = 'none';
    document.body.appendChild(v);
    return v;
  };
  const videoDecks: [HTMLVideoElement, HTMLVideoElement] = [createHiddenDeck(), createHiddenDeck()];
  const deckOwnerIdx: [number, number] = [-1, -1];
  let lastUsedDeck = 1; // so first video takes deck 0

  const assignVideoToDeck = (assetIdx: number, autoPlay: boolean): HTMLVideoElement | null => {
    const asset = assets[assetIdx];
    if (!asset || asset.type !== 'video' || !asset.blobUrl) return null;

    // Already loaded on one of the 2 decks?
    const existingSlot = deckOwnerIdx.indexOf(assetIdx);
    if (existingSlot !== -1) {
      const v = videoDecks[existingSlot];
      lastUsedDeck = existingSlot;
      if (autoPlay && v.paused) {
        try {
          v.currentTime = 0;
        } catch {}
        v.play().catch(() => {});
      }
      return v;
    }

    // Pick the alternate deck so the outgoing video can keep playing during the 1.35s crossfade
    const slot = lastUsedDeck === 0 ? 1 : 0;
    lastUsedDeck = slot;
    deckOwnerIdx[slot] = assetIdx;
    const v = videoDecks[slot];
    v.pause();
    v.src = asset.blobUrl;
    v.currentTime = 0;
    v.load();
    if (autoPlay) {
      v.play().catch(() => {});
    }
    return v;
  };

  const getVideoElForAsset = (assetIdx: number): HTMLVideoElement | null => {
    const slot = deckOwnerIdx.indexOf(assetIdx);
    return slot !== -1 ? videoDecks[slot] : null;
  };

  // Pre-warm the first video slide into deck 0 so there is zero frame delay when it starts
  const firstVideoAssetIdx = assets.findIndex((a) => a.type === 'video');
  if (firstVideoAssetIdx !== -1) {
    assignVideoToDeck(firstVideoAssetIdx, false);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    videoDecks.forEach((v) => v.parentNode?.removeChild(v));
    createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
    throw new Error('Canvas 2D context niet beschikbaar.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';

  // Pre-render the cover composite ONCE onto an offscreen canvas so we never run
  // an expensive ctx.filter = 'blur(24px)' pass on every single video frame!
  let preRenderedCoverCanvas: HTMLCanvasElement | null = null;
  if (assets[0]?.isCover && assets[0].el) {
    const coverImg = assets[0].el;
    const off = document.createElement('canvas');
    off.width = width;
    off.height = height;
    const offCtx = off.getContext('2d', { alpha: false });
    if (offCtx) {
      offCtx.imageSmoothingEnabled = true;
      offCtx.imageSmoothingQuality = 'high';
      const imgW = coverImg.naturalWidth || coverImg.width;
      const imgH = coverImg.naturalHeight || coverImg.height;
      const imgRatio = imgW / Math.max(1, imgH);
      const targetRatio = width / height;
      if (Math.abs(imgRatio - targetRatio) <= 0.25) {
        drawCoverFrame(offCtx, coverImg, width, height, 0.5, 0.5, 1);
      } else {
        offCtx.save();
        offCtx.filter = 'blur(24px) brightness(0.45)';
        drawCoverFrame(offCtx, coverImg, width, height, 0.5, 0.5, 1.08);
        offCtx.restore();
        const scale = Math.min(width / imgW, height / imgH);
        const dw = imgW * scale;
        const dh = imgH * scale;
        offCtx.drawImage(coverImg, (width - dw) / 2, (height - dh) / 2, dw, dh);
      }
      preRenderedCoverCanvas = off;
    }
  }

  // Route MP3 audio through Web Audio API so MediaRecorder captures clean stereo audio
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const sourceNode = audioCtx.createMediaElementSource(audio);
  const destNode = audioCtx.createMediaStreamDestination();
  sourceNode.connect(destNode);

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...destNode.stream.getAudioTracks(),
  ]);

  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: 5_500_000,
    audioBitsPerSecond: 192_000,
  };
  if (mimeType) recorderOptions.mimeType = mimeType;

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let rafId = 0;
  let intervalId: number | null = null;
  let timerWorker: Worker | null = null;
  let timerWorkerUrl: string | null = null;
  let exportDone = false;
  let activeVideoIndex = -1;
  let prevIndex = -1;
  let transitionStartSec = -999;
  let lastDrawPerfMs = 0;
  let lastPreviewPerfMs = 0;
  let lastProgressPerfMs = 0;

  const cleanup = () => {
    exportDone = true;
    cancelAnimationFrame(rafId);
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
    if (timerWorker) {
      try { timerWorker.terminate(); } catch {}
      timerWorker = null;
    }
    if (timerWorkerUrl) {
      URL.revokeObjectURL(timerWorkerUrl);
      timerWorkerUrl = null;
    }
    audio.pause();
    for (const v of videoDecks) {
      try {
        v.pause();
        v.removeAttribute('src');
        v.load();
      } catch {}
      if (v.parentNode) v.parentNode.removeChild(v);
    }
    createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
    combinedStream.getTracks().forEach((t) => t.stop());
    audioCtx.close().catch(() => {});
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
    recorder.onerror = () => {
      reject(new Error('Fout tijdens het opnemen van de master-video.'));
    };
  });

  const onAbort = () => {
    exportDone = true;
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanup();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const drawTick = (force = false) => {
    if (signal?.aborted || exportDone) return;

    const perfNow = performance.now();
    // Target smooth ~30fps pacing; avoid redundant back-to-back draws from rAF + interval
    if (!force && perfNow - lastDrawPerfMs < 28) return;
    lastDrawPerfMs = perfNow;

    const nowSec = audio.currentTime || 0;

    // Determine active asset index
    let currentIdx = 0;
    for (let i = assets.length - 1; i >= 0; i--) {
      if (nowSec >= assets[i].startSeconds) {
        currentIdx = i;
        break;
      }
    }

    if (currentIdx !== activeVideoIndex) {
      prevIndex = activeVideoIndex;
      activeVideoIndex = currentIdx;
      transitionStartSec = nowSec;

      const cur = assets[currentIdx];
      if (cur && cur.type === 'video') {
        assignVideoToDeck(currentIdx, true);
      }
    }

    const fadeProgress =
      prevIndex >= 0 ? Math.min(1, Math.max(0, (nowSec - transitionStartSec) / CROSSFADE_SECONDS)) : 1;

    if (fadeProgress >= 1 && prevIndex >= 0 && prevIndex !== currentIdx) {
      const prevEl = getVideoElForAsset(prevIndex);
      if (prevEl && !prevEl.paused) {
        prevEl.pause();
      }
      // Pre-load the NEXT upcoming video slide into the now-idle deck so it starts with zero lag!
      const nextVideoIdx = assets.findIndex((a, idx) => idx > currentIdx && a.type === 'video');
      if (nextVideoIdx !== -1 && deckOwnerIdx.indexOf(nextVideoIdx) === -1) {
        const idleSlot = deckOwnerIdx.indexOf(currentIdx) === 0 ? 1 : 0;
        if (deckOwnerIdx[idleSlot] !== nextVideoIdx) {
          const nextAsset = assets[nextVideoIdx];
          if (nextAsset?.blobUrl) {
            deckOwnerIdx[idleSlot] = nextVideoIdx;
            const v = videoDecks[idleSlot];
            v.pause();
            v.src = nextAsset.blobUrl;
            v.currentTime = 0;
            v.load();
          }
        }
      }
    }

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);

    const drawAsset = (idx: number, alpha: number) => {
      const asset = assets[idx];
      if (!asset || alpha <= 0) return;
      const sourceEl = asset.type === 'video' ? getVideoElForAsset(idx) : asset.el;
      if (!sourceEl) return;
      if (sourceEl instanceof HTMLVideoElement && sourceEl.readyState < 2) return;

      ctx.save();
      ctx.globalAlpha = alpha;
      if (asset.isCover && preRenderedCoverCanvas) {
        ctx.drawImage(preRenderedCoverCanvas, 0, 0);
      } else if (asset.isCover && sourceEl instanceof HTMLImageElement) {
        drawCoverFrame(ctx, sourceEl, width, height, 0.5, 0.5, 1);
      } else {
        const elapsedOnSlide = Math.max(0, nowSec - asset.startSeconds);
        const zoom = asset.type === 'image' ? 1 + Math.min(0.06, elapsedOnSlide * 0.005) : 1;
        drawCoverFrame(ctx, sourceEl, width, height, 0.5, 0.42, zoom);
      }
      ctx.restore();
    };

    // Draw the active slide(s)
    if (prevIndex >= 0 && fadeProgress < 1) {
      drawAsset(prevIndex, 1);
      drawAsset(currentIdx, fadeProgress);
    } else {
      drawAsset(currentIdx, 1);
    }

    // Smoothly fade the track cover back in during the final 4.5 seconds as a clean outro
    const introCoverAsset = assets[0]?.isCover ? assets[0] : null;
    const outroStart = totalSec - 4.5;
    if (introCoverAsset && totalSec > 20 && nowSec >= outroStart && currentIdx !== 0) {
      const outroAlpha = Math.min(1, Math.max(0, (nowSec - outroStart) / CROSSFADE_SECONDS));
      if (outroAlpha > 0) {
        drawAsset(0, outroAlpha);
      }
    }

    // Mirror onto live preview canvas at ~15fps so UI preview doesn't compete with recording
    if (previewCanvas && perfNow - lastPreviewPerfMs >= 66) {
      lastPreviewPerfMs = perfNow;
      const pCtx = previewCanvas.getContext('2d');
      if (pCtx) {
        pCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
      }
    }

    // Throttle React progress callbacks to ~4/sec to avoid 90Hz full-studio re-renders
    if (perfNow - lastProgressPerfMs >= 250) {
      lastProgressPerfMs = perfNow;
      const pct = Math.min(98, 10 + Math.round((nowSec / totalSec) * 88));
      onProgress?.({
        phase: isPortrait ? '9:16 Portrait Master opnemen…' : '16:9 Master opnemen…',
        percent: pct,
        currentSec: nowSec,
        totalSec,
      });
    }
  };

  const renderFrame = () => {
    if (signal?.aborted || exportDone) return;
    drawTick(false);
    rafId = requestAnimationFrame(renderFrame);
  };

  try {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    // Calling recorder.start() WITHOUT a timeslice for MP4 makes Chrome/Edge write a standard
    // seekable MP4 (full moov sample table + duration) instead of an unseekable fragmented fMP4.
    if (extension === 'mp4') {
      recorder.start();
    } else {
      recorder.start(250);
    }
    audio.currentTime = 0;

    // Start first asset immediately
    if (assets[0]?.type === 'video') {
      assignVideoToDeck(0, true);
    }

    await audio.play();
    drawTick(true);
    rafId = requestAnimationFrame(renderFrame);
    // Web Worker 30fps fallback when tab is hidden/backgrounded (avoids Chromium's 1000ms main-thread setInterval throttle)
    try {
      const workerCode = 'const id = setInterval(() => postMessage(1), 33); self.onmessage = () => clearInterval(id);';
      timerWorkerUrl = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
      timerWorker = new Worker(timerWorkerUrl);
      timerWorker.onmessage = () => {
        if (typeof document !== 'undefined' && document.hidden) {
          drawTick(true);
        }
      };
    } catch {
      intervalId = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) {
          drawTick(true);
        }
      }, 33);
    }

    await new Promise<void>((resolve, reject) => {
      const onEnded = () => {
        audio.removeEventListener('ended', onEnded);
        resolve();
      };
      const onAudioAbort = () => {
        audio.removeEventListener('ended', onEnded);
        reject(new Error('Export geannuleerd.'));
      };
      audio.addEventListener('ended', onEnded);
      signal?.addEventListener('abort', onAudioAbort, { once: true });
    });

    // Small tail buffer so final frames flush
    await new Promise((r) => setTimeout(r, 250));
    exportDone = true;
    if (recorder.state === 'recording') {
      try {
        recorder.requestData();
      } catch {}
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    let blob = await stopPromise;
    if (extension === 'mp4') {
      blob = await remuxMp4Faststart(blob, (phase) =>
        onProgress?.({ phase, percent: 99, currentSec: totalSec, totalSec })
      );
    }
    onProgress?.({ phase: 'Klaar!', percent: 100, currentSec: totalSec, totalSec });

    const suffix = isPortrait ? '9x16 Portrait Master' : '16x9 Master';
    return {
      blob,
      filename: `${sanitizeFileName(title)} (${suffix}).${extension}`,
      mimeType: mimeType || 'video/webm',
      extension,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    cleanup();
  }
}

/**
 * Computes a horizontal focal center (0..1) from an analysis canvas using
 * motion difference + visual edge/luminance salience so the 9:16 crop window
 * naturally follows the main subject/action in a 16:9 video.
 */
function estimateSmartFocalX(
  analysisCtx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  prevLuma: Float32Array | null,
  aW: number,
  aH: number
): { focalX: number; luma: Float32Array } {
  analysisCtx.drawImage(video, 0, 0, aW, aH);
  const { data } = analysisCtx.getImageData(0, 0, aW, aH);
  const luma = new Float32Array(aW * aH);
  const colWeights = new Float32Array(aW);

  for (let y = 0; y < aH; y++) {
    // Slightly emphasize upper-middle band where faces/subjects usually are
    const yWeight = y >= aH * 0.12 && y <= aH * 0.78 ? 1.35 : 0.7;
    for (let x = 0; x < aW; x++) {
      const i = y * aW + x;
      const p = i * 4;
      const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      luma[i] = lum;

      let energy = 0;
      if (x > 0) {
        energy += Math.abs(lum - luma[i - 1]) * 0.65;
      }
      if (prevLuma) {
        energy += Math.abs(lum - prevLuma[i]) * 1.4;
      }
      colWeights[x] += energy * yWeight;
    }
  }

  let totalWeight = 0;
  let weightedSum = 0;
  for (let x = 0; x < aW; x++) {
    // Gentle center prior so completely static shots stay gracefully centered
    const centerPrior = 1 - Math.abs(x / (aW - 1) - 0.5) * 0.35;
    const w = colWeights[x] * centerPrior;
    totalWeight += w;
    weightedSum += x * w;
  }

  if (totalWeight <= 1) {
    return { focalX: 0.5, luma };
  }

  const rawFocal = weightedSum / totalWeight / (aW - 1);
  // Keep within a tasteful range [0.15 .. 0.85]
  return { focalX: Math.max(0.15, Math.min(0.85, rawFocal)), luma };
}

/**
 * Converts any local 16:9 Landscape video file into a 9:16 Portrait video (720x1280)
 * preserving audio, with optional Smart Auto-Pan action tracking or manual focal framing.
 */
export async function convertLandscapeVideoToPortrait(
  options: ConvertVideoToPortraitOptions
): Promise<ExportResult> {
  const {
    file,
    mode,
    focalX = 0.5,
    getFocalX,
    introPortraitCoverUrl,
    introCoverDuration = 0,
    outroCoverStartSec = 0,
    previewCanvas,
    fullFramePreviewCanvas,
    signal,
    onProgress,
  } = options;

  const width = 720;
  const height = 1280;
  const { mimeType, extension } = pickBestVideoMimeType();

  onProgress?.({ phase: 'Video inlezen…', percent: 2, currentSec: 0, totalSec: 0 });

  let introCoverImg: HTMLImageElement | null = null;
  if (introPortraitCoverUrl && (introCoverDuration > 0.5 || outroCoverStartSec > 0)) {
    try {
      introCoverImg = await loadImage(introPortraitCoverUrl);
    } catch {
      introCoverImg = null;
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  await new Promise<void>((resolve, reject) => {
    const onReady = () => {
      cleanupReady();
      resolve();
    };
    const onErr = () => {
      cleanupReady();
      reject(new Error('Kon het gekozen videobestand niet openen.'));
    };
    const cleanupReady = () => {
      video.removeEventListener('loadeddata', onReady);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadeddata', onReady);
    video.addEventListener('error', onErr);
    video.load();
  });

  const totalSec = isFinite(video.duration) && video.duration > 0 ? video.duration : 10;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context niet beschikbaar.');

  // Tiny analysis canvas for Smart Auto-Pan (fast, ~0.2ms per frame)
  const aW = 64;
  const aH = 36;
  const analysisCanvas = document.createElement('canvas');
  analysisCanvas.width = aW;
  analysisCanvas.height = aH;
  const analysisCtx = analysisCanvas.getContext('2d', { willReadFrequently: true });

  // Capture audio from the source video via Web Audio API
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const sourceNode = audioCtx.createMediaElementSource(video);
  const destNode = audioCtx.createMediaStreamDestination();
  sourceNode.connect(destNode);

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...destNode.stream.getAudioTracks(),
  ]);

  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: 4_500_000,
    audioBitsPerSecond: 192_000,
  };
  if (mimeType) recorderOptions.mimeType = mimeType;

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let rafId = 0;
  let currentFocalX = mode === 'manual' ? focalX : 0.5;
  let prevLuma: Float32Array | null = null;
  let frameCounter = 0;

  const cleanup = () => {
    cancelAnimationFrame(rafId);
    video.pause();
    combinedStream.getTracks().forEach((t) => t.stop());
    audioCtx.close().catch(() => {});
    URL.revokeObjectURL(objectUrl);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    recorder.onerror = () => reject(new Error('Fout tijdens het converteren naar 9:16.'));
  });

  const onAbort = () => {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    cleanup();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const renderFrame = () => {
    if (signal?.aborted) return;

    if (mode === 'smart' && analysisCtx && frameCounter % 3 === 0) {
      const est = estimateSmartFocalX(analysisCtx, video, prevLuma, aW, aH);
      prevLuma = est.luma;
      // Smooth camera pan damping (never jittery)
      currentFocalX = currentFocalX + (est.focalX - currentFocalX) * 0.07;
    } else if (mode === 'center') {
      currentFocalX = 0.5;
    } else if (mode === 'manual') {
      const targetX = getFocalX ? getFocalX() : focalX;
      // Smooth cinematic pan toward the user's live slider/drag position
      currentFocalX = currentFocalX + (targetX - currentFocalX) * 0.18;
    }
    frameCounter++;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
    drawCoverFrame(ctx, video, width, height, currentFocalX, 0.45, 1);

    const nowSec = video.currentTime || 0;

    // If a dedicated 9:16 Portrait cover is provided, show it cleanly during the intro
    // (until first lyric) AND fade it back in during the final 4.5 seconds as a clean outro
    let activeCoverAlpha = 0;
    const effectiveOutroStart =
      outroCoverStartSec > 0
        ? outroCoverStartSec
        : totalSec > introCoverDuration + 10
          ? totalSec - 4.5
          : 0;
    if (introCoverImg) {
      if (introCoverDuration > 0.5 && nowSec < introCoverDuration + CROSSFADE_SECONDS) {
        activeCoverAlpha =
          nowSec <= introCoverDuration
            ? 1
            : Math.max(0, 1 - (nowSec - introCoverDuration) / CROSSFADE_SECONDS);
      } else if (effectiveOutroStart > 0 && nowSec >= effectiveOutroStart) {
        activeCoverAlpha = Math.min(1, (nowSec - effectiveOutroStart) / CROSSFADE_SECONDS);
      }
      if (activeCoverAlpha > 0) {
        ctx.save();
        ctx.globalAlpha = activeCoverAlpha;
        drawCoverFrame(ctx, introCoverImg, width, height, 0.5, 0.5, 1);
        ctx.restore();
      }
    }

    if (previewCanvas) {
      const pCtx = previewCanvas.getContext('2d');
      if (pCtx) {
        pCtx.drawImage(canvas, 0, 0, previewCanvas.width, previewCanvas.height);
      }
    }

    // Draw full 16:9 overview with dimmed outer regions + bright golden 9:16 active window
    if (fullFramePreviewCanvas) {
      const fCtx = fullFramePreviewCanvas.getContext('2d');
      if (fCtx) {
        const fw = fullFramePreviewCanvas.width;
        const fh = fullFramePreviewCanvas.height;
        fCtx.fillStyle = '#000000';
        fCtx.fillRect(0, 0, fw, fh);

        // Full 16:9 frame dimmed
        fCtx.save();
        fCtx.globalAlpha = 0.38;
        fCtx.drawImage(video, 0, 0, fw, fh);
        fCtx.restore();

        // Compute the 9:16 window inside the 16:9 preview
        const winW = fh * (9 / 16);
        const clampedX = Math.max(0, Math.min(1, currentFocalX));
        const winX = (fw - winW) * clampedX;

        // Draw the active 9:16 output (including intro/outro portrait cover!) at 100% brightness
        fCtx.drawImage(canvas, 0, 0, width, height, winX, 0, winW, fh);

        // Crisp golden frame around the active 9:16 window
        fCtx.save();
        fCtx.strokeStyle = '#d4af37';
        fCtx.lineWidth = 2.5;
        fCtx.strokeRect(winX + 1, 1, winW - 2, fh - 2);
        fCtx.restore();
      }
    }

    const pct = Math.min(99, 5 + Math.round((nowSec / totalSec) * 94));
    onProgress?.({
      phase: mode === 'smart' ? 'Slimme 9:16 uitsnede renderen…' : '9:16 Portrait renderen…',
      percent: pct,
      currentSec: nowSec,
      totalSec,
    });

    if (!video.ended && !video.paused) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  try {
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }

    if (extension === 'mp4') {
      recorder.start();
    } else {
      recorder.start(250);
    }
    video.currentTime = 0;
    await video.play();
    rafId = requestAnimationFrame(renderFrame);

    await new Promise<void>((resolve, reject) => {
      const onEnded = () => {
        video.removeEventListener('ended', onEnded);
        resolve();
      };
      const onVideoAbort = () => {
        video.removeEventListener('ended', onEnded);
        reject(new Error('Conversie geannuleerd.'));
      };
      video.addEventListener('ended', onEnded);
      signal?.addEventListener('abort', onVideoAbort, { once: true });
    });

    await new Promise((r) => setTimeout(r, 250));
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    let blob = await stopPromise;
    if (extension === 'mp4') {
      blob = await remuxMp4Faststart(blob, (phase) =>
        onProgress?.({ phase, percent: 99, currentSec: totalSec, totalSec })
      );
    }
    onProgress?.({ phase: 'Klaar!', percent: 100, currentSec: totalSec, totalSec });

    const baseName = file.name.replace(/\.[^.]+$/, '');
    return {
      blob,
      filename: `${sanitizeFileName(baseName)} (9x16 Portrait).${extension}`,
      mimeType: mimeType || 'video/webm',
      extension,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    cleanup();
  }
}

export interface CropSteadyClipOptions {
  sourceUrl: string;
  focalX: number; // 0 = far left, 0.5 = center, 1 = far right
  baseName?: string;
  signal?: AbortSignal;
  onProgress?: (progress: {
    phase: string;
    percent: number;
    currentSec: number;
    totalSec: number;
  }) => void;
}

/**
 * Extracts a 100% steady 9:16 (720x1280) silent portrait clip from a 16:9 landscape clip
 * at a fixed horizontal focal position (focalX in [0..1]).
 */
export async function cropSteadyClipToPortrait(
  options: CropSteadyClipOptions
): Promise<ExportResult> {
  const {
    sourceUrl,
    focalX,
    baseName = 'portrait_clip',
    signal,
    onProgress,
  } = options;

  const width = 720;
  const height = 1280;
  const { mimeType, extension } = pickBestVideoMimeType();

  onProgress?.({ phase: '16:9 clip laden…', percent: 3, currentSec: 0, totalSec: 0 });

  // Buffer remote URL into a local Blob URL so canvas capture never taints or stalls on network
  let createdBlobUrl: string | null = null;
  let videoSrc = sourceUrl;
  if (!sourceUrl.startsWith('blob:')) {
    const res = await fetch(sourceUrl, { signal });
    if (!res.ok) throw new Error(`Kon 16:9 video niet laden (HTTP ${res.status}).`);
    const srcBlob = await res.blob();
    createdBlobUrl = URL.createObjectURL(srcBlob);
    videoSrc = createdBlobUrl;
  }

  const video = document.createElement('video');
  video.src = videoSrc;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  // Mount invisibly in DOM so Chromium/Edge/Safari never throttle offscreen video decoding after ~1s
  video.style.position = 'fixed';
  video.style.left = '-9999px';
  video.style.top = '0';
  video.style.width = '2px';
  video.style.height = '2px';
  video.style.opacity = '0.001';
  video.style.pointerEvents = 'none';
  document.body.appendChild(video);

  const removeHiddenVideo = () => {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {}
    if (video.parentNode) {
      video.parentNode.removeChild(video);
    }
  };

  try {
    await new Promise<void>((resolve, reject) => {
      const onReady = () => {
        if (video.readyState >= 2 && isFinite(video.duration) && video.duration > 0) {
          cleanupMeta();
          resolve();
        }
      };
      const onErr = () => {
        cleanupMeta();
        reject(new Error('Kon 16:9 videobestand niet openen.'));
      };
      const cleanupMeta = () => {
        video.removeEventListener('canplaythrough', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('error', onErr);
      };
      video.addEventListener('canplaythrough', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('error', onErr);
      video.load();
    });
  } catch (err) {
    removeHiddenVideo();
    if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    throw err;
  }

  if (signal?.aborted) {
    removeHiddenVideo();
    if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    throw new Error('Uitsnijden geannuleerd.');
  }

  const totalSec = isFinite(video.duration) && video.duration > 0 ? video.duration : 5;
  const vw = video.videoWidth || 1280;
  const vh = video.videoHeight || 720;
  const targetAspect = width / height; // 9/16

  // Compute exact 9:16 source rectangle inside the 16:9 video frame
  let srcW: number;
  let srcH: number;
  let srcX: number;
  let srcY: number;

  if (vw / vh >= targetAspect) {
    srcH = vh;
    srcW = Math.min(vw, Math.round(vh * targetAspect));
    const maxOffset = Math.max(0, vw - srcW);
    srcX = Math.round(maxOffset * Math.max(0, Math.min(1, focalX)));
    srcY = 0;
  } else {
    srcW = vw;
    srcH = Math.min(vh, Math.round(vw / targetAspect));
    srcX = 0;
    srcY = Math.round((vh - srcH) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    removeHiddenVideo();
    if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    throw new Error('Canvas 2D context niet beschikbaar.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const canvasStream = canvas.captureStream(30);
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: 5_500_000,
  };
  if (mimeType) recorderOptions.mimeType = mimeType;

  const recorder = new MediaRecorder(canvasStream, recorderOptions);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  let rafId = 0;
  let intervalId: number | null = null;
  let recordingDone = false;

  const cleanup = () => {
    recordingDone = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
    removeHiddenVideo();
    canvasStream.getTracks().forEach((t) => t.stop());
    if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    recorder.onerror = () => reject(new Error('Fout tijdens het opnemen van de 9:16 uitsnede.'));
  });

  const onAbort = () => {
    recordingDone = true;
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {}
    }
    cleanup();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  const drawCurrentFrame = () => {
    if (signal?.aborted || recordingDone) return;
    if (video.readyState >= 2) {
      ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, width, height);
    }
    const nowSec = Math.min(totalSec, video.currentTime || 0);
    const pct = Math.min(98, 5 + Math.round((nowSec / Math.max(0.1, totalSec)) * 93));
    onProgress?.({
      phase: 'Steady 9:16 clip uitsnijden…',
      percent: pct,
      currentSec: nowSec,
      totalSec,
    });
  };

  const rafLoop = () => {
    if (signal?.aborted || recordingDone) return;
    drawCurrentFrame();
    rafId = requestAnimationFrame(rafLoop);
  };

  try {
    // Seek to 0 and draw first frame before starting recorder so frame 0 is never black
    video.currentTime = 0;
    await new Promise<void>((r) => {
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        r();
      };
      video.addEventListener('seeked', onSeeked);
      setTimeout(r, 200);
    });
    if (video.readyState >= 2) {
      ctx.drawImage(video, srcX, srcY, srcW, srcH, 0, 0, width, height);
    }

    if (extension === 'mp4') {
      recorder.start();
    } else {
      recorder.start(200);
    }
    await video.play();

    // Drive frames continuously via both rAF and 30fps interval so Chromium never stops capturing
    rafId = requestAnimationFrame(rafLoop);
    intervalId = window.setInterval(drawCurrentFrame, 33);

    // Wait until the FULL duration of the 16:9 video has actually played to the end
    await new Promise<void>((resolve, reject) => {
      let finished = false;
      const done = () => {
        if (finished) return;
        finished = true;
        video.removeEventListener('ended', onEnded);
        video.removeEventListener('timeupdate', onTimeUpdate);
        window.clearTimeout(safetyTimer);
        resolve();
      };
      const onEnded = () => {
        // Draw final frame before finishing
        drawCurrentFrame();
        done();
      };
      const onTimeUpdate = () => {
        if (video.ended || (totalSec > 0.3 && video.currentTime >= totalSec - 0.04)) {
          drawCurrentFrame();
          done();
        }
      };
      const onVideoAbort = () => {
        if (finished) return;
        finished = true;
        video.removeEventListener('ended', onEnded);
        video.removeEventListener('timeupdate', onTimeUpdate);
        window.clearTimeout(safetyTimer);
        reject(new Error('Uitsnijden geannuleerd.'));
      };
      const safetyTimer = window.setTimeout(() => {
        drawCurrentFrame();
        done();
      }, Math.max(8000, Math.round((totalSec + 6) * 1000)));

      video.addEventListener('ended', onEnded);
      video.addEventListener('timeupdate', onTimeUpdate);
      signal?.addEventListener('abort', onVideoAbort, { once: true });
    });

    // Keep drawing final frame briefly so MediaRecorder flushes the tail cleanly
    await new Promise((r) => setTimeout(r, 250));
    recordingDone = true;
    if (recorder.state === 'recording') {
      try {
        recorder.requestData();
      } catch {}
    }
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }

    const blob = await stopPromise;
    onProgress?.({ phase: 'Uploaden naar Portrait-slot…', percent: 99, currentSec: totalSec, totalSec });

    return {
      blob,
      filename: `${sanitizeFileName(baseName)}_portrait.${extension}`,
      mimeType: mimeType || 'video/webm',
      extension,
    };
  } finally {
    signal?.removeEventListener('abort', onAbort);
    cleanup();
  }
}
