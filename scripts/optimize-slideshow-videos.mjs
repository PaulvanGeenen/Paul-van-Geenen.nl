import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import dotenv from 'dotenv';
import SftpClient from 'ssh2-sftp-client';

const envLocalPath = path.join(process.cwd(), '.env.local');
if (fs.existsSync(envLocalPath)) {
  dotenv.config({ path: envLocalPath });
} else {
  dotenv.config();
}

const SFTP_CONFIG = {
  host: process.env.TRANSIP_SFTP_HOST || 'paulw6.ssh.transip.me',
  port: parseInt(process.env.TRANSIP_SFTP_PORT || '22', 10),
  username: process.env.TRANSIP_SFTP_USER || 'paulvangeenennl',
  password: process.env.TRANSIP_SFTP_PASS,
};

const REMOTE_ROOT = '/data/sites/web/paulvangeenennl/www';
const MANIFEST_PATH = path.join(process.cwd(), 'scripts', '.optimized-slideshow-videos.json');

function resolveFfmpegPath() {
  // 1. Try system PATH ffmpeg
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return 'ffmpeg';
  } catch {}

  // 2. Try Python imageio_ffmpeg (bundled standalone ffmpeg binary)
  const pythonCandidates = [
    'C:\\Users\\Gebruiker\\AppData\\Local\\Python\\bin\\python.exe',
    'python',
    'python3',
  ];
  for (const py of pythonCandidates) {
    try {
      const out = execFileSync(py, ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (out && fs.existsSync(out)) return out;
    } catch {}
  }
  return null;
}

function loadManifest() {
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
    }
  } catch {}
  return {};
}

function saveManifest(data) {
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(data, null, 2));
}

function collectSlideshowVideos(musicRoot) {
  const results = [];
  if (!fs.existsSync(musicRoot)) return results;

  for (const trackFolder of fs.readdirSync(musicRoot)) {
    const slideshowRoot = path.join(musicRoot, trackFolder, 'slideshow');
    if (!fs.existsSync(slideshowRoot) || !fs.statSync(slideshowRoot).isDirectory()) continue;

    for (const orientation of ['portrait', 'landscape']) {
      const orientDir = path.join(slideshowRoot, orientation);
      if (!fs.existsSync(orientDir) || !fs.statSync(orientDir).isDirectory()) continue;

      for (const file of fs.readdirSync(orientDir)) {
        const ext = path.extname(file).toLowerCase();
        if (!['.mp4', '.mov', '.m4v', '.webm'].includes(ext)) continue;
        results.push({
          trackFolder,
          orientation,
          file,
          ext,
          localPath: path.join(orientDir, file),
          relKey: `${trackFolder}/slideshow/${orientation}/${file}`,
        });
      }
    }
  }
  return results;
}

/**
 * Compresses any unoptimized slideshow videos (audio stripped, H.264 CRF 23, +faststart, max 1080p)
 * and uploads updated files back to TransIP if uploadToLive=true.
 */
export async function optimizeSlideshowVideos(uploadToLive = true) {
  const ffmpegExe = resolveFfmpegPath();
  if (!ffmpegExe) {
    console.warn('⚠️ ffmpeg niet gevonden — video-optimalisatie overgeslagen.');
    return { optimizedCount: 0, savedBytes: 0 };
  }

  const musicRoot = path.join(process.cwd(), 'public', '@music');
  const videos = collectSlideshowVideos(musicRoot);
  if (videos.length === 0) {
    return { optimizedCount: 0, savedBytes: 0 };
  }

  const manifest = loadManifest();
  const toProcess = videos.filter((v) => {
    const stat = fs.statSync(v.localPath);
    return manifest[v.relKey] !== stat.size;
  });

  if (toProcess.length === 0) {
    console.log(`✅ Alle ${videos.length} slideshow-video's zijn al geoptimaliseerd.`);
    return { optimizedCount: 0, savedBytes: 0 };
  }

  console.log(`🎬 ${toProcess.length} slideshow-video('s) optimaliseren (audio strippen, H.264 CRF 23, +faststart)...`);

  const optimizedFiles = [];
  let totalSaved = 0;

  for (const v of toProcess) {
    const beforeSize = fs.statSync(v.localPath).size;
    const tmpOut = `${v.localPath}.opt.mp4`;
    // Force exact 16:9 (landscape) or 9:16 (portrait) cover-crop so videos never show pillarbox/letterbox bars
    const vfFilter =
      v.orientation === 'portrait'
        ? "scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920"
        : "scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720";

    try {
      execFileSync(
        ffmpegExe,
        [
          '-y',
          '-i',
          v.localPath,
          '-an',
          '-c:v',
          'libx264',
          '-crf',
          '23',
          '-preset',
          'medium',
          '-pix_fmt',
          'yuv420p',
          '-vf',
          vfFilter,
          '-movflags',
          '+faststart',
          tmpOut,
        ],
        { stdio: 'ignore' }
      );

      const afterSize = fs.statSync(tmpOut).size;
      fs.renameSync(tmpOut, v.localPath);
      manifest[v.relKey] = afterSize;
      totalSaved += Math.max(0, beforeSize - afterSize);
      optimizedFiles.push({ ...v, beforeSize, afterSize });

      const pct = beforeSize > 0 ? Math.round(((beforeSize - afterSize) / beforeSize) * 100) : 0;
      console.log(
        `  ✔ ${v.relKey}: ${(beforeSize / 1048576).toFixed(2)} MB → ${(afterSize / 1048576).toFixed(2)} MB (${pct >= 0 ? `-${pct}%` : `+${Math.abs(pct)}%`}, +faststart)`
      );
    } catch (err) {
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
      console.warn(`  ⚠️ Kon ${v.relKey} niet optimaliseren:`, err.message);
    }
  }

  saveManifest(manifest);

  if (uploadToLive && optimizedFiles.length > 0 && SFTP_CONFIG.password) {
    const sftp = new SftpClient();
    try {
      await sftp.connect(SFTP_CONFIG);
      for (const item of optimizedFiles) {
        const remotePath = `${REMOTE_ROOT}/@music/${item.relKey}`;
        await sftp.fastPut(item.localPath, remotePath);
        console.log(`  ☁️ Geoptimaliseerde video live geüpload: @music/${item.relKey}`);
      }
    } finally {
      await sftp.end();
    }
  }

  return { optimizedCount: optimizedFiles.length, savedBytes: totalSaved };
}

if (process.argv[1]?.endsWith('optimize-slideshow-videos.mjs')) {
  optimizeSlideshowVideos(true).then((res) => {
    console.log(
      `\n🎉 Klaar! ${res.optimizedCount} video('s) geoptimaliseerd (${(res.savedBytes / 1048576).toFixed(2)} MB bespaard).`
    );
  });
}
