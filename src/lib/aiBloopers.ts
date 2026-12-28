export interface AiBlooperItem {
  id: number;
  filename: string;
  url: string;
  likes?: number;
  created_at?: string;
}

export interface AiBlooperAudioTrack {
  id: number;
  filename: string;
  title: string;
  url: string;
  sort_order: number;
  created_at?: string;
}

const API_URLS = [
  '/api/ai_bloopers.php',
  'https://paulvangeenen.nl/api/ai_bloopers.php',
];

export async function fetchAiBloopers(): Promise<AiBlooperItem[]> {
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?action=list`);
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.success && Array.isArray(json.items)) {
        return json.items;
      }
    } catch {}
  }
  return [];
}

/**
 * Verkleint zeer grote afbeeldingen (>1800px of >2.5MB) optioneel client-side naar JPEG
 * zodat bulk-uploads van tientallen beelden razendsnel gaan.
 */
async function optimizeImageForUpload(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') {
    return file;
  }
  if (file.size <= 1.5 * 1024 * 1024) {
    return file;
  }

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxDim = 1800;
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = maxDim / Math.max(width, height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
          } else {
            const base = file.name.replace(/\.[^/.]+$/, '');
            resolve(new File([blob], `${base}.jpg`, { type: 'image/jpeg' }));
          }
        },
        'image/jpeg',
        0.88
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export async function uploadAiBlooperFiles(
  files: File[],
  onProgress?: (done: number, total: number) => void
): Promise<{ uploaded: AiBlooperItem[]; errors: string[] }> {
  const uploaded: AiBlooperItem[] = [];
  const errors: string[] = [];
  const total = files.length;

  // Upload in batches van 5 zodat server-limieten (max_file_uploads / post_max_size) nooit worden overschreden
  const batchSize = 5;
  let processed = 0;

  for (let i = 0; i < files.length; i += batchSize) {
    const batch = files.slice(i, i + batchSize);
    const optimized = await Promise.all(batch.map(optimizeImageForUpload));

    const formData = new FormData();
    optimized.forEach((f) => formData.append('images[]', f));

    let batchSuccess = false;
    for (const base of API_URLS) {
      try {
        const res = await fetch(`${base}?action=upload`, {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) continue;
        const json = await res.json();
        if (Array.isArray(json?.items)) {
          uploaded.push(...json.items);
        }
        if (Array.isArray(json?.errors)) {
          errors.push(...json.errors);
        }
        batchSuccess = true;
        break;
      } catch {}
    }

    if (!batchSuccess) {
      errors.push(`Batch ${Math.floor(i / batchSize) + 1} kon niet worden geüpload.`);
    }

    processed += batch.length;
    onProgress?.(Math.min(processed, total), total);
  }

  return { uploaded, errors };
}

export async function deleteAiBloopers(ids: number[]): Promise<boolean> {
  if (ids.length === 0) return true;
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?action=delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.success) return true;
    } catch {}
  }
  return false;
}

const LAST_SEEN_AT_KEY = 'pv_ai_bloopers_last_seen_at';
const LAST_SEEN_ID_KEY = 'pv_ai_bloopers_last_seen_id';
const LIKED_IDS_KEY = 'pv_ai_bloopers_liked_ids';

export function getLikedAiBlooperIds(): Set<number> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(LIKED_IDS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map((n) => Number(n)).filter((n) => n > 0)) : new Set();
  } catch {
    return new Set();
  }
}

export async function toggleAiBlooperLike(
  id: number
): Promise<{ liked: boolean; likes: number | null }> {
  const likedSet = getLikedAiBlooperIds();
  const wasLiked = likedSet.has(id);
  const nextLiked = !wasLiked;

  if (nextLiked) likedSet.add(id);
  else likedSet.delete(id);

  try {
    localStorage.setItem(LIKED_IDS_KEY, JSON.stringify(Array.from(likedSet)));
  } catch {}

  const delta = nextLiked ? 1 : -1;
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?action=like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, delta }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.success && typeof json.likes === 'number') {
        return { liked: nextLiked, likes: json.likes };
      }
    } catch {}
  }
  return { liked: nextLiked, likes: null };
}

function parseItemMs(createdAt?: string): number {
  if (!createdAt) return 0;
  const normalized = createdAt.includes('T') ? createdAt : createdAt.replace(' ', 'T');
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Berekent hoeveel nieuwe afbeeldingen er zijn bijgekomen sinds het laatste bezoek.
 * Bij een allereerste bezoek slaat hij direct het huidige moment op zodat vanaf het
 * volgende bezoek nieuwe uploads als notificatie verschijnen.
 */
export function getNewAiBloopersCount(items: AiBlooperItem[]): number {
  if (typeof window === 'undefined' || items.length === 0) return 0;
  try {
    const savedAt = localStorage.getItem(LAST_SEEN_AT_KEY);
    const savedId = Number(localStorage.getItem(LAST_SEEN_ID_KEY) || '0');
    if (!savedAt && !savedId) {
      markAiBloopersSeen(items);
      return 0;
    }
    const savedMs = savedAt ? Number(savedAt) : 0;
    return items.filter((it) => {
      if (savedId > 0 && it.id > savedId) return true;
      const itemMs = parseItemMs(it.created_at);
      return savedMs > 0 && itemMs > savedMs;
    }).length;
  } catch {
    return 0;
  }
}

export function markAiBloopersSeen(items: AiBlooperItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const maxId = items.reduce((max, it) => Math.max(max, Number(it.id) || 0), 0);
    const maxItemMs = items.reduce((max, it) => Math.max(max, parseItemMs(it.created_at)), 0);
    const nowMs = Math.max(Date.now(), maxItemMs);
    localStorage.setItem(LAST_SEEN_AT_KEY, String(nowMs));
    if (maxId > 0) {
      localStorage.setItem(LAST_SEEN_ID_KEY, String(maxId));
    }
  } catch {}
}

export async function fetchAiBlooperAudio(): Promise<AiBlooperAudioTrack[]> {
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?action=audio_list`);
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.success && Array.isArray(json.tracks)) {
        return json.tracks;
      }
    } catch {}
  }
  return [];
}

export async function uploadAiBlooperAudio(
  files: File[]
): Promise<{ tracks: AiBlooperAudioTrack[]; errors: string[] }> {
  const uploaded: AiBlooperAudioTrack[] = [];
  const errors: string[] = [];

  for (const file of files) {
    const formData = new FormData();
    formData.append('audios[]', file);
    let ok = false;
    for (const base of API_URLS) {
      try {
        const res = await fetch(`${base}?action=audio_upload`, {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) continue;
        const json = await res.json();
        if (Array.isArray(json?.tracks)) uploaded.push(...json.tracks);
        if (Array.isArray(json?.errors)) errors.push(...json.errors);
        ok = true;
        break;
      } catch {}
    }
    if (!ok) {
      errors.push(`${file.name}: upload mislukt`);
    }
  }
  return { tracks: uploaded, errors };
}

export async function reorderAiBlooperAudio(ids: number[]): Promise<boolean> {
  if (ids.length === 0) return true;
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?action=audio_reorder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.success) return true;
    } catch {}
  }
  return false;
}

export async function deleteAiBlooperAudio(id: number): Promise<boolean> {
  for (const base of API_URLS) {
    try {
      const res = await fetch(`${base}?action=audio_delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) continue;
      const json = await res.json();
      if (json?.success) return true;
    } catch {}
  }
  return false;
}
