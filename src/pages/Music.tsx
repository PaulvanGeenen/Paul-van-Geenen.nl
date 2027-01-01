import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Play, Pause, SkipForward, SkipBack, Volume1, Volume2, VolumeX,
  Smartphone, Monitor, List, Music as MusicIcon, BookOpen,
  MessageCircle, Video, RotateCw, X, Sparkles, ChevronRight, ChevronLeft,
  Maximize2, Minimize2, Check, ArrowLeft, Repeat, Repeat1, FlaskConical,
  Share2, Copy, ThumbsUp, ThumbsDown, Subtitles, Languages, Disc3, Layers,
  Music2, Headphones, Film, Type, SlidersHorizontal, Home, Lock, LockOpen, KeyRound, Clock
} from 'lucide-react';
import { useAudio } from '../context/AudioContext';
import { homeSoundtrack } from '../lib/homeSoundtrack';
import { christmasAlbumPlayer } from '../lib/christmasAlbumPlayer';
import { IvoryHeartPendant } from '../components/ui/IvoryHeartPendant';
import { isOwnAnalyticsIgnored, getUserGeoLocation, getSubtitlePreferences, setSubtitlePreferences, recordMusicPlay, updateMusicPlay, recordMusicRating, SubtitleSize } from '../lib/analytics';
import { EqualizerModal } from '../components/EqualizerModal';
import { TrackSlideshowLayer, SlideshowMediaItem } from '../components/TrackSlideshowLayer';
import { CrossfadeLoopVideo } from '../components/CrossfadeLoopVideo';
import { getEqualizerPreferences, equalizerEngine, EqualizerPreferences } from '../lib/equalizer';
import {
  isLockSystemEnabled,
  setLockSystemEnabled,
  isTrackUnlocked,
  isAlbumLocksEnabled,
  isVisitorPreviewUrl,
  isBook24hGuidActive,
  getBook24hGuidRemainingMs,
  isBookUnlimitedGuidActive,
  applyBookGuidCode,
  unlockTrack,
  resetUnlockedTracks,
  playLockRattleSound,
  playLockUnlockSound
} from '../lib/trackLocks';
import { requestScreenWakeLock, releaseScreenWakeLock } from '../lib/wakeLock';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import {
  MusicLanguage,
  detectMusicLanguageFromCountry,
  getInitialMusicLanguage,
  getStoredMusicLanguage,
  setStoredMusicLanguage,
  musicTranslations,
  isCountryNetherlands,
  isCountryNlOrBe
} from '../lib/musicTranslations';

// Herkent nummers van het kerstalbum uitsluitend op albumtitel of mapnaam (136..142 als voorvoegsel van de map).
// LET OP: niet op track-id matchen; database-id's 136..142 horen bij andere boeken/albums.
const isChristmasAlbumTrack = (tr?: { album?: string; folderName?: string } | null): boolean => {
  if (!tr) return false;
  if ((tr.album || '').toLowerCase().includes('echoes of christmas')) return true;
  return /^(136|137|138|139|140|141|142)\s/.test((tr.folderName || '').trim());
};
import logoHeader from '../assets/logo.jpg';

interface Track {
  id: string;
  order: string;
  albumOrder?: number | string;
  title: string;
  album?: string;
  albumId?: number;
  folderName: string;
  alwaysUnlocked?: boolean;
  always_unlocked?: number | boolean;
  mp3?: string;
  introWav?: string;
  outroWav?: string;
  backgroundAudio?: string;
  audiobook?: string;
  audiobooks?: {
    NL?: string;
    EN?: string;
    ES?: string;
    GB?: string;
  };
  podcast?: string;
  podcasts?: {
    NL?: string;
    EN?: string;
    ES?: string;
    GB?: string;
  };
  reflection?: string;
  coverJpg?: string;
  portraitJpg?: string;
  landscapeJpg?: string;
  thumbnailJpg?: string;
  barcodePng?: string;
  videoMov?: string;
  videoPortrait?: string;
  videoLandscape?: string;
  subtitles?: {
    GB?: string;
    NL?: string;
    ES?: string;
    [lang: string]: string | undefined;
  };
  isHidden?: boolean;
  is_hidden?: number | boolean;
}

interface Album {
  id: string;
  title: string;
  artist?: string;
  cover?: string;
  description?: string;
  year?: string;
  order?: number | string;
  locksEnabled?: boolean;
  locks_enabled?: number | boolean;
  adminLocksEnabled?: boolean;
  admin_locks_enabled?: number | boolean;
  isHidden?: boolean;
  is_hidden?: number | boolean;
  guid24h?: string | null;
  guid_24h?: string | null;
  guidUnlimited?: string | null;
  guid_unlimited?: string | null;
  freeTrack1?: string | null;
  free_track_1?: string | null;
  freeTrack2?: string | null;
  free_track_2?: string | null;
}

interface SubtitleCue {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
}

// Crisp cross-platform SVG Flag components (Render flawlessly on Windows, Mac, iPad, iPhone, Android)
const UkFlag = ({ className = "w-5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 60 30" className={`${className} rounded-[2px] shadow-sm shrink-0 inline-block overflow-hidden`} aria-hidden="true">
    <clipPath id="uk-flag-clip">
      <path d="M0,0 v30 h60 v-30 z"/>
    </clipPath>
    <path d="M0,0 v30 h60 v-30 z" fill="#012169"/>
    <path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" strokeWidth="6"/>
    <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="4" clipPath="url(#uk-flag-clip)"/>
    <path d="M30,0 v30 M0,15 h60" stroke="#fff" strokeWidth="10"/>
    <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6"/>
  </svg>
);

const NlFlag = ({ className = "w-5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 9 6" className={`${className} rounded-[2px] shadow-sm shrink-0 inline-block overflow-hidden`} aria-hidden="true">
    <rect fill="#AE1C28" width="9" height="2" y="0"/>
    <rect fill="#FFFFFF" width="9" height="2" y="2"/>
    <rect fill="#21468B" width="9" height="2" y="4"/>
  </svg>
);

const EsFlag = ({ className = "w-5 h-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 9 6" className={`${className} rounded-[2px] shadow-sm shrink-0 inline-block overflow-hidden`} aria-hidden="true">
    <rect fill="#AA151B" width="9" height="1.5" y="0"/>
    <rect fill="#F1BF00" width="9" height="3" y="1.5"/>
    <rect fill="#AA151B" width="9" height="1.5" y="4.5"/>
  </svg>
);

interface LanguageSelectorProps {
  lang: MusicLanguage;
  onSelect: (lang: MusicLanguage) => void;
  size?: 'sm' | 'md';
  onAction?: () => void;
}

const LanguageSelector = ({
  lang,
  onSelect,
  size = 'sm',
  onAction,
}: LanguageSelectorProps) => {
  if (size === 'md') {
    return (
      <div
        className="inline-flex items-center p-1 rounded-xl bg-white/10 border border-white/15 backdrop-blur-md shadow-md gap-1 shrink-0"
        role="group"
        aria-label="Taalkeuze / Language Selection"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAction?.();
            onSelect('nl');
          }}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            lang === 'nl'
              ? 'bg-earth-gold text-black shadow-md font-extrabold ring-1 ring-earth-gold'
              : 'text-white/60 hover:text-white hover:bg-white/10 opacity-60 hover:opacity-100'
          }`}
          title="Nederlands"
        >
          <NlFlag className="w-4 h-3" />
          <span>Nederlands</span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAction?.();
            onSelect('en');
          }}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            lang === 'en'
              ? 'bg-earth-gold text-black shadow-md font-extrabold ring-1 ring-earth-gold'
              : 'text-white/60 hover:text-white hover:bg-white/10 opacity-60 hover:opacity-100'
          }`}
          title="English"
        >
          <UkFlag className="w-4 h-3" />
          <span>English</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="inline-flex items-center p-0.5 rounded-full border border-white/15 bg-black/50 backdrop-blur-md shadow-sm gap-0.5 shrink-0"
      role="group"
      aria-label="Taalkeuze / Language Selection"
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAction?.();
          onSelect('nl');
        }}
        className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
          lang === 'nl'
            ? 'bg-earth-gold text-black shadow-xs font-black ring-1 ring-earth-gold'
            : 'text-white/60 hover:text-white hover:bg-white/10 opacity-50 hover:opacity-90'
        }`}
        title="Nederlands"
      >
        <NlFlag className="w-3.5 h-2.5" />
        <span className="font-mono text-[9px] leading-none">NL</span>
      </button>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onAction?.();
          onSelect('en');
        }}
        className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-all cursor-pointer ${
          lang === 'en'
            ? 'bg-earth-gold text-black shadow-xs font-black ring-1 ring-earth-gold'
            : 'text-white/60 hover:text-white hover:bg-white/10 opacity-50 hover:opacity-90'
        }`}
        title="English"
      >
        <UkFlag className="w-3.5 h-2.5" />
        <span className="font-mono text-[9px] leading-none">EN</span>
      </button>
    </div>
  );
};

function parseSRTTime(timeStr: string): number {
  const parts = timeStr.trim().replace(',', '.').split(':');
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]);
    const minutes = parseFloat(parts[1]);
    const seconds = parseFloat(parts[2]);
    return hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 2) {
    const minutes = parseFloat(parts[0]);
    const seconds = parseFloat(parts[1]);
    return minutes * 60 + seconds;
  }
  return 0;
}

function parseSRT(data: string): SubtitleCue[] {
  const cues: SubtitleCue[] = [];
  const cleanData = data.replace(/^\uFEFF/, '');
  const normalized = cleanData.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\s*\n/);

  let cueId = 1;
  for (const block of blocks) {
    const lines = block.trim().split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    let timeLineIdx = 0;
    if (!lines[0].includes('-->') && lines.length >= 2) {
      timeLineIdx = 1;
    }

    const timeLine = lines[timeLineIdx];
    if (!timeLine || !timeLine.includes('-->')) continue;

    const [startStr, endStr] = timeLine.split('-->');
    const startTime = parseSRTTime(startStr);
    const endTime = parseSRTTime(endStr);
    const textLines = lines.slice(timeLineIdx + 1);
    const text = textLines.join('\n');

    if (text && endTime > startTime) {
      cues.push({ id: cueId++, startTime, endTime, text });
    }
  }

  // Bridge micro-gaps between consecutive cues (<= 350ms) to eliminate flickering/blinking between lines
  for (let i = 0; i < cues.length - 1; i++) {
    const current = cues[i];
    const next = cues[i + 1];
    const gap = next.startTime - current.endTime;
    if (gap > 0 && gap <= 0.35) {
      current.endTime = next.startTime;
    }
  }

  return cues;
}

interface MusicResponse {
  startupPortrait: string;
  startupLandscape: string;
  startupPortraitMov?: string;
  startupLandscapeMov?: string;
  startupAudio?: string;
  albums?: Album[];
  tracks: Track[];
}

export const sanitizeMediaUrl = (url?: string): string | undefined => {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url
    .trim()
    .replace(/^https?:\/\/(www\.)?(paulvangeenen|lionbooks)\.nl/i, '')
    .replace(/%40/gi, '@');
  if (!trimmed) return undefined;
  try {
    return encodeURI(decodeURI(trimmed));
  } catch (e) {
    return encodeURI(trimmed);
  }
};

export const sanitizeCoverImageUrl = (url?: string): string | undefined => {
  const sanitized = sanitizeMediaUrl(url);
  if (!sanitized) return undefined;
  const cleanPath = sanitized.split('?')[0].split('#')[0].toLowerCase();
  if (cleanPath.endsWith('.png')) return undefined;
  return sanitized;
};

export const getTrackCoverCandidates = (
  t?: Partial<Track> | null,
  orient: 'portrait' | 'landscape' = 'portrait'
): string[] => {
  const raw = [
    getTrackCoverJpg(t),
    orient === 'landscape' ? sanitizeCoverImageUrl(t?.landscapeJpg) : sanitizeCoverImageUrl(t?.portraitJpg),
    sanitizeCoverImageUrl(t?.portraitJpg),
    sanitizeCoverImageUrl(t?.landscapeJpg),
    sanitizeCoverImageUrl(t?.thumbnailJpg),
    '/@music/_albums/De%20Geboorte%20van%20de%20Leeuw%20Album.jpg',
  ].filter(Boolean) as string[];
  return Array.from(new Set(raw));
};

export const getTrackCoverJpg = (t?: Partial<Track> | null): string | undefined => {
  if (!t) return undefined;
  const cleanCover = sanitizeCoverImageUrl(t.coverJpg);
  if (cleanCover) {
    return cleanCover;
  }
  if (t.mp3 && typeof t.mp3 === 'string') {
    const clean = t.mp3.trim().split('?')[0];
    if (clean.toLowerCase().endsWith('.mp3')) {
      const derived = clean.substring(0, clean.length - 4) + '.jpg';
      return sanitizeMediaUrl(derived) || derived;
    }
  }
  return sanitizeCoverImageUrl(t.portraitJpg) || sanitizeCoverImageUrl(t.thumbnailJpg);
};

export const normalizeTrack = (t: Track): Track => {
  const normSubtitles: Record<string, string> = {};
  if (t.subtitles) {
    Object.entries(t.subtitles).forEach(([k, v]) => {
      const s = sanitizeMediaUrl(v);
      if (s) normSubtitles[k] = s;
    });
  }

  const mp3Url = sanitizeMediaUrl(t.mp3);
  let coverJpg = sanitizeCoverImageUrl(t.coverJpg);
  if (!coverJpg && mp3Url) {
    const clean = mp3Url.split('?')[0];
    if (clean.toLowerCase().endsWith('.mp3')) {
      coverJpg = clean.substring(0, clean.length - 4) + '.jpg';
    }
  }

  const portraitUrl = sanitizeCoverImageUrl(t.portraitJpg);

  const normAudiobooks: Record<string, string> = {};
  if (t.audiobooks && typeof t.audiobooks === 'object') {
    for (const [k, v] of Object.entries(t.audiobooks)) {
      const s = sanitizeMediaUrl(v as string);
      if (s) normAudiobooks[k.toUpperCase()] = s;
    }
  }
  const fallbackAudiobook =
    sanitizeMediaUrl(t.audiobook) ||
    normAudiobooks.NL ||
    normAudiobooks.EN ||
    normAudiobooks.GB ||
    normAudiobooks.ES;

  const normPodcasts: Record<string, string> = {};
  if (t.podcasts && typeof t.podcasts === 'object') {
    for (const [k, v] of Object.entries(t.podcasts)) {
      const s = sanitizeMediaUrl(v as string);
      if (s) normPodcasts[k.toUpperCase()] = s;
    }
  }
  const fallbackPodcast =
    sanitizeMediaUrl(t.podcast) ||
    normPodcasts.NL ||
    normPodcasts.EN ||
    normPodcasts.GB ||
    normPodcasts.ES;

  return {
    ...t,
    mp3: mp3Url,
    introWav: sanitizeMediaUrl(t.introWav),
    outroWav: sanitizeMediaUrl(t.outroWav),
    backgroundAudio: sanitizeMediaUrl(t.backgroundAudio),
    audiobook: fallbackAudiobook,
    audiobooks: Object.keys(normAudiobooks).length > 0 ? normAudiobooks : undefined,
    podcast: fallbackPodcast,
    podcasts: Object.keys(normPodcasts).length > 0 ? normPodcasts : undefined,
    reflection: sanitizeMediaUrl(t.reflection),
    videoMov: sanitizeMediaUrl(t.videoMov) || sanitizeMediaUrl(t.videoLandscape) || sanitizeMediaUrl(t.videoPortrait),
    videoPortrait: sanitizeMediaUrl(t.videoPortrait),
    videoLandscape: sanitizeMediaUrl(t.videoLandscape),
    coverJpg: coverJpg,
    portraitJpg: portraitUrl || coverJpg,
    landscapeJpg: sanitizeCoverImageUrl(t.landscapeJpg),
    thumbnailJpg: sanitizeCoverImageUrl(t.thumbnailJpg) || coverJpg || portraitUrl,
    barcodePng: sanitizeMediaUrl(t.barcodePng),
    subtitles: Object.keys(normSubtitles).length > 0 ? normSubtitles : t.subtitles,
  };
};

export const getAlbumCover = (alb?: Album | null, albTracks?: Track[]): string => {
  if (!alb) return '/@music/_albums/Muzikale%20Krabbels%20Album.jpg';
  if (alb.cover && typeof alb.cover === 'string' && alb.cover.trim() !== '') {
    return sanitizeMediaUrl(alb.cover) || alb.cover;
  }
  const titleLower = (alb.title || '').toLowerCase();
  if (titleLower.includes('echo')) {
    return '/@music/_albums/De%20Echo%20Album.jpg';
  }
  if (titleLower.includes('geboorte') || titleLower.includes('leeuw')) {
    return '/@music/_albums/De%20Geboorte%20van%20de%20Leeuw%20Album.jpg';
  }
  if (titleLower.includes('krabbel')) {
    return '/@music/_albums/Muzikale%20Krabbels%20Album.jpg';
  }
  if (albTracks && albTracks.length > 0) {
    const candidate = albTracks[0].thumbnailJpg || albTracks[0].portraitJpg || albTracks[0].landscapeJpg;
    if (candidate) return sanitizeMediaUrl(candidate) || candidate;
  }
  return `/@music/_albums/${encodeURIComponent(alb.title + ' Album.jpg')}`;
};

// YouTube-style encrypted/obfuscated share code generator & direct link helpers
const SHARE_SALT = 0x7a3c9b14;
const formatToCode: Record<string, number> = { mp3: 0, audiobook: 1, reflection: 2, video: 3, podcast: 4 };
const codeToFormat: Record<number, 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video'> = { 0: 'mp3', 1: 'audiobook', 2: 'reflection', 3: 'video', 4: 'podcast' };

const encodeShareCode = (trackId: string, format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video'): string => {
  const fmtCode = formatToCode[format] ?? 0;
  const raw = `${trackId}~${fmtCode}`;
  let encoded = '';
  for (let i = 0; i < raw.length; i++) {
    const charCode = raw.charCodeAt(i);
    const mask = ((i + 1) * 37 + (SHARE_SALT >> (i % 8))) & 0xff;
    encoded += String.fromCharCode(charCode ^ mask);
  }
  return btoa(encoded)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

const decodeShareCode = (code: string): { trackIdentifier: string; format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video' } | null => {
  try {
    let base64 = code.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }
    const decodedStr = atob(base64);
    let raw = '';
    for (let i = 0; i < decodedStr.length; i++) {
      const charCode = decodedStr.charCodeAt(i);
      const mask = ((i + 1) * 37 + (SHARE_SALT >> (i % 8))) & 0xff;
      raw += String.fromCharCode(charCode ^ mask);
    }
    const parts = raw.split('~');
    if (parts.length === 2) {
      const trackIdentifier = parts[0];
      const fmtCode = parseInt(parts[1], 10);
      const format = codeToFormat[fmtCode] || 'mp3';
      if (trackIdentifier) {
        return { trackIdentifier, format };
      }
    }
    return null;
  } catch (e) {
    return null;
  }
};

const getAuthoritativeOrientation = (): 'portrait' | 'landscape' => {
  if (typeof window === 'undefined') return 'portrait';

  // 1. Direct Viewport Dimensions: the absolute ground truth of how the device is held and how the page is rendered
  if (window.innerWidth && window.innerHeight) {
    return window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait';
  }

  // 2. CSS Media Query (extremely reliable across all mobile browsers)
  if (typeof window.matchMedia === 'function') {
    if (window.matchMedia('(orientation: landscape)').matches) return 'landscape';
    if (window.matchMedia('(orientation: portrait)').matches) return 'portrait';
  }

  // 3. Native ScreenOrientation API
  if (window.screen && window.screen.orientation && window.screen.orientation.type) {
    if (window.screen.orientation.type.startsWith('landscape')) return 'landscape';
    if (window.screen.orientation.type.startsWith('portrait')) return 'portrait';
  }

  // 4. Native ScreenOrientation angle (90 or 270 = landscape, 0 or 180 = portrait)
  if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
    const angle = Math.abs(window.screen.orientation.angle);
    if (angle === 90 || angle === 270) return 'landscape';
    if (angle === 0 || angle === 180) return 'portrait';
  }

  // 5. window.orientation (standard for iOS Safari and legacy mobile browsers)
  if (typeof window.orientation !== 'undefined') {
    const wo = Math.abs(Number(window.orientation));
    if (wo === 90 || wo === 270) return 'landscape';
    if (wo === 0 || wo === 180) return 'portrait';
  }

  return 'portrait';
};

const getDeviceOrientation = getAuthoritativeOrientation;

const checkHasDirectVideoRequest = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('media') === 'audio') return false;
    if (urlParams.get('media') === 'video') return true;
    // 1. YouTube-style encrypted share code (?v=...)
    const vParam = urlParams.get('v');
    if (vParam) {
      const decoded = decodeShareCode(vParam);
      if (decoded && decoded.format === 'video') return true;
    }
    // 2. Query parameter (?format=video, ?video=1, ?video=true, ?type=video)
    const formatParam = urlParams.get('format');
    if (formatParam === 'video') return true;
    const videoParam = urlParams.get('video');
    if (videoParam === '1' || videoParam === 'true') return true;
    const typeParam = urlParams.get('type');
    if (typeParam === 'video') return true;

    // 3. Path segments (e.g. /music/001/video or /@music/001/video)
    const rawPathname = window.location.pathname;
    const segments = rawPathname
      .split('/')
      .filter(Boolean)
      .map(s => decodeURIComponent(s).toLowerCase().trim());
    const musicSegIdx = segments.findIndex(s => s === 'music' || s === '@music');
    const pathArgs = musicSegIdx !== -1 ? segments.slice(musicSegIdx + 1) : segments;
    if (pathArgs.some(seg => seg === 'video')) return true;

    // 4. Hash parameter if any
    const rawHash = window.location.hash;
    if (rawHash) {
      const hashLower = decodeURIComponent(rawHash).toLowerCase();
      if (hashLower.includes('format=video') || hashLower.includes('/video') || hashLower === '#video') return true;
    }
  } catch (e) {}
  return false;
};

const slugifyAlbumTitle = (title: string): string =>
  title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const parseAlbumPathRoute = (): {
  albumParam: string | null;
  mediaParam: string | null;
  playParam: string | null;
  startParam: string | null;
  subParam: string | null;
  guidParam: string | null;
} => {
  if (typeof window === 'undefined') {
    return { albumParam: null, mediaParam: null, playParam: null, startParam: null, subParam: null, guidParam: null };
  }
  try {
    const segments = window.location.pathname
      .split('/')
      .filter(Boolean)
      .map((s) => decodeURIComponent(s).trim());
    if (segments[0]?.toLowerCase() !== 'album' || !segments[1]) {
      return { albumParam: null, mediaParam: null, playParam: null, startParam: null, subParam: null, guidParam: null };
    }
    let mediaParam: string | null = null;
    let playParam: string | null = null;
    let startParam: string | null = null;
    let subParam: string | null = null;
    let guidParam: string | null = null;
    for (const seg of segments.slice(2)) {
      const low = seg.toLowerCase();
      if (low === 'audio' || low === 'video') mediaParam = low;
      else if (low === 'once' || low === 'all' || low === 'repeat') playParam = low;
      else if (low.startsWith('start-')) startParam = seg.slice(6);
      else if (low.startsWith('sub-')) subParam = low.slice(4);
      else if (low.startsWith('pass-')) guidParam = seg.slice(5);
    }
    return { albumParam: segments[1], mediaParam, playParam, startParam, subParam, guidParam };
  } catch {
    return { albumParam: null, mediaParam: null, playParam: null, startParam: null, subParam: null, guidParam: null };
  }
};

const checkHasDirectTrackRequest = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('v') || urlParams.get('track')) return true;
    const rawPathname = window.location.pathname;
    const segments = rawPathname.split('/').filter(Boolean).map(s => decodeURIComponent(s).toLowerCase().trim());
    if (segments[0] === 'album') return false;
    const musicSegIdx = segments.findIndex(s => s === 'music' || s === '@music');
    const pathArgs = musicSegIdx !== -1 ? segments.slice(musicSegIdx + 1) : segments;
    if (pathArgs.length > 0) return true;
  } catch (e) {}
  return false;
};

const checkHasDirectAlbumRequest = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('album')) return true;
    if (parseAlbumPathRoute().albumParam) return true;
  } catch (e) {}
  return false;
};

export function Music() {
  const navigate = useNavigate();
  const { setIsAmbientPlaying, reportVideoAudioStatus } = useAudio();

  // Flag indicating if visitor arrived directly via track link (e.g. ?v=... / ?track=...) or album link (?album=...)
  const isDirectTrackRequested = useRef(checkHasDirectTrackRequest());
  const isDirectAlbumRequested = useRef(checkHasDirectAlbumRequest());
  const isDirectVideoRequested = useRef(checkHasDirectVideoRequest());

  // Stop ambient bird sounds, Christmas mini-player & any lingering homepage soundtrack immediately while visiting /music
  useEffect(() => {
    homeSoundtrack.stopImmediately();
    christmasAlbumPlayer.stop(false);
    setIsAmbientPlaying(false);
    reportVideoAudioStatus(true);
    return () => {
      reportVideoAudioStatus(false);
      setIsAmbientPlaying(true);
    };
  }, [setIsAmbientPlaying, reportVideoAudioStatus]);

  // Tracks, Albums & Startup data loaded directly from MySQL database
  const [tracks, setTracks] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [landscapeAlbumIndex, setLandscapeAlbumIndex] = useState(0);
  const [isAlbumSwiping, setIsAlbumSwiping] = useState(false);
  const [albumSwipeOffset, setAlbumSwipeOffset] = useState(0);
  const albumTouchStartXRef = useRef<number>(0);
  const albumTouchStartYRef = useRef<number>(0);

  // Landscape track in list swipe state (1 track per view)
  const [landscapeTrackInListIndex, setLandscapeTrackInListIndex] = useState(0);
  const [isTrackListSwiping, setIsTrackListSwiping] = useState(false);
  const [trackListSwipeOffset, setTrackListSwipeOffset] = useState(0);
  const trackListTouchStartXRef = useRef<number>(0);
  const trackListTouchStartYRef = useRef<number>(0);

  const [startupPortrait, setStartupPortrait] = useState<string>('/images/phone-startup-screen.jpg');
  const [startupLandscape, setStartupLandscape] = useState<string>('/images/phone-startup-screen.jpg');
  const [startupPortraitMov, setStartupPortraitMov] = useState<string | null>('/@music/startup%20portrait.mov');
  const [startupLandscapeMov, setStartupLandscapeMov] = useState<string | null>('/@music/startup%20landscape.mov');
  const [startupAudio, setStartupAudio] = useState<string>('/@music/intro.mp3');
  const [startupVideoFailed, setStartupVideoFailed] = useState<{ portrait: boolean; landscape: boolean }>({
    portrait: false,
    landscape: false
  });
  const [loadingTracks, setLoadingTracks] = useState(true);

  // App Phase: 'startup' (7s splash) | 'albums' (album selection) | 'list' (tracklist view) | 'player' (immersive background view)
  const [phase, setPhase] = useState<'startup' | 'albums' | 'list' | 'player'>(() => {
    if (checkHasDirectTrackRequest() || checkHasDirectAlbumRequest()) return 'player';
    return 'startup';
  });

  // Current playing track & audio version
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(0);
  const [selectedFormat, setSelectedFormat] = useState<'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video'>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const albRoute = parseAlbumPathRoute();
      const effMedia = (p.get('media') || albRoute.mediaParam || '').toLowerCase();
      if (effMedia === 'audio') return 'mp3';
      if (effMedia === 'audiobook' || p.get('format') === 'audiobook') return 'audiobook';
      if (effMedia === 'podcast' || p.get('format') === 'podcast') return 'podcast';
      if (effMedia === 'reflection' || p.get('format') === 'reflection') return 'reflection';
      // Bij een gedeeld album (?album=... of /album/...) krijgt video standaard voorrang zodra een nummer een video heeft (tenzij media=audio)
      if (p.get('album') || albRoute.albumParam) return 'video';
    }
    if (checkHasDirectVideoRequest()) return 'video';
    return 'mp3';
  });
  const [visitorPreviewBannerOpen, setVisitorPreviewBannerOpen] = useState<boolean>(() => isVisitorPreviewUrl());
  const albumPlayOnceRef = useRef<boolean>(false);

  // Player controls & state
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);
  const [isAutoplayMuted, setIsAutoplayMuted] = useState(false);
  // 'Tik om te luisteren'-scherm voor gedeelde links (/music?v=...): garandeert een gebruikersgebaar
  // zodat iPhone/iPad (Safari) het nummer met geluid mag starten.
  const [shareTapGateTrackIdx, setShareTapGateTrackIdx] = useState<number | null>(null);
  const [isAlbumTapGate, setIsAlbumTapGate] = useState<boolean>(false);
  const shareTapGateActionRef = useRef<(() => void) | null>(null);
  const shareTapGateActiveRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      (Boolean(new URLSearchParams(window.location.search).get('v')) || checkHasDirectAlbumRequest())
  );

  // Car Mode state (fullscreen large touch buttons for safe driving)
  const [isCarMode, setIsCarMode] = useState<boolean>(false);

  const toggleCarMode = () => {
    setIsCarMode(prev => !prev);
    setShowNavBar(true);
    resetNavBarTimer();
  };

  // Orientation state: 'portrait' | 'landscape'
  // Detects the actual physical position of the device.
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>(() => {
    return getDeviceOrientation();
  });
  
  // Desktop display mode: 'iphone' | 'fullscreen'
  // Defaults to 'fullscreen' so the player opens as an immersive native app across all screens
  const [desktopViewMode, setDesktopViewMode] = useState<'iphone' | 'fullscreen'>('fullscreen');
  const checkIsMobile = (): boolean => {
    if (typeof window === 'undefined') return false;
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isIPad = typeof navigator !== 'undefined' && (
      navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1
    );
    const isCoarse = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const isTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
    const isSmallOrTabletScreen = typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) <= 1366;
    return isMobileUA || isIPad || isCoarse || (isTouch && isSmallOrTabletScreen);
  };

  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(() => {
    return checkIsMobile();
  });
  const [isIOS, setIsIOS] = useState(() => {
    if (typeof navigator !== 'undefined') {
      return /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
        (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }
    return false;
  });
  const [isBrowserFullscreen, setIsBrowserFullscreen] = useState(false);
  const [showIosFullscreenGuide, setShowIosFullscreenGuide] = useState(false);

  // Manual orientation override ref (when user clicks the rotate button)
  const manualOrientationOverrideRef = useRef<{ orientation: 'portrait' | 'landscape'; timestamp: number } | null>(null);

  const toggleOrientation = () => {
    setOrientation(prev => {
      const next = prev === 'portrait' ? 'landscape' : 'portrait';
      manualOrientationOverrideRef.current = { orientation: next, timestamp: Date.now() };
      return next;
    });
  };

  // Music Section Localization: follows Admin "Taal Preview" if set, otherwise automatically follows the visitor's country
  const [musicLang, setMusicLangState] = useState<MusicLanguage>(getInitialMusicLanguage);
  const [christmasGeoLang, setChristmasGeoLang] = useState<MusicLanguage>(() => {
    if (typeof window === 'undefined') return 'nl';
    const stored = getStoredMusicLanguage();
    if (stored) return stored === 'nl' ? 'nl' : 'en';
    const cachedCountry = sessionStorage.getItem('pv_user_country');
    if (cachedCountry) return isCountryNlOrBe(cachedCountry) ? 'nl' : 'en';
    const tz = (() => {
      try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
    })();
    if (tz === 'Europe/Amsterdam' || tz === 'Europe/Brussels') return 'nl';
    const navLang = (navigator.language || (navigator.languages && navigator.languages[0]) || '').toLowerCase();
    return navLang.startsWith('nl') ? 'nl' : 'en';
  });
  const t = musicTranslations[musicLang];

  const setMusicLang = (lang: MusicLanguage) => {
    setMusicLangState(lang);
    setStoredMusicLanguage(lang);
  };

  // Detect country via geolocation (unless Admin "Taal Preview" override is active)
  useEffect(() => {
    const saved = getStoredMusicLanguage();
    if (saved && !manualSubtitleOverrideRef.current) {
      const previewNl = saved === 'nl';
      setSubtitlesEnabled(previewNl);
      if (previewNl) {
        setSubtitleLang('NL');
        setSubtitleSize('xl');
      } else if (saved === 'es') {
        setSubtitleLang('ES');
      } else {
        setSubtitleLang('GB');
      }
    }

    getUserGeoLocation().then(geo => {
      if (geo && geo.country) {
        const inNlOrBe = isCountryNlOrBe(geo.country);
        const currentSaved = getStoredMusicLanguage();
        if (!currentSaved) {
          const xmasLang: 'nl' | 'en' = inNlOrBe ? 'nl' : 'en';
          setChristmasGeoLang(xmasLang);
          const detectedLang: MusicLanguage = detectMusicLanguageFromCountry(geo.country);
          setMusicLangState(detectedLang);
          if (!manualSubtitleOverrideRef.current) {
            setSubtitlesEnabled(inNlOrBe);
            if (inNlOrBe) {
              setSubtitleLang('NL');
              setSubtitleSize('xl');
            } else if (detectedLang === 'es') {
              setSubtitleLang('ES');
            }
          }
        }
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      setIsIOS(ios);
    }
  }, []);

  // Test modal for format buttons visibility (set to true to show Test button in UI)
  const SHOW_TEST_BUTTON = false;
  const [showTestModal, setShowTestModal] = useState<boolean>(false);

  // Subtitle preferences: automatisch aan in NL/BE in het grootste font ('xl'), uit buiten NL/BE (of geforceerd via ?sub=nl|en|off of /sub-nl)
  const initialUrlSub = typeof window !== 'undefined'
    ? (new URLSearchParams(window.location.search).get('sub') || parseAlbumPathRoute().subParam || '').toLowerCase()
    : '';
  const manualSubtitleOverrideRef = useRef<boolean>(initialUrlSub === 'nl' || initialUrlSub === 'en' || initialUrlSub === 'gb' || initialUrlSub === 'es' || initialUrlSub === 'off' || initialUrlSub === '0');
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(() => {
    if (initialUrlSub === 'off' || initialUrlSub === '0') return false;
    if (initialUrlSub === 'nl' || initialUrlSub === 'en' || initialUrlSub === 'gb' || initialUrlSub === 'es') return true;
    return christmasGeoLang === 'nl';
  });
  const [subtitleLang, setSubtitleLang] = useState<'GB' | 'NL' | 'ES'>(() => {
    if (initialUrlSub === 'nl') return 'NL';
    if (initialUrlSub === 'es') return 'ES';
    if (initialUrlSub === 'en' || initialUrlSub === 'gb') return 'GB';
    return christmasGeoLang === 'nl' ? 'NL' : getSubtitlePreferences().lang;
  });
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>(() => {
    return christmasGeoLang === 'nl' ? 'xl' : getSubtitlePreferences().size;
  });
  const [showSubtitleMenu, setShowSubtitleMenu] = useState<boolean>(false);
  const [parsedCues, setParsedCues] = useState<SubtitleCue[]>([]);
  const [currentCue, setCurrentCue] = useState<SubtitleCue | null>(null);
  const subtitleCacheRef = useRef<Map<string, SubtitleCue[]>>(new Map());

  const handleToggleSubtitles = (enabled?: boolean) => {
    manualSubtitleOverrideRef.current = true;
    const nextVal = enabled !== undefined ? enabled : !subtitlesEnabled;
    setSubtitlesEnabled(nextVal);
    setSubtitlePreferences(nextVal, subtitleLang, subtitleSize);
  };

  const handleSelectSubtitleLang = (lang: 'GB' | 'NL' | 'ES') => {
    manualSubtitleOverrideRef.current = true;
    setSubtitleLang(lang);
    setSubtitlePreferences(subtitlesEnabled, lang, subtitleSize);
  };

  const handleSelectSubtitleSize = (size: SubtitleSize) => {
    manualSubtitleOverrideRef.current = true;
    setSubtitleSize(size);
    setSubtitlePreferences(subtitlesEnabled, subtitleLang, size);
  };

  // Equalizer states & preferences (Stored persistently in cookies & localStorage)
  const [showEqualizerModal, setShowEqualizerModal] = useState<boolean>(false);
  const [equalizerPrefs, setEqualizerPrefs] = useState<EqualizerPreferences>(() => {
    return getEqualizerPreferences();
  });

  // Track Lock & Vault System states (LocalStorage based, no cookies)
  const [lockSystemActive, setLockSystemActive] = useState<boolean>(() => isLockSystemEnabled());
  const [unlockedRevision, setUnlockedRevision] = useState<number>(0);
  const [rattlingLockKey, setRattlingLockKey] = useState<string | null>(null);
  const rattleTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [unlockCeremonyPhase, setUnlockCeremonyPhase] = useState<'idle' | 'locked' | 'rattling' | 'opening' | 'cover-in' | 'fading-out'>('idle');
  const [unlockCeremonyWasAlreadyUnlocked, setUnlockCeremonyWasAlreadyUnlocked] = useState<boolean>(false);

  // GUID Code Entry Modal state (per book 24h or unlimited unlock & toggle-to-lock)
  const [showGuidModal, setShowGuidModal] = useState<boolean>(false);
  const [guidCodeInput, setGuidCodeInput] = useState<string>('');
  const [guidFeedback, setGuidFeedback] = useState<{ status: 'success' | 'relocked' | 'error'; message: string } | null>(null);
  const unlockCeremonyTimersRef = useRef<NodeJS.Timeout[]>([]);
  const isUnlockCeremonyActiveRef = useRef<boolean>(false);

  // Sync lock state when changed in Admin or via unlock events
  useEffect(() => {
    const syncLocks = () => {
      setLockSystemActive(isLockSystemEnabled());
      setUnlockedRevision(r => r + 1);
    };
    window.addEventListener('pvg-locks-changed', syncLocks);
    window.addEventListener('storage', syncLocks);
    return () => {
      window.removeEventListener('pvg-locks-changed', syncLocks);
      window.removeEventListener('storage', syncLocks);
    };
  }, []);

  // Trigger physical lock rattle animation + mechanical rattle sound when clicking a locked slotje
  const handleRattleLock = useCallback((lockKey: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    playLockRattleSound();
    setRattlingLockKey(null);
    requestAnimationFrame(() => {
      setRattlingLockKey(lockKey);
    });
    if (rattleTimeoutRef.current) clearTimeout(rattleTimeoutRef.current);
    rattleTimeoutRef.current = setTimeout(() => {
      setRattlingLockKey(null);
    }, 650);
  }, []);



  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as any;
      setIsBrowserFullscreen(!!(
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      ));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('mozfullscreenchange', handleFullscreenChange);
    document.addEventListener('MSFullscreenChange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange);
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange);
    };
  }, []);

  const userExplicitlyExitedFullscreenRef = useRef<boolean>(false);

  const toggleBrowserFullscreen = (e?: React.MouseEvent) => {
    e?.stopPropagation?.();
    // 1. If currently playing a video, use native iOS WebKit video fullscreen if supported
    if (phase === 'player' && effectiveFormat === 'video' && videoRef.current) {
      const vid = videoRef.current as any;
      if (vid.webkitEnterFullscreen) {
        try {
          vid.webkitEnterFullscreen();
          return;
        } catch (err) {
          console.log('[Fullscreen] webkitEnterFullscreen note:', err);
        }
      } else if (vid.requestFullscreen) {
        vid.requestFullscreen().catch(() => {});
        return;
      }
    }

    // 2. Standard HTML5 Fullscreen API
    const doc = document as any;
    const docEl = document.documentElement as any;

    const isFs = !!(
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
    );

    if (isFs) {
      userExplicitlyExitedFullscreenRef.current = true;
      if (doc.exitFullscreen) {
        doc.exitFullscreen().catch(() => {
          if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
        });
      } else if (doc.webkitExitFullscreen) {
        doc.webkitExitFullscreen();
      } else if (doc.mozCancelFullScreen) {
        doc.mozCancelFullScreen();
      } else if (doc.msExitFullscreen) {
        doc.msExitFullscreen();
      }
      return;
    }

    userExplicitlyExitedFullscreenRef.current = false;

    let reqPromise: any = null;
    if (docEl.requestFullscreen) {
      reqPromise = docEl.requestFullscreen();
    } else if (docEl.webkitRequestFullscreen) {
      reqPromise = docEl.webkitRequestFullscreen();
    } else if (docEl.mozRequestFullScreen) {
      reqPromise = docEl.mozRequestFullScreen();
    } else if (docEl.msRequestFullscreen) {
      reqPromise = docEl.msRequestFullscreen();
    }

    if (reqPromise && typeof reqPromise.catch === 'function') {
      reqPromise.catch((err: any) => {
        console.warn('requestFullscreen error/blocked:', err);
        if (isIOS) {
          setShowIosFullscreenGuide(true);
        }
      });
    } else if (!reqPromise && isIOS) {
      setShowIosFullscreenGuide(true);
    }
  };

  // Safe helper to automatically request browser native fullscreen on tablets/desktop (including iPadOS & Android tablets)
  const enterBrowserFullscreenSafely = (fromDirectGesture = false) => {
    try {
      if (typeof document === 'undefined' || typeof window === 'undefined') return;
      if (userExplicitlyExitedFullscreenRef.current) return;
      // iPhone/iPod Safari does not support HTML5 element fullscreen; iPadOS and Android tablets do
      const isIPhoneOrPod = typeof navigator !== 'undefined' && /iPhone|iPod/i.test(navigator.userAgent);
      if (isIPhoneOrPod) return;
      // Already running as an installed full-screen Home Screen / PWA app
      const isStandalonePwa =
        Boolean((window.navigator as any)?.standalone) ||
        Boolean(window.matchMedia?.('(display-mode: standalone)').matches);
      if (isStandalonePwa) return;
      if (!fromDirectGesture && typeof navigator !== 'undefined' && 'userActivation' in navigator && !(navigator as any).userActivation?.isActive) {
        return;
      }
      const doc = document as any;
      const isAlreadyFs = !!(
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      );
      if (isAlreadyFs) return;

      const docEl = document.documentElement as any;
      let reqPromise: any = null;
      if (docEl.requestFullscreen) {
        reqPromise = docEl.requestFullscreen();
      } else if (docEl.webkitRequestFullscreen) {
        reqPromise = docEl.webkitRequestFullscreen();
      } else if (docEl.mozRequestFullScreen) {
        reqPromise = docEl.mozRequestFullScreen();
      } else if (docEl.msRequestFullscreen) {
        reqPromise = docEl.msRequestFullscreen();
      }
      if (reqPromise && typeof reqPromise.catch === 'function') {
        reqPromise.catch(() => {});
      }
    } catch (e) {}
  };

  // Automatically request browser fullscreen on first user activation when opening the player
  useEffect(() => {
    const handleInitialUserGesture = () => {
      enterBrowserFullscreenSafely(true);
    };

    window.addEventListener('click', handleInitialUserGesture, { passive: true });
    window.addEventListener('touchend', handleInitialUserGesture, { passive: true });

    return () => {
      window.removeEventListener('click', handleInitialUserGesture);
      window.removeEventListener('touchend', handleInitialUserGesture);
    };
  }, []);

  // Auto-hide navigation bar timer state
  const [showNavBar, setShowNavBar] = useState(true);
  const navBarTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const autoNextTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Auto-fade Thumbs Up / Down rating buttons state (fades out after 3s, reappears on tap/click)
  const [showRatingButtons, setShowRatingButtons] = useState<boolean>(true);
  const ratingButtonsTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Loop modes ('all' | 'one' | 'off')
  // Default to 'off' (single mode: 1x afspelen en daarna stopt de speler) ONLY when arriving via single track/QR link (not an album link!)
  const [loopMode, setLoopMode] = useState<'all' | 'one' | 'off'>(() => {
    if (checkHasDirectAlbumRequest()) return 'all';
    if (typeof window !== 'undefined') {
      const playP = new URLSearchParams(window.location.search).get('play');
      if (playP === 'repeat' || playP === 'one') return 'one';
      if (playP === 'album' || playP === 'all') return 'all';
    }
    return (checkHasDirectVideoRequest() || checkHasDirectTrackRequest()) ? 'off' : 'all';
  });
  const [loopToast, setLoopToast] = useState<string | null>(null);

  // Share link state
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState<boolean>(false);
  const [sharingAlbum, setSharingAlbum] = useState<Album | null>(null);
  const [copiedLinkState, setCopiedLinkState] = useState<boolean>(false);
  const initialSharedHandledRef = useRef(false);
  const [awaitingDirectTrackMatch, setAwaitingDirectTrackMatch] = useState<boolean>(() => checkHasDirectTrackRequest() || checkHasDirectAlbumRequest());
  const [directEntryCurtainVisible, setDirectEntryCurtainVisible] = useState<boolean>(() => checkHasDirectTrackRequest() || checkHasDirectAlbumRequest());
  const [directEntryReadyToReveal, setDirectEntryReadyToReveal] = useState<boolean>(false);

  useEffect(() => {
    if (!shareToast) return;
    const timer = setTimeout(() => {
      setShareToast(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [shareToast]);

  // Song Credit Badge overlay state (shows at track start, rotation, or user tap)
  const [songCreditVisible, setSongCreditVisible] = useState(false);
  const [qrSongTitleOverride, setQrSongTitleOverride] = useState<{ trackId: string; title: string } | null>(null);
  const songCreditTimeoutRef = useRef<any>(null);

  const triggerSongCredit = (durationMs = 6000) => {
    setSongCreditVisible(true);
    if (songCreditTimeoutRef.current) clearTimeout(songCreditTimeoutRef.current);
    songCreditTimeoutRef.current = setTimeout(() => {
      setSongCreditVisible(false);
    }, durationMs);
  };

  // Audio & Video DOM refs: Dual-Deck system (Deck A & Deck B) for seamless mobile acoustic crossfading
  const audioRefA = useRef<HTMLAudioElement | null>(null);
  const audioRefB = useRef<HTMLAudioElement | null>(null);
  const activeDeckRef = useRef<'A' | 'B'>('A');

  const getActiveAudioEl = () => (activeDeckRef.current === 'A' ? audioRefA.current : audioRefB.current);
  const getInactiveAudioEl = () => (activeDeckRef.current === 'A' ? audioRefB.current : audioRefA.current);

  const introAudioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastVideoTrackIdRef = useRef<string | null>(null);
  const pendingOrientationResumeRef = useRef<{ time: number; shouldPlay: boolean } | null>(null);
  const savedTimeRef = useRef<number>(0);
  const shouldAutoPlayRef = useRef<boolean>(false);
  const hasRegisteredListenRef = useRef<boolean>(false);
  const activeListenRecordIdRef = useRef<string | number | null>(null);
  const isListenCompletedRef = useRef<boolean>(false);
  type TrackAudioStage = 'introWav' | 'mp3' | 'outroWav';
  const trackAudioStageRef = useRef<TrackAudioStage>('mp3');
  const [trackAudioStage, setTrackAudioStage] = useState<TrackAudioStage>('mp3');
  const isPlayingWav = trackAudioStage === 'introWav' || trackAudioStage === 'outroWav';
  const wavStageTimerRef = useRef<any>(null);
  const bgAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgWavDelayTimerRef = useRef<any>(null);
  const bgPausedDuringDelayRef = useRef<boolean>(false);

  const clearWavStageTimer = () => {
    if (wavStageTimerRef.current) {
      clearTimeout(wavStageTimerRef.current);
      wavStageTimerRef.current = null;
    }
  };

  const clearBgWavDelayTimer = () => {
    if (bgWavDelayTimerRef.current) {
      clearTimeout(bgWavDelayTimerRef.current);
      bgWavDelayTimerRef.current = null;
    }
  };

  const stopBgAudio = (fadeOutMs = 0) => {
    clearBgWavDelayTimer();
    bgPausedDuringDelayRef.current = false;
    const bgEl = bgAudioRef.current;
    if (!bgEl) return;
    clearElFadeTimer(bgEl);
    if (!bgEl.paused && fadeOutMs > 0 && !isIOS) {
      fadeToVolume(bgEl, 0, fadeOutMs, () => {
        try {
          bgEl.pause();
          bgEl.currentTime = 0;
        } catch (e) {}
      });
    } else {
      try {
        bgEl.pause();
        bgEl.currentTime = 0;
      } catch (e) {}
    }
  };

  const startIntroWithBackground = (track: Track, wavEl: HTMLMediaElement | null) => {
    const bgEl = bgAudioRef.current;
    const rawBgUrl = track.backgroundAudio;
    const bgUrl = rawBgUrl && (!track.mp3 || !doesMediaElementMatchUrl({ src: rawBgUrl } as HTMLMediaElement, track.mp3))
      ? rawBgUrl
      : undefined;
    const wavUrl = track.introWav;
    clearWavStageTimer();
    clearBgWavDelayTimer();
    bgPausedDuringDelayRef.current = false;

    if (!bgEl || !bgUrl || !wavEl || !wavUrl) {
      if (wavEl) startPlaybackWithVolumeRamp(wavEl, 750);
      return;
    }

    // Zorg dat hoofd-audio klaarstaat met de introWav, maar wacht 5 seconden met afspelen
    clearElFadeTimer(wavEl);
    try {
      if (!wavEl.paused) wavEl.pause();
      if (!wavEl.src || !doesMediaElementMatchUrl(wavEl, wavUrl)) {
        wavEl.src = wavUrl;
      }
      wavEl.currentTime = 0;
      wavEl.load();
    } catch (e) {}

    // Start achtergrond-audio direct met een vloeiende fade-in (2000ms)
    clearElFadeTimer(bgEl);
    try {
      if (!bgEl.src || !doesMediaElementMatchUrl(bgEl, bgUrl)) {
        bgEl.src = bgUrl;
      }
      bgEl.currentTime = 0;
      bgEl.loop = true;
      bgEl.muted = isMuted;
      if (!isIOS) bgEl.volume = 0;
      const targetVol = isMuted ? 0 : volume;
      const playPromise = bgEl.play();
      if (playPromise !== undefined) {
        playPromise.then(() => {
          setIsPlaying(true);
          if (!isIOS) {
            fadeToVolume(bgEl, targetVol, 2000);
          } else {
            try { bgEl.volume = targetVol; } catch (e) {}
          }
        }).catch(() => {
          shouldAutoPlayRef.current = true;
        });
      } else {
        setIsPlaying(true);
        if (!isIOS) fadeToVolume(bgEl, targetVol, 2000);
      }
    } catch (e) {}

    // Na 5 seconden de introWav over de achtergrond-audio heen starten
    bgWavDelayTimerRef.current = setTimeout(() => {
      bgWavDelayTimerRef.current = null;
      bgPausedDuringDelayRef.current = false;
      startPlaybackWithVolumeRamp(wavEl, 350);
    }, 5000);
  };

  const autoplayGestureCleanupRef = useRef<(() => void) | null>(null);
  const [autoAdvanceFade, setAutoAdvanceFade] = useState<{ outgoing: string } | null>(null);
  const autoAdvanceFadeTimerRef = useRef<any>(null);

  // End-of-track cinematic transition: image fades out to black -> next image fades in -> next track starts
  const END_FADE_OUT_MS = 1400;
  const END_HOLD_MS = 350;
  const END_FADE_IN_MS = 1400;
  const [endTransitionPhase, setEndTransitionPhase] = useState<'idle' | 'fadingOut' | 'fadingIn'>('idle');
  const [showEndedSoundtrackCover, setShowEndedSoundtrackCover] = useState(false);
  const [showXmasAlbumZoom, setShowXmasAlbumZoom] = useState(false);
  const endTransitionTimersRef = useRef<any[]>([]);
  const isEndTransitioningRef = useRef<boolean>(false);

  const cancelEndTransition = () => {
    clearWavStageTimer();
    clearBgWavDelayTimer();
    endTransitionTimersRef.current.forEach(t => clearTimeout(t));
    endTransitionTimersRef.current = [];
    if (isEndTransitioningRef.current) {
      isEndTransitioningRef.current = false;
      setEndTransitionPhase('idle');
    }
  };

  const clearElFadeTimer = (targetEl: HTMLMediaElement | null) => {
    if (!targetEl) return;
    if ((targetEl as any)._fadeTimer) {
      clearInterval((targetEl as any)._fadeTimer);
      (targetEl as any)._fadeTimer = null;
    }
  };

  const clearFadeTimer = () => {
    clearElFadeTimer(audioRefA.current);
    clearElFadeTimer(audioRefB.current);
    clearElFadeTimer(videoRef.current);
  };

  const registerTrackListen = async (
    track: Track,
    format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video',
    completed: boolean = false,
    durationSecs: number = 10,
    customRating: 'up' | 'down' | null = null
  ) => {
    if (!track) return;
    try {
      const recId = await recordMusicPlay(track, format, customRating, completed, durationSecs);
      if (recId) {
        activeListenRecordIdRef.current = recId;
      }
    } catch (e) {
      console.error('Error registering track listen:', e);
    }
  };

  const handleMediaTimeUpdate = (el: HTMLMediaElement | null) => {
    if (!el) return;
    const t = el.currentTime;
    setCurrentTime(t);
    savedTimeRef.current = t;
    setDuration(el.duration || 0);

    // Synchronize lock screen progress bar via MediaSession
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && 'setPositionState' in navigator.mediaSession) {
      try {
        if (el.duration && !isNaN(el.duration) && isFinite(el.duration) && el.duration > 0) {
          navigator.mediaSession.setPositionState({
            duration: Math.max(0, el.duration),
            playbackRate: el.playbackRate || 1,
            position: Math.min(Math.max(0, t), el.duration)
          });
        }
      } catch (err) {}
    }

    // Registreer als de bezoeker minimaal 10 seconden heeft geluisterd
    // (Als iemand korter dan 10 seconden luistert, wordt er niets opgeslagen; >10s = completed: false)
    if (!hasRegisteredListenRef.current && trackAudioStageRef.current === 'mp3' && currentTrack && t >= 10) {
      hasRegisteredListenRef.current = true;
      const effectiveFormat = getEffectiveFormat(currentTrack, selectedFormat);
      const savedRating = localStorage.getItem(`krabbels_rating_${currentTrack.id}_${effectiveFormat}`) as 'up' | 'down' | null;
      registerTrackListen(currentTrack, effectiveFormat, false, Math.floor(t), savedRating);
    }
  };

  // Detect mobile device screen size & window orientation (iPads, tablets, Android & iPhone)
  useEffect(() => {
    const updateDimensionsAndOrientation = () => {
      setIsSwiping(false);
      setIsSwipingRelease(false);
      setDragX(0);

      const isMobile = checkIsMobile();
      setIsMobileDevice(isMobile);

      // On mobile phones/tablets: orientation is 100% strictly driven by physical screen viewport dimensions.
      // Phone held upright (portrait) => portrait image
      // Phone held sideways (landscape) => landscape image
      if (isMobile) {
        const detected = getAuthoritativeOrientation();
        setOrientation(detected);
      } else if (typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) <= 1400) {
        const detected = getAuthoritativeOrientation();
        if (manualOrientationOverrideRef.current) {
          const elapsed = Date.now() - manualOrientationOverrideRef.current.timestamp;
          if (elapsed < 6000) {
            if (detected === manualOrientationOverrideRef.current.orientation) {
              manualOrientationOverrideRef.current = null;
            } else {
              return;
            }
          } else {
            manualOrientationOverrideRef.current = null;
          }
        }
        setOrientation(detected);
      }
    };

    const handleResize = () => {
      updateDimensionsAndOrientation();
      // On Android & iOS Safari, viewport dimensions update asynchronously during rotation animation
      setTimeout(updateDimensionsAndOrientation, 50);
      setTimeout(updateDimensionsAndOrientation, 150);
      setTimeout(updateDimensionsAndOrientation, 300);
      setTimeout(updateDimensionsAndOrientation, 600);
      setTimeout(updateDimensionsAndOrientation, 1000);
    };

    updateDimensionsAndOrientation();
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    if (window.screen && window.screen.orientation) {
      window.screen.orientation.addEventListener('change', handleResize);
      window.screen.orientation.onchange = handleResize;
    }
    const portraitMql = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(orientation: portrait)') : null;
    const landscapeMql = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(orientation: landscape)') : null;
    if (portraitMql) {
      if (portraitMql.addEventListener) portraitMql.addEventListener('change', handleResize);
      else if ((portraitMql as any).addListener) (portraitMql as any).addListener(handleResize);
    }
    if (landscapeMql) {
      if (landscapeMql.addEventListener) landscapeMql.addEventListener('change', handleResize);
      else if ((landscapeMql as any).addListener) (landscapeMql as any).addListener(handleResize);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      if (window.screen && window.screen.orientation) {
        window.screen.orientation.removeEventListener('change', handleResize);
        window.screen.orientation.onchange = null;
      }
      if (portraitMql) {
        if (portraitMql.removeEventListener) portraitMql.removeEventListener('change', handleResize);
        else if ((portraitMql as any).removeListener) (portraitMql as any).removeListener(handleResize);
      }
      if (landscapeMql) {
        if (landscapeMql.removeEventListener) landscapeMql.removeEventListener('change', handleResize);
        else if ((landscapeMql as any).removeListener) (landscapeMql as any).removeListener(handleResize);
      }
    };
  }, []);

  // Fetch tracks and albums directly from MySQL database (via PHP bridge / API)
  useEffect(() => {
    let isMounted = true;
    async function loadTracks() {
      let loadedSuccessfully = false;

      const isAdminViewer = (): boolean => {
        try {
          if (isVisitorPreviewUrl()) return false;
          const params = new URLSearchParams(window.location.search);
          if (params.get('admin') === '1' || params.get('preview') === 'admin') return true;
          return Boolean(localStorage.getItem('krabbels_admin_token'));
        } catch {
          return false;
        }
      };

      const applyLoadedCatalog = (rawAlbums: any[], rawTracks: any[]) => {
        const admin = isAdminViewer();
        const isRowHidden = (row: any) =>
          row?.isHidden === true || row?.is_hidden === 1 || row?.is_hidden === true || row?.is_hidden === '1';

        const visibleAlbums: Album[] = admin
          ? rawAlbums
          : rawAlbums.filter((a) => !isRowHidden(a));

        const hiddenAlbumIds = new Set(
          rawAlbums.filter((a) => isRowHidden(a)).map((a) => String(a.id))
        );
        const hiddenAlbumTitles = new Set(
          rawAlbums.filter((a) => isRowHidden(a)).map((a) => String(a.title || '').toLowerCase().trim())
        );

        const normalizedAll = rawTracks.map(normalizeTrack);
        const visibleTracks: Track[] = admin
          ? normalizedAll
          : normalizedAll.filter((t: any) => {
              if (isRowHidden(t)) return false;
              // Allow non-hidden Christmas album tracks when accessed via direct/share link even if the album is hidden from public catalog
              if (isChristmasAlbumTrack(t)) return true;
              if (t.albumId !== undefined && hiddenAlbumIds.has(String(t.albumId))) return false;
              if (t.album && hiddenAlbumTitles.has(String(t.album).toLowerCase().trim())) return false;
              return true;
            });

        setTracks(visibleTracks);
        if (visibleAlbums.length > 0) {
          setAlbums(visibleAlbums);
          const urlAlbumParam =
            new URLSearchParams(window.location.search).get('album')?.trim() ||
            parseAlbumPathRoute().albumParam;
          const matchedUrlAlbum = urlAlbumParam
            ? visibleAlbums.find(
                (a) =>
                  String(a.id) === urlAlbumParam ||
                  a.title.toLowerCase() === urlAlbumParam.toLowerCase() ||
                  slugifyAlbumTitle(a.title) === slugifyAlbumTitle(urlAlbumParam) ||
                  a.title.toLowerCase().includes(urlAlbumParam.toLowerCase())
              )
            : null;
          setSelectedAlbum((prev) => matchedUrlAlbum?.title || prev || visibleAlbums[0].title);
        }
      };

      // Source 1: Direct TransIP Database Bridge (/api/music_database.php?action=get_catalog)
      try {
        const bridgeUrl = localStorage.getItem('transip_music_api_url') || '/api/music_database.php';
        const apiKey = localStorage.getItem('transip_music_api_key') || 'music-secret-key-paul-2026';
        const targetUrl = bridgeUrl.includes('?') ? `${bridgeUrl}&action=get_catalog` : `${bridgeUrl}?action=get_catalog`;
        let res = await fetch(targetUrl, {
          cache: 'no-store',
          headers: { 'X-API-Key': apiKey }
        });
        let contentType = res.headers.get('content-type') || '';
        if (!res.ok || !contentType.includes('application/json')) {
          res = await fetch('https://paulvangeenen.nl/api/music_database.php?action=get_catalog', {
            cache: 'no-store',
            headers: { 'X-API-Key': apiKey }
          });
          contentType = res.headers.get('content-type') || '';
        }
        if (res.ok && contentType.includes('application/json')) {
          const data: any = await res.json();
          if (isMounted && data.success && data.tracks && data.tracks.length > 0) {
            applyLoadedCatalog(Array.isArray(data.albums) ? data.albums : [], data.tracks);
            if (data.startupPortrait) setStartupPortrait(sanitizeMediaUrl(data.startupPortrait) || data.startupPortrait);
            if (data.startupLandscape) setStartupLandscape(sanitizeMediaUrl(data.startupLandscape) || data.startupLandscape);
            if (data.startupPortraitMov) setStartupPortraitMov(sanitizeMediaUrl(data.startupPortraitMov) || data.startupPortraitMov);
            if (data.startupLandscapeMov) setStartupLandscapeMov(sanitizeMediaUrl(data.startupLandscapeMov) || data.startupLandscapeMov);
            if (data.startupAudio) setStartupAudio(sanitizeMediaUrl(data.startupAudio) || data.startupAudio);
            loadedSuccessfully = true;
          }
        }
      } catch (e) {
        console.warn('[Music] Direct DB bridge fetch failed, trying proxy endpoint...', e);
      }

      // Source 2: Backend DB Proxy (/api/music/tracks)
      if (!loadedSuccessfully) {
        try {
          const res = await fetch(`/api/music/tracks?t=${Date.now()}`, { cache: 'no-store' });
          const contentType = res.headers.get('content-type') || '';
          if (res.ok && contentType.includes('application/json')) {
            const data: any = await res.json();
            if (isMounted && data.tracks && data.tracks.length > 0) {
              applyLoadedCatalog(Array.isArray(data.albums) ? data.albums : [], data.tracks);
              if (data.startupPortrait) setStartupPortrait(data.startupPortrait);
              if (data.startupLandscape) setStartupLandscape(data.startupLandscape);
              if (data.startupPortraitMov) setStartupPortraitMov(data.startupPortraitMov);
              if (data.startupLandscapeMov) setStartupLandscapeMov(data.startupLandscapeMov);
              if (data.startupAudio) setStartupAudio(data.startupAudio);
              loadedSuccessfully = true;
            }
          }
        } catch (e) {
          console.warn('[Music] Could not fetch tracks from server API:', e);
        }
      }

      if (isMounted) setLoadingTracks(false);
    }
    loadTracks();
    return () => { isMounted = false; };
  }, []);

  // Helper to strictly match track by query or identifier with exact equality prioritized
  const findTrackMatch = (searchVal: string): number => {
    if (!searchVal || !tracks || tracks.length === 0) return -1;
    const target = searchVal.toLowerCase().trim();
    if (!target) return -1;

    // 1. Exact match on id or folderName
    let idx = tracks.findIndex(t => t.id.toLowerCase() === target || t.folderName.toLowerCase() === target);
    if (idx !== -1) return idx;

    // 2. Exact match on title
    idx = tracks.findIndex(t => t.title.toLowerCase() === target);
    if (idx !== -1) return idx;

    // 3. Exact match on order (e.g. "006")
    idx = tracks.findIndex(t => t.order.toLowerCase() === target);
    if (idx !== -1) return idx;

    // 4. Exact match on space/dash normalized title or folderName
    const normTarget = target.replace(/[\s\-_]+/g, '');
    idx = tracks.findIndex(t => 
      t.title.toLowerCase().replace(/[\s\-_]+/g, '') === normTarget ||
      t.folderName.toLowerCase().replace(/[\s\-_]+/g, '') === normTarget
    );
    if (idx !== -1) return idx;

    // 5. StartsWith match on id/folderName/title
    idx = tracks.findIndex(t => 
      t.id.toLowerCase().startsWith(target) || 
      t.folderName.toLowerCase().startsWith(target) ||
      t.title.toLowerCase().startsWith(target)
    );
    if (idx !== -1) return idx;

    // 6. Substring match as last resort
    return tracks.findIndex(t => 
      t.folderName.toLowerCase().includes(target) ||
      t.title.toLowerCase().includes(target)
    );
  };

  // Construct encrypted YouTube-style share URL (e.g. /music?v=x7K9p2M)
  const getCleanSharePath = (track: Track, format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video') => {
    const rawPath = window.location.pathname;
    let basePath = '/music';
    if (rawPath.toLowerCase().startsWith('/@music')) {
      basePath = '/@music';
    }
    const uniqueTrackId = track.id || track.folderName || track.title;
    const encryptedCode = encodeShareCode(uniqueTrackId, format);
    return `${basePath}?v=${encryptedCode}`;
  };

  const getCleanShareUrl = (track: Track, format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video') => {
    return `https://lionbooks.nl${getCleanSharePath(track, format)}`;
  };

  const getAlbumShareUrl = (album: Album) => {
    const slug = slugifyAlbumTitle(album.title || String(album.id));
    return `https://lionbooks.nl/album/${slug}`;
  };

  // Handle incoming share URLs (encrypted ?v=... codes, legacy ?track=...&format=..., and path parameters)
  useEffect(() => {
    if (loadingTracks) return;
    if (tracks.length === 0) {
      if (awaitingDirectTrackMatch) setAwaitingDirectTrackMatch(false);
      return;
    }
    if (initialSharedHandledRef.current) return;

    const urlParams = new URLSearchParams(window.location.search);
    const albPathRoute = parseAlbumPathRoute();
    const encryptedVParam = urlParams.get('v');
    const trackParam = urlParams.get('track');
    const formatParam = urlParams.get('format') as 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video' | null;
    const mediaParam = (urlParams.get('media') || albPathRoute.mediaParam || '').toLowerCase();
    const playParam = (urlParams.get('play') || albPathRoute.playParam || '').toLowerCase();
    const startParam = urlParams.get('start') || albPathRoute.startParam;
    const guidParamGlobal = urlParams.get('guid') || urlParams.get('code') || albPathRoute.guidParam;

    // Indien de link een geldige luisterpas (GUID) bevat naast een album of track, activeer deze direct op de achtergrond (zonder te her-vergrendelen)
    if (guidParamGlobal && albums.length > 0 && (urlParams.get('album') || albPathRoute.albumParam || encryptedVParam || trackParam)) {
      applyBookGuidCode(guidParamGlobal, albums, true);
    }

    let matchedIdx = -1;
    let matchedFormat: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video' = 'mp3';

    // 1. Check YouTube-style encrypted share parameter (?v=...)
    if (encryptedVParam) {
      const decoded = decodeShareCode(encryptedVParam);
      if (decoded) {
        matchedIdx = findTrackMatch(decoded.trackIdentifier);
        matchedFormat = decoded.format;
      }
    }

    // 2. Fallback: Check legacy query parameters (?track=...&format=...) for full backward compatibility
    if (matchedIdx === -1 && trackParam) {
      const searchVal = decodeURIComponent(trackParam).toLowerCase().trim();
      matchedIdx = findTrackMatch(searchVal);
      if (formatParam && ['mp3', 'audiobook', 'podcast', 'reflection', 'video'].includes(formatParam)) {
        matchedFormat = formatParam;
      }
    }

    // 3. Fallback: Check path parameters (/music/001 or /music/001/audiobook)
    if (matchedIdx === -1) {
      const rawPathname = window.location.pathname;
      const segments = rawPathname
        .split('/')
        .filter(Boolean)
        .map(s => decodeURIComponent(s).toLowerCase().trim());

      const musicSegIdx = segments.findIndex(s => s === 'music' || s === '@music');
      const pathArgs = musicSegIdx !== -1 ? segments.slice(musicSegIdx + 1) : segments;

      if (pathArgs.length > 0) {
        const trackSlug = pathArgs[0];
        const formatSlug = pathArgs[1];

        matchedIdx = findTrackMatch(trackSlug);

        if (formatSlug) {
          if (formatSlug === 'audiobook' || formatSlug === 'audioboek') matchedFormat = 'audiobook';
          else if (formatSlug === 'reflection' || formatSlug === 'reflectie') matchedFormat = 'reflection';
          else if (formatSlug === 'video') matchedFormat = 'video';
          else matchedFormat = 'mp3';
        }
      }
    }

    // 4. Fallback bij onbekende QR-/barcode-scan of niet-herkende trackparameter:
    // speel altijd "Ginger’s Prologue.mp3" in "078 Ginger’s Prologue"
    if (matchedIdx === -1 && (encryptedVParam || trackParam || urlParams.get('qr') === '1')) {
      let fallbackIdx = findTrackMatch('078 Ginger’s Prologue');
      if (fallbackIdx === -1) fallbackIdx = findTrackMatch("Ginger's Prologue");
      if (fallbackIdx === -1) fallbackIdx = findTrackMatch('078');
      if (fallbackIdx !== -1) {
        matchedIdx = fallbackIdx;
        matchedFormat = 'mp3';
      }
    }

    if (matchedIdx !== -1) {
      const matchedTrackForFmt = tracks[matchedIdx];
      const hasAnyVideo = Boolean(matchedTrackForFmt.videoMov || matchedTrackForFmt.videoPortrait || matchedTrackForFmt.videoLandscape);
      if (mediaParam === 'audio') {
        matchedFormat = 'mp3';
      } else if (mediaParam === 'video' && hasAnyVideo) {
        matchedFormat = 'video';
      } else if (mediaParam === 'audiobook' && matchedTrackForFmt.audiobook) {
        matchedFormat = 'audiobook';
      } else if (mediaParam === 'reflection' && matchedTrackForFmt.reflection) {
        matchedFormat = 'reflection';
      } else if (isChristmasAlbumTrack(matchedTrackForFmt) && hasAnyVideo) {
        matchedFormat = 'video';
      }
      initialSharedHandledRef.current = true;
      setAwaitingDirectTrackMatch(false);
      setCurrentTrackIndex(matchedIdx);
      setSelectedFormat(matchedFormat);
      // QR scans and direct track links play in single mode unless play=repeat / play=album was requested
      if (playParam === 'repeat' || playParam === 'one') {
        setLoopMode('one');
      } else if (playParam === 'album' || playParam === 'all') {
        setLoopMode('all');
      } else if (playParam === 'once') {
        setLoopMode('all');
        albumPlayOnceRef.current = true;
      } else {
        setLoopMode('off');
      }

      const hasUnlockParam = urlParams.get('unlock') === '1' || urlParams.get('unlock') === 'true';
      const hasCeremonyDone = urlParams.get('ceremony') === 'done';

      // Replace ugly URL parameters in the browser address bar with clean route URL
      const matchedTrack = tracks[matchedIdx];
      let shouldRunUnlockCeremony = hasUnlockParam && !hasCeremonyDone;

      const songTitleParam = urlParams.get('songTitle')?.trim();
      if (songTitleParam && matchedTrack) {
        setQrSongTitleOverride({ trackId: matchedTrack.id, title: songTitleParam });
      }

      if (matchedTrack) {
        if (matchedTrack.album) {
          setSelectedAlbum(matchedTrack.album);
        }

        // Check album lock config and whether this track was already unlocked
        const matchedAlbumCfg = albums.find(
          a => (matchedTrack.albumId && String(a.id) === String(matchedTrack.albumId)) ||
               a.title.toLowerCase() === (matchedTrack.album || 'Muzikale Krabbels').toLowerCase()
        ) || null;
        const albumTracksForMatch = tracks.filter(
          t => (t.album || 'Muzikale Krabbels').toLowerCase() === (matchedTrack.album || 'Muzikale Krabbels').toLowerCase()
        );
        const idxInAlb = albumTracksForMatch.findIndex(t => t.id === matchedTrack.id);
        const wasAlreadyUnlocked = isTrackUnlocked(matchedTrack, idxInAlb !== -1 ? idxInAlb : 99, undefined, matchedAlbumCfg);
        setUnlockCeremonyWasAlreadyUnlocked(wasAlreadyUnlocked);
        const albumHasLocks = isAlbumLocksEnabled(matchedAlbumCfg);

        // Permanently unlock this track in the reader's browser localStorage (skip in visitor preview mode unless ?unlock=1)
        if (!isVisitorPreviewUrl()) {
          unlockTrack(matchedTrack);
        }

        if (!hasCeremonyDone && isLockSystemEnabled() && albumHasLocks && (hasUnlockParam || (!wasAlreadyUnlocked && !isVisitorPreviewUrl()))) {
          shouldRunUnlockCeremony = true;
        } else {
          shouldRunUnlockCeremony = false;
        }
        // Kerstnummers of geconfigureerde sociale deellinks zonder ?unlock=1: geen slot-ceremonie
        if (isChristmasAlbumTrack(matchedTrack) || (!hasUnlockParam && isVisitorPreviewUrl())) {
          shouldRunUnlockCeremony = false;
        }

        if (window.history && window.history.replaceState && !isVisitorPreviewUrl()) {
          const cleanPath = getCleanSharePath(matchedTrack, matchedFormat);
          window.history.replaceState({}, '', cleanPath);
        }
      }

      // Bypass startup/splash directly into player mode for shared/QR links
      setPhase('player');
      setShowNavBar(false);

      const launchSharedPlayback = () => {
      if (shouldRunUnlockCeremony) {
        // Filmische Unlock-ervaring:
        // 1. Slot verschijnt op zwart scherm (indien nog niet unlocked)
        // 2. Slot rammelt en klikt open met geluid
        // 3. Album-cover van de SoundTrack fade in en blijft 5 seconden staan
        // 4. Cover fade uit & muziekspeler start het nummer in single mode (1x)
        unlockCeremonyTimersRef.current.forEach(t => clearTimeout(t));
        unlockCeremonyTimersRef.current = [];
        isUnlockCeremonyActiveRef.current = true;
        setUnlockCeremonyPhase('locked');

        const t1 = setTimeout(() => {
          setUnlockCeremonyPhase('rattling');
          playLockUnlockSound();
        }, 320);

        const t2 = setTimeout(() => {
          setUnlockCeremonyPhase('opening');
        }, 950);

        const t3 = setTimeout(() => {
          setUnlockCeremonyPhase('cover-in');
        }, 1600);

        const t4 = setTimeout(() => {
          setUnlockCeremonyPhase('fading-out');
        }, 6600); // 5 seconds hold of soundtrack cover

        const t5 = setTimeout(() => {
          isUnlockCeremonyActiveRef.current = false;
          setUnlockCeremonyPhase('idle');
          playTrack(matchedIdx, matchedFormat, true);
        }, 7650);

        unlockCeremonyTimersRef.current = [t1, t2, t3, t4, t5];
      } else {
        playTrack(matchedIdx, matchedFormat, true);
      }

      // Als iemand op de site komt met een link naar een track/video (o.a. via QR-code):
      // Altijd fullscreen tonen in de positie waarin het device (tablet/telefoon/desktop) zich dan bevindt.
      const isVideoLink = matchedFormat === 'video' || (matchedTrack && getEffectiveFormat(matchedTrack, matchedFormat) === 'video');
      const isQrEntry = urlParams.get('qr') === '1' || urlParams.get('ceremony') === 'done' || urlParams.get('single') === '1';
      if (isVideoLink) {
        isDirectVideoRequested.current = true;
        if (!playParam) {
          setLoopMode('off');
        }
      }
      setDesktopViewMode('fullscreen');
      setOrientation(getDeviceOrientation());
      if (isQrEntry) {
        enterBrowserFullscreenSafely();
      }
      };

      if (encryptedVParam) {
        // Gedeelde link: eerst een tik vragen (nodig voor geluid op iPhone/iPad), daarna starten binnen dat gebaar
        shareTapGateActiveRef.current = true;
        shareTapGateActionRef.current = launchSharedPlayback;
        setShareTapGateTrackIdx(matchedIdx);
      } else {
        shareTapGateActiveRef.current = false;
        launchSharedPlayback();
      }
    } else {
      // Check if direct album URL parameter was specified (?album=... or /album/<slug>) or standalone GUID parameter (?guid=...)
      const albumParam = urlParams.get('album') || albPathRoute.albumParam;
      const guidParam = urlParams.get('guid') || urlParams.get('code') || albPathRoute.guidParam;
      if (guidParam && !albumParam && albums.length > 0) {
        const res = applyBookGuidCode(guidParam, albums);
        if (res.action !== 'invalid') {
          if (res.albumTitle) {
            setSelectedAlbum(res.albumTitle);
          }
          setGuidFeedback({
            status: res.action === 'relocked' ? 'relocked' : 'success',
            message: res.message
          });
          setShowGuidModal(true);
          setPhase('list');
        }
      }
      if (albumParam) {
        initialSharedHandledRef.current = true;
        const decodedAlb = decodeURIComponent(albumParam).trim();
        const found = albums.find(
          a =>
            String(a.id).toLowerCase() === decodedAlb.toLowerCase() ||
            a.title.toLowerCase() === decodedAlb.toLowerCase() ||
            slugifyAlbumTitle(a.title) === slugifyAlbumTitle(decodedAlb) ||
            a.title.toLowerCase().includes(decodedAlb.toLowerCase())
        );
        const targetAlbumTitle = found ? found.title : decodedAlb;
        setSelectedAlbum(targetAlbumTitle);
        setLoopMode('all');
        albumPlayOnceRef.current = playParam === 'once';

        const preferredAlbumFormat: 'mp3' | 'video' = mediaParam === 'audio' ? 'mp3' : 'video';
        setSelectedFormat(preferredAlbumFormat);

        const albumTracks = tracks
          .filter(
            t =>
              (t.album || '').toLowerCase() === targetAlbumTitle.toLowerCase() ||
              (found && String(t.albumId) === String(found.id))
          )
          .sort((a, b) => {
            const orderA = a.albumOrder !== undefined ? a.albumOrder : a.order;
            const orderB = b.albumOrder !== undefined ? b.albumOrder : b.order;
            if (orderA !== undefined && orderB !== undefined) {
              const numA = parseInt(String(orderA), 10);
              const numB = parseInt(String(orderB), 10);
              if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
                return numA - numB;
              }
            }
            return 0;
          });

        const unlockedInAlbum = albumTracks.filter((tr, idx) =>
          isTrackUnlocked(tr, idx, undefined, found || null)
        );

        // Als het album volledig op slot zit voor deze bezoeker (0 vrije tracks), toon direct de tracklijst met de dichte slotjes
        if (albumTracks.length > 0 && unlockedInAlbum.length === 0) {
          shareTapGateActiveRef.current = false;
          setPhase('list');
        } else {
          let chosenTrack: Track | undefined = undefined;
          if (startParam) {
            const cleanStart = decodeURIComponent(startParam).trim().toLowerCase();
            chosenTrack = unlockedInAlbum.find(
              tr =>
                String(tr.id).toLowerCase() === cleanStart ||
                (tr.order || '').toLowerCase() === cleanStart ||
                tr.title.toLowerCase() === cleanStart ||
                (tr.folderName || '').toLowerCase() === cleanStart
            );
          }
          if (!chosenTrack) {
            chosenTrack = unlockedInAlbum[0] || albumTracks[0];
          }

          const startIdx = chosenTrack ? tracks.findIndex(t => t.id === chosenTrack!.id) : -1;

          if (startIdx !== -1 && tracks[startIdx]) {
            // Gedeelde album-link: toon eerst de vierkante albumhoes met de startknop (stil, zonder intro-tune)
            shareTapGateActiveRef.current = true;
            setCurrentTrackIndex(startIdx);
            setPhase('player');
            setIsAlbumTapGate(true);
            shareTapGateActionRef.current = () => {
              setLoopMode('all');
              setDesktopViewMode('fullscreen');
              setOrientation(getDeviceOrientation());
              shouldAutoPlayRef.current = true;
              if (preferredAlbumFormat === 'video' && getEffectiveFormat(tracks[startIdx], 'video') === 'video') {
                isDirectVideoRequested.current = true;
              }
              playTrack(startIdx, preferredAlbumFormat);
            };
            setShareTapGateTrackIdx(startIdx);
          } else {
            shareTapGateActiveRef.current = false;
            setPhase('list');
          }
        }
      }
      if (awaitingDirectTrackMatch) {
        setAwaitingDirectTrackMatch(false);
      }
    }
  }, [loadingTracks, tracks, albums]);

  const copyToClipboard = (text: string) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(() => setShareToast('Link gekopieerd naar klembord!'))
        .catch(() => fallbackCopyTextToClipboard(text));
    } else {
      fallbackCopyTextToClipboard(text);
    }
  };

  const fallbackCopyTextToClipboard = (text: string) => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.left = '-9999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setShareToast('Link gekopieerd naar klembord!');
    } catch (err) {
      setShareToast('Kon link niet kopiëren');
    }
  };

  const handleShareTrack = () => {
    setCopiedLinkState(false);
    // Als je vanuit een album luistert (bijv. ?album=... of Lijst herhalen), open standaard "Deel Album" (met tabblad om naar 1 nummer te wisselen)
    if (isDirectAlbumRequested.current || loopMode === 'all') {
      const trk = tracks[currentTrackIndex] || tracks[0];
      const matchedAlb = trk
        ? albums.find(
            a =>
              (trk.albumId && String(a.id) === String(trk.albumId)) ||
              a.title.toLowerCase() === (trk.album || selectedAlbum || '').toLowerCase()
          )
        : null;
      if (matchedAlb) {
        setSharingAlbum(matchedAlb);
        return;
      }
    }
    setShowShareModal(true);
  };

  // Active startup video check based on current orientation
  const activeStartupVideo = orientation === 'portrait' ? startupPortraitMov : startupLandscapeMov;
  const isStartupVideoActive = Boolean(activeStartupVideo && !startupVideoFailed[orientation]);

  // Clean transition from startup phase to albums view
  const endStartupPhase = () => {
    if (introAudioRef.current) {
      try {
        introAudioRef.current.pause();
        introAudioRef.current.currentTime = 0;
      } catch (e) {}
    }
    setPhase('albums');
  };

  // Flag to ensure startup intro triggers reliably on load
  const hasTriggeredStartupIntro = useRef(false);

  // Play intro.mp3 when opening Music page (ONLY if NOT requested via direct track link)
  // The intro mp3 stops immediately when transitioning or when another track starts
  useEffect(() => {
    if (!isDirectTrackRequested.current && !isDirectAlbumRequested.current && !hasTriggeredStartupIntro.current) {
      hasTriggeredStartupIntro.current = true;
      if (introAudioRef.current) {
        introAudioRef.current.currentTime = 0;
        introAudioRef.current.volume = isMuted ? 0 : volume;
        const p = introAudioRef.current.play();
        if (p !== undefined) {
          p.catch((err) => {
            console.log('[Music] Startup intro.mp3 autoplay deferred until user interaction:', err);
          });
        }
      }
    }
  }, []);

  // Cleanup on unmount: stop all audio, video, and detach from equalizer
  useEffect(() => {
    return () => {
      if (introAudioRef.current) {
        try {
          introAudioRef.current.pause();
          introAudioRef.current.currentTime = 0;
        } catch (e) {}
      }
      if (audioRefA.current) {
        try {
          audioRefA.current.pause();
          audioRefA.current.currentTime = 0;
          audioRefA.current.removeAttribute('src');
          equalizerEngine.detachMediaElement(audioRefA.current);
        } catch (e) {}
      }
      if (audioRefB.current) {
        try {
          audioRefB.current.pause();
          audioRefB.current.currentTime = 0;
          audioRefB.current.removeAttribute('src');
          equalizerEngine.detachMediaElement(audioRefB.current);
        } catch (e) {}
      }
      if (videoRef.current) {
        try {
          videoRef.current.pause();
          videoRef.current.currentTime = 0;
          equalizerEngine.detachMediaElement(videoRef.current);
        } catch (e) {}
      }
    };
  }, []);

  // Startup splash timer:
  // If video is active, onEnded will trigger transition to 'albums'.
  // A safety timer (12s) prevents getting stuck if autoplay is blocked or video stalls.
  // If static JPG is active, 7-second timer with progress bar triggers the transition.
  useEffect(() => {
    if (phase !== 'startup' || isDirectTrackRequested.current) return;

    const timeoutDuration = isStartupVideoActive ? 12000 : 7000;
    const timer = setTimeout(() => {
      endStartupPhase();
    }, timeoutDuration);

    return () => clearTimeout(timer);
  }, [phase, isStartupVideoActive]);

  // 7-second idle timer when browsing albums/tracks while music is playing => return to 'player' view
  useEffect(() => {
    if (!isPlaying) return;
    if (phase !== 'albums' && phase !== 'list') return;

    let timer: NodeJS.Timeout;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setPhase('player');
      }, 7000);
    };

    resetTimer();

    const handleActivity = () => {
      resetTimer();
    };

    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('mousedown', handleActivity, { passive: true });
    window.addEventListener('touchstart', handleActivity, { passive: true });
    window.addEventListener('touchmove', handleActivity, { passive: true });
    window.addEventListener('keydown', handleActivity, { passive: true });
    window.addEventListener('scroll', handleActivity, { passive: true });

    return () => {
      clearTimeout(timer);
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('mousedown', handleActivity);
      window.removeEventListener('touchstart', handleActivity);
      window.removeEventListener('touchmove', handleActivity);
      window.removeEventListener('keydown', handleActivity);
      window.removeEventListener('scroll', handleActivity);
    };
  }, [isPlaying, phase]);

  // Handle current background image calculation with smooth crossfade
  // While awaiting direct track resolution (?track=... / QR scan), never fall back to tracks[0] ("Leeuw")
  const currentTrack = awaitingDirectTrackMatch ? undefined : (tracks[currentTrackIndex] || tracks[0]);

  // Memoized albums strictly respecting the order in tracks.json (or explicit album.order)
  const orderedAlbums = React.useMemo(() => {
    return [...albums].sort((a, b) => {
      if (a.order !== undefined && b.order !== undefined) {
        const numA = parseInt(String(a.order), 10);
        const numB = parseInt(String(b.order), 10);
        if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
          return numA - numB;
        }
      }
      return 0; // Preserve exact array sequence in tracks.json
    });
  }, [albums]);

  // Synchronize landscape album index when selectedAlbum or orderedAlbums changes
  useEffect(() => {
    if (selectedAlbum && orderedAlbums.length > 0) {
      const idx = orderedAlbums.findIndex(a => a.title.toLowerCase() === selectedAlbum.toLowerCase());
      if (idx !== -1) {
        setLandscapeAlbumIndex(idx);
      }
    }
  }, [selectedAlbum, orderedAlbums]);

  // Memoized tracks belonging to the currently selected album strictly respecting the order in tracks.json
  const currentAlbumTracks = React.useMemo(() => {
    let filtered = tracks;
    if (selectedAlbum && selectedAlbum !== 'Alle Nummers' && selectedAlbum !== 'Alle') {
      filtered = tracks.filter(t => (t.album || 'Muzikale Krabbels').toLowerCase() === selectedAlbum.toLowerCase());
    }
    const listToUse = filtered.length > 0 ? filtered : tracks;
    return [...listToUse].sort((a, b) => {
      const orderA = a.albumOrder !== undefined ? a.albumOrder : a.order;
      const orderB = b.albumOrder !== undefined ? b.albumOrder : b.order;
      if (orderA !== undefined && orderB !== undefined) {
        const numA = parseInt(String(orderA), 10);
        const numB = parseInt(String(orderB), 10);
        if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
          return numA - numB;
        }
      }
      return 0; // Preserve exact array sequence in tracks.json
    });
  }, [tracks, selectedAlbum]);

  // Split currentAlbumTracks into unlocked and locked tracks based on SQL album lock config (locks_enabled, free_track_1, free_track_2) + QR localStorage
  const { unlockedAlbumTracks, lockedAlbumTracks } = React.useMemo(() => {
    const unlocked: { track: Track; albumIdx: number }[] = [];
    const locked: { track: Track; albumIdx: number }[] = [];
    currentAlbumTracks.forEach((tr, idx) => {
      const albCfg = albums.find(
        a => (tr.albumId && String(a.id) === String(tr.albumId)) ||
             a.title.toLowerCase() === (tr.album || selectedAlbum || 'Muzikale Krabbels').toLowerCase()
      ) || null;
      if (isTrackUnlocked(tr, idx, lockSystemActive, albCfg)) {
        unlocked.push({ track: tr, albumIdx: idx });
      } else {
        locked.push({ track: tr, albumIdx: idx });
      }
    });
    return { unlockedAlbumTracks: unlocked, lockedAlbumTracks: locked };
  }, [currentAlbumTracks, albums, selectedAlbum, lockSystemActive, unlockedRevision]);

  // Keep landscapeTrackInListIndex synchronized when album or playing track changes
  useEffect(() => {
    setLandscapeTrackInListIndex(0);
  }, [selectedAlbum]);

  useEffect(() => {
    if (tracks[currentTrackIndex] && unlockedAlbumTracks.length > 0) {
      const idxInUnlocked = unlockedAlbumTracks.findIndex(item => item.track.id === tracks[currentTrackIndex]?.id);
      if (idxInUnlocked !== -1) {
        setLandscapeTrackInListIndex(idxInUnlocked);
      }
    }
  }, [currentTrackIndex, unlockedAlbumTracks, tracks]);

  const getTrackBgImage = (track: Track | undefined, orient: 'portrait' | 'landscape') => {
    if (!track) return orient === 'portrait' ? startupPortrait : startupLandscape;
    if (orient === 'portrait') {
      return track.portraitJpg || startupPortrait || track.landscapeJpg;
    } else {
      return track.landscapeJpg || startupLandscape || track.portraitJpg;
    }
  };

  // Tracks zonder eigen landscape/portrait JPG — of tracks met een eigen multi-stage audio-ervaring (background.mp3 / introWav / outroWav) —
  // gebruiken hun MP4 als gedempte, loepende achtergrond bij de MP3 zodat het volledige audio-algoritme altijd blijft draaien
  const isAmbientLoopVideoTrack = (track: Track | undefined, orient: 'portrait' | 'landscape'): boolean => {
    if (!track) return false;
    const hasVideo = Boolean(track.videoMov || track.videoPortrait || track.videoLandscape);
    if (!hasVideo) return false;
    if (track.backgroundAudio || track.introWav || track.outroWav) return true;
    const hasOrientationJpg =
      orient === 'landscape'
        ? Boolean(track.landscapeJpg)
        : Boolean(track.portraitJpg && track.portraitJpg !== track.coverJpg);
    return !hasOrientationJpg;
  };

  // Calculate effective format for a track based on user preference (sticky mode)
  const getEffectiveFormat = (track: Track | undefined, preferredFormat: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video') => {
    if (!track) return 'mp3';
    if (preferredFormat === 'video' && (track.videoMov || track.videoPortrait || track.videoLandscape)) {
      if (isAmbientLoopVideoTrack(track, orientation)) return 'mp3';
      return 'video';
    }
    if (preferredFormat === 'audiobook' && (track.audiobook || track.audiobooks)) return 'audiobook';
    if (preferredFormat === 'podcast' && (track.podcast || track.podcasts)) return 'podcast';
    if (preferredFormat === 'reflection' && track.reflection) return 'reflection';
    return 'mp3';
  };

  // Taal voor gesproken content (audiobook & podcast):
  // Volgt de gekozen ondertitel wanneer ondertitels aan staan, anders de taal van het land (musicLang)
  const getSpokenContentLanguage = (): 'NL' | 'EN' | 'ES' => {
    if (subtitlesEnabled) {
      if (subtitleLang === 'NL') return 'NL';
      if (subtitleLang === 'ES') return 'ES';
      return 'EN';
    }
    if (musicLang === 'nl') return 'NL';
    if (musicLang === 'es') return 'ES';
    return 'EN';
  };

  const resolveLocalizedSpokenUrl = (
    singleUrl: string | undefined,
    langMap: { NL?: string; EN?: string; ES?: string; GB?: string } | undefined,
    spokenLang: 'NL' | 'EN' | 'ES'
  ): string | undefined => {
    if (langMap) {
      if (spokenLang === 'NL' && langMap.NL) return langMap.NL;
      if (spokenLang === 'ES' && langMap.ES) return langMap.ES;
      if (spokenLang === 'EN' && (langMap.EN || langMap.GB)) return langMap.EN || langMap.GB;
      return singleUrl || langMap.NL || langMap.EN || langMap.GB || langMap.ES;
    }
    return singleUrl;
  };

  const getAudiobookUrl = (track: Track | undefined): string | undefined => {
    if (!track) return undefined;
    return resolveLocalizedSpokenUrl(track.audiobook, track.audiobooks, getSpokenContentLanguage());
  };

  const getPodcastUrl = (track: Track | undefined): string | undefined => {
    if (!track) return undefined;
    return resolveLocalizedSpokenUrl(track.podcast, track.podcasts, getSpokenContentLanguage());
  };

  // Handle media URL retrieval based on effective format & current device orientation
  const getMediaUrl = (track: Track | undefined, format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video') => {
    if (!track) return undefined;
    if (format === 'video') {
      if (orientation === 'portrait') {
        return track.videoPortrait || track.videoMov || track.videoLandscape;
      }
      return track.videoLandscape || track.videoMov || track.videoPortrait;
    }
    if (format === 'audiobook') {
      const abUrl = getAudiobookUrl(track);
      if (abUrl) return abUrl;
    }
    if (format === 'podcast') {
      const pcUrl = getPodcastUrl(track);
      if (pcUrl) return pcUrl;
    }
    if (format === 'reflection' && track.reflection) return track.reflection;
    return track.mp3;
  };

  const getInitialPlaybackMedia = (
    track: Track | undefined,
    format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video'
  ): { url: string | undefined; stage: TrackAudioStage } => {
    if (format === 'mp3' && track?.introWav) {
      return { url: track.introWav, stage: 'introWav' };
    }
    return { url: getMediaUrl(track, format), stage: 'mp3' };
  };

  const getCurrentStageMediaUrl = (
    track: Track | undefined,
    format: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video'
  ): string | undefined => {
    if (format === 'mp3') {
      if (trackAudioStageRef.current === 'introWav' && track?.introWav) return track.introWav;
      if (trackAudioStageRef.current === 'outroWav' && track?.outroWav) return track.outroWav;
    }
    return getMediaUrl(track, format);
  };

  const effectiveFormat = getEffectiveFormat(currentTrack, selectedFormat);
  const isVideo = effectiveFormat === 'video';
  const effectiveOrientation = orientation;
  const currentMediaUrl = currentTrack ? getMediaUrl(currentTrack, effectiveFormat) : undefined;

  // Subtitle resolution for current track
  const availableSubtitles: Record<string, string | undefined> = React.useMemo(() => {
    if (currentTrack?.subtitles && Object.keys(currentTrack.subtitles).length > 0) {
      return currentTrack.subtitles;
    }
    // Auto-fallback for 010 the Echo screams or tracks matching folder naming
    const folder = currentTrack?.folderName || currentTrack?.id || '';
    if (folder.toLowerCase().includes('010') || folder.toLowerCase().includes('echo screams')) {
      return {
        GB: '/@music/010%20the%20Echo%20screams/the%20Echo%20Screams-EN.srt',
        EN: '/@music/010%20the%20Echo%20screams/the%20Echo%20Screams-EN.srt',
        NL: '/@music/010%20the%20Echo%20screams/the%20Echo%20Screams-NL.srt'
      };
    }
    return {};
  }, [currentTrack]);

  const hasSubtitles = Object.keys(availableSubtitles).length > 0;
  const hasMultilingualSpokenContent = Boolean(
    currentTrack?.audiobooks?.NL ||
    currentTrack?.audiobooks?.EN ||
    currentTrack?.audiobooks?.GB ||
    currentTrack?.audiobooks?.ES ||
    currentTrack?.podcasts?.NL ||
    currentTrack?.podcasts?.EN ||
    currentTrack?.podcasts?.GB ||
    currentTrack?.podcasts?.ES
  );
  // Subtitle selector (CC) is always available when subtitles or multilingual spoken content exist
  const canSelectSubtitles = hasSubtitles || hasMultilingualSpokenContent;
  // Song subtitle lines are never shown during reflections, audiobooks or podcasts
  const areSubtitlesAvailableInCurrentView =
    hasSubtitles && effectiveFormat !== 'reflection' && effectiveFormat !== 'audiobook' && effectiveFormat !== 'podcast';

  // If user preferred language is available, use it; otherwise fallback to other available subtitle
  const activeSubtitleUrl = availableSubtitles[subtitleLang]
    || (subtitleLang === 'GB'
      ? (availableSubtitles.EN || availableSubtitles.NL || availableSubtitles.ES)
      : subtitleLang === 'ES'
      ? (availableSubtitles.NL || availableSubtitles.GB || availableSubtitles.EN)
      : (availableSubtitles.NL || availableSubtitles.GB || availableSubtitles.EN || availableSubtitles.ES))
    || Object.values(availableSubtitles)[0];
  const activeSubtitleLang: 'GB' | 'NL' | 'ES' =
    subtitleLang === 'NL' && availableSubtitles.NL
      ? 'NL'
      : subtitleLang === 'ES' && availableSubtitles.ES
      ? 'ES'
      : (availableSubtitles.GB || availableSubtitles.EN)
      ? 'GB'
      : availableSubtitles.NL
      ? 'NL'
      : availableSubtitles.ES
      ? 'ES'
      : 'GB';

  // Load and parse SRT file whenever activeSubtitleUrl changes with robust fallback
  useEffect(() => {
    if (!activeSubtitleUrl) {
      setParsedCues([]);
      setCurrentCue(null);
      return;
    }

    let isMounted = true;
    if (subtitleCacheRef.current.has(activeSubtitleUrl)) {
      setParsedCues(subtitleCacheRef.current.get(activeSubtitleUrl) || []);
      return;
    }

    // Build fallback candidate URLs to try in order (e.g. trying -EN.srt if -GB.srt fails, or _EN.srt)
    const candidateUrls = [activeSubtitleUrl];
    if (activeSubtitleUrl.includes('-GB.srt')) {
      candidateUrls.push(activeSubtitleUrl.replace('-GB.srt', '-EN.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('-GB.srt', '_EN.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('-GB.srt', '-gb.srt'));
    } else if (activeSubtitleUrl.includes('-EN.srt') || activeSubtitleUrl.includes('_EN.srt')) {
      candidateUrls.push(activeSubtitleUrl.replace('-EN.srt', '_EN.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('_EN.srt', '-EN.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('-EN.srt', '-GB.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('_EN.srt', '-GB.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('-EN.srt', '-en.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('_EN.srt', '_en.srt'));
    } else if (activeSubtitleUrl.includes('-NL.srt') || activeSubtitleUrl.includes('_NL.srt')) {
      candidateUrls.push(activeSubtitleUrl.replace('-NL.srt', '_NL.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('_NL.srt', '-NL.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('-NL.srt', '-nl.srt'));
      candidateUrls.push(activeSubtitleUrl.replace('_NL.srt', '_nl.srt'));
    }

    async function fetchFirstValidSRT() {
      for (const url of candidateUrls) {
        try {
          const res = await fetch(url, { cache: 'no-store' });
          if (!res.ok) continue;
          const text = await res.text();
          // Verify it is actual SRT content (not HTML index fallback)
          if (text && !text.trim().startsWith('<') && (text.includes('-->') || text.includes(':'))) {
            if (!isMounted) return;
            const cues = parseSRT(text);
            if (cues.length > 0) {
              subtitleCacheRef.current.set(activeSubtitleUrl, cues);
              setParsedCues(cues);
              return;
            }
          }
        } catch (e) {
          // Continue to next candidate
        }
      }
      if (isMounted) setParsedCues([]);
    }

    fetchFirstValidSRT();

    return () => {
      isMounted = false;
    };
  }, [activeSubtitleUrl]);

  // Synchronize current subtitle cue with playback time (with boundary tolerance)
  useEffect(() => {
    if (!subtitlesEnabled || parsedCues.length === 0) {
      if (currentCue !== null) setCurrentCue(null);
      return;
    }

    const active = parsedCues.find(cue => currentTime >= (cue.startTime - 0.02) && currentTime < cue.endTime) || null;
    if (active?.id !== currentCue?.id || active?.text !== currentCue?.text) {
      setCurrentCue(active);
    }
  }, [currentTime, parsedCues, subtitlesEnabled, currentCue]);

  // High-precision playback time synchronization loop for sub-second subtitle accuracy
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      const el = isVideo ? videoRef.current : getActiveAudioEl();
      if (el && !el.paused) {
        handleMediaTimeUpdate(el);
      }
    }, 80);
    return () => clearInterval(interval);
  }, [isPlaying, isVideo, selectedFormat, currentTrack]);

  // Ensure video element begins playing automatically as soon as it mounts in player phase,
  // and seamlessly switches between Portrait and Landscape video files at the exact currentTime on device rotation
  useEffect(() => {
    if (phase === 'player' && effectiveFormat === 'video' && currentMediaUrl) {
      const vid = videoRef.current;
      if (vid) {
        const targetEncodedUrl = encodeURI(currentMediaUrl);
        const currentVidSrcBase = (vid.src || '').split('#')[0];
        const isDifferent =
          !currentVidSrcBase ||
          (currentVidSrcBase !== currentMediaUrl &&
            !currentVidSrcBase.endsWith(targetEncodedUrl) &&
            decodeURIComponent(currentVidSrcBase) !== decodeURIComponent(currentMediaUrl));
        if (isDifferent) {
          const isOrientationSwitchOnSameTrack =
            Boolean(currentTrack?.id) &&
            lastVideoTrackIdRef.current === currentTrack?.id &&
            vid.currentTime > 0.05;

          if (isOrientationSwitchOnSameTrack) {
            const resumeAt = vid.currentTime;
            const wasPlaying = !vid.paused;
            pendingOrientationResumeRef.current = { time: resumeAt, shouldPlay: wasPlaying };
            savedTimeRef.current = resumeAt;
            shouldAutoPlayRef.current = wasPlaying;
            // Media Fragment #t=... tells Android/iOS/desktop browsers to start decoding directly at resumeAt
            // instead of flashing frame 0 (cover art) or restarting from 0:00
            vid.src = `${currentMediaUrl}#t=${resumeAt.toFixed(2)}`;
            vid.load();
            return;
          }

          lastVideoTrackIdRef.current = currentTrack?.id || null;
          pendingOrientationResumeRef.current = null;
          vid.src = currentMediaUrl;
        } else if (currentTrack?.id) {
          // Keep track ID synced even when src was set by switchFormat/direct handler
          lastVideoTrackIdRef.current = currentTrack.id;
        }
        // During the end-of-track fade transition, unlock ceremony, or tap-gate, only preload; playback starts after user tap
        if (vid.paused && !isEndTransitioningRef.current && !isUnlockCeremonyActiveRef.current && !shareTapGateActiveRef.current && shareTapGateTrackIdx === null) {
          startPlaybackWithVolumeRamp(vid);
        }
      }
    }
  }, [phase, effectiveFormat, currentMediaUrl, currentTrackIndex, currentTrack?.id, shareTapGateTrackIdx]);

  // Track rating state (persisted locally on device per track + format)
  const [userRating, setUserRating] = useState<'up' | 'down' | null>(null);

  useEffect(() => {
    if (currentTrack) {
      const saved = localStorage.getItem(`krabbels_rating_${currentTrack.id}_${effectiveFormat}`);
      setUserRating(saved === 'up' || saved === 'down' ? saved : null);
    } else {
      setUserRating(null);
    }
  }, [currentTrackIndex, effectiveFormat, tracks]);

  const handleRating = (ratingType: 'up' | 'down') => {
    resetRatingButtonsTimer();
    if (!currentTrack) return;
    const newRating = userRating === ratingType ? null : ratingType;
    setUserRating(newRating);

    const storageKey = `krabbels_rating_${currentTrack.id}_${effectiveFormat}`;
    if (newRating) {
      localStorage.setItem(storageKey, newRating);
    } else {
      localStorage.removeItem(storageKey);
    }

    recordMusicRating(currentTrack, effectiveFormat, newRating).catch((err) => {
      console.error('Error logging music rating:', err);
    });
  };

  // Helper to find the next and previous track index based strictly on unlocked tracks in the current album
  const getNextTrackIndex = () => {
    const playableList = unlockedAlbumTracks.length > 0
      ? unlockedAlbumTracks.map(item => item.track)
      : currentAlbumTracks;

    if (playableList.length === 0) {
      return (currentTrackIndex + 1) % (tracks.length || 1);
    }
    const currentInListIdx = playableList.findIndex(t => t.id === currentTrack?.id);
    const nextInListIdx = currentInListIdx !== -1 ? (currentInListIdx + 1) % playableList.length : 0;
    const nextTrackItem = playableList[nextInListIdx];
    const masterIdx = tracks.findIndex(t => t.id === nextTrackItem?.id);
    return masterIdx !== -1 ? masterIdx : nextInListIdx;
  };

  const getPrevTrackIndex = () => {
    const playableList = unlockedAlbumTracks.length > 0
      ? unlockedAlbumTracks.map(item => item.track)
      : currentAlbumTracks;

    if (playableList.length === 0) {
      return (currentTrackIndex - 1 + tracks.length) % (tracks.length || 1);
    }
    const currentInListIdx = playableList.findIndex(t => t.id === currentTrack?.id);
    const prevInListIdx = currentInListIdx !== -1 ? (currentInListIdx - 1 + playableList.length) % playableList.length : 0;
    const prevTrackItem = playableList[prevInListIdx];
    const masterIdx = tracks.findIndex(t => t.id === prevTrackItem?.id);
    return masterIdx !== -1 ? masterIdx : prevInListIdx;
  };

  // Current track background image synchronously calculated (eliminates 1-frame state lag/flicker)
  const currBgImage = currentTrack ? getTrackBgImage(currentTrack, effectiveOrientation) : null;

  // Dynamic slideshow data per track folder (auto-detected from /@music/<folder>/slideshow/portrait|landscape)
  const slideshowCacheRef = useRef<Record<string, { portrait: SlideshowMediaItem[]; landscape: SlideshowMediaItem[] }>>({});
  const [activeTrackSlideshow, setActiveTrackSlideshow] = useState<{
    folder: string;
    portrait: SlideshowMediaItem[];
    landscape: SlideshowMediaItem[];
  } | null>(null);

  const currentTrackFolder = React.useMemo(() => {
    if (!currentTrack) return '';
    if (currentTrack.folderName && currentTrack.folderName.trim() !== '') {
      return currentTrack.folderName.trim();
    }
    const candidateUrl = currentTrack.mp3 || currentTrack.coverJpg || currentTrack.portraitJpg || currentTrack.landscapeJpg || '';
    const m = candidateUrl.match(/\/@music\/([^/]+)\//i);
    if (m && m[1]) {
      try {
        return decodeURIComponent(m[1]);
      } catch {
        return m[1];
      }
    }
    return '';
  }, [currentTrack]);

  useEffect(() => {
    if (!currentTrackFolder) {
      setActiveTrackSlideshow(null);
      return;
    }

    const cached = slideshowCacheRef.current[currentTrackFolder];
    if (cached) {
      setActiveTrackSlideshow({ folder: currentTrackFolder, ...cached });
      return;
    }

    let cancelled = false;
    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    const apiBase = isLocalHost
      ? 'https://paulvangeenen.nl/api/slideshow_studio.php'
      : '/api/slideshow_studio.php';
    const mediaOrigin = isLocalHost ? 'https://paulvangeenen.nl' : '';

    fetch(`${apiBase}?action=get_slideshow&folder=${encodeURIComponent(currentTrackFolder)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const normalizeItems = (list: any[]): SlideshowMediaItem[] =>
          Array.isArray(list)
            ? list.map((item) => ({
                seconds: Number(item.seconds) || 0,
                mmSs: String(item.mmSs || '00_00'),
                url:
                  typeof item.url === 'string' && !item.url.startsWith('http')
                    ? `${mediaOrigin}${item.url}`
                    : String(item.url || ''),
                type: item.type === 'video' ? 'video' : 'image',
                filename: item.filename,
              }))
            : [];

        const entry = {
          portrait: data?.success ? normalizeItems(data.portrait) : [],
          landscape: data?.success ? normalizeItems(data.landscape) : [],
        };
        slideshowCacheRef.current[currentTrackFolder] = entry;
        setActiveTrackSlideshow({ folder: currentTrackFolder, ...entry });
      })
      .catch(() => {
        if (!cancelled) {
          setActiveTrackSlideshow({ folder: currentTrackFolder, portrait: [], landscape: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrackFolder]);

  const activeOrientationSlides: SlideshowMediaItem[] =
    activeTrackSlideshow && activeTrackSlideshow.folder === currentTrackFolder
      ? effectiveOrientation === 'landscape'
        ? activeTrackSlideshow.landscape
        : activeTrackSlideshow.portrait
      : [];

  // Calculate background images for current, previous, and next track (for 0-gap side-by-side swipe)
  const prevTrackIndex = getPrevTrackIndex();
  const nextTrackIndex = getNextTrackIndex();
  const prevTrack = awaitingDirectTrackMatch ? undefined : tracks[prevTrackIndex];
  const nextTrack = awaitingDirectTrackMatch ? undefined : tracks[nextTrackIndex];
  const prevBgImage = prevTrack ? getTrackBgImage(prevTrack, effectiveOrientation) : null;
  const nextBgImage = nextTrack ? getTrackBgImage(nextTrack, effectiveOrientation) : null;

  // Smooth fade-in from black when opening player via direct track link / QR scan
  useEffect(() => {
    if (!directEntryCurtainVisible || directEntryReadyToReveal) return;
    if (awaitingDirectTrackMatch || loadingTracks) return;

    let cancelled = false;
    let unmountedTimer: ReturnType<typeof setTimeout> | null = null;
    const revealNow = () => {
      if (cancelled) return;
      setDirectEntryReadyToReveal(true);
      unmountedTimer = setTimeout(() => {
        if (!cancelled) setDirectEntryCurtainVisible(false);
      }, 950);
    };

    const safetyTimer = setTimeout(revealNow, 800);

    if (effectiveFormat !== 'video' && currBgImage) {
      const img = new Image();
      img.onload = revealNow;
      img.onerror = revealNow;
      img.src = currBgImage;
      if (img.complete) {
        revealNow();
      }
    } else {
      revealNow();
    }

    return () => {
      cancelled = true;
      clearTimeout(safetyTimer);
      if (unmountedTimer) clearTimeout(unmountedTimer);
    };
  }, [directEntryCurtainVisible, directEntryReadyToReveal, awaitingDirectTrackMatch, loadingTracks, currBgImage, effectiveFormat]);

  // Preload all background images in memory to ensure instant seamless crossfades and swipe transitions
  useEffect(() => {
    if (awaitingDirectTrackMatch) return;
    if (currBgImage) { const img = new Image(); img.src = currBgImage; }
    if (directEntryCurtainVisible) return;
    if (prevBgImage) { const img = new Image(); img.src = prevBgImage; }
    if (nextBgImage) { const img = new Image(); img.src = nextBgImage; }
    
    // Preload entire current tracks list in background
    tracks.forEach(t => {
      const p = getTrackBgImage(t, 'portrait');
      const l = getTrackBgImage(t, 'landscape');
      if (p) { const img = new Image(); img.src = p; }
      if (l) { const img = new Image(); img.src = l; }
    });
  }, [prevBgImage, currBgImage, nextBgImage, tracks, awaitingDirectTrackMatch, directEntryCurtainVisible]);

  // Auto-hide navbar logic (4 seconds timeout when playing, 5 minutes when paused, blijft zichtbaar na einde los nummer)
  const resetNavBarTimer = () => {
    setShowNavBar(true);
    if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
    if (phase === 'player' && !(showEndedSoundtrackCover && !isPlaying)) {
      const timeoutDuration = isPlaying ? 4000 : 5 * 60 * 1000; // 4s if playing, 5 minutes (300,000ms) if paused
      navBarTimeoutRef.current = setTimeout(() => {
        setShowNavBar(false);
      }, timeoutDuration);
    }
  };

  // Auto-fade Thumbs Up / Down rating buttons logic:
  // Verschijnt direct, fade-out na 3 seconden inactiviteit, en fade-in bij aanraken of klikken op scherm
  const resetRatingButtonsTimer = useCallback(() => {
    setShowRatingButtons(true);
    if (ratingButtonsTimeoutRef.current) clearTimeout(ratingButtonsTimeoutRef.current);
    ratingButtonsTimeoutRef.current = setTimeout(() => {
      setShowRatingButtons(false);
    }, 3000);
  }, []);

  // Component unmount cleanup
  useEffect(() => {
    return () => {
      clearFadeTimer();
      clearWavStageTimer();
      endTransitionTimersRef.current.forEach(t => clearTimeout(t));
      endTransitionTimersRef.current = [];
      unlockCeremonyTimersRef.current.forEach(t => clearTimeout(t));
      unlockCeremonyTimersRef.current = [];
      if (rattleTimeoutRef.current) clearTimeout(rattleTimeoutRef.current);
      if (autoAdvanceFadeTimerRef.current) clearTimeout(autoAdvanceFadeTimerRef.current);
      if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
      if (ratingButtonsTimeoutRef.current) clearTimeout(ratingButtonsTimeoutRef.current);
      if (autoNextTimeoutRef.current) clearTimeout(autoNextTimeoutRef.current);
      if (volumeToastTimerRef.current) clearTimeout(volumeToastTimerRef.current);
      if (autoplayGestureCleanupRef.current) {
        autoplayGestureCleanupRef.current();
        autoplayGestureCleanupRef.current = null;
      }
      if (videoRef.current) {
        try {
          videoRef.current.pause();
          videoRef.current.volume = 0;
          equalizerEngine.detachMediaElement(videoRef.current);
        } catch (e) {}
      }
    };
  }, []);

  // Toon duimpjes altijd de eerste 3 seconden bij het laden of wisselen van een nummer in player mode
  useEffect(() => {
    if (phase === 'player') {
      resetRatingButtonsTimer();
      triggerSongCredit(7000);
    }
  }, [phase, currentTrackIndex, resetRatingButtonsTimer]);

  // Toon de titel en het hartje altijd bij het kantelen van het toestel
  useEffect(() => {
    if (phase === 'player' && currentTrack) {
      triggerSongCredit(6000);
    }
  }, [orientation]);

  // Strikte scheiding van actieve bron bij formaatwisseling om dubbele audio te voorkomen:
  useEffect(() => {
    if (effectiveFormat !== 'video' && videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.volume = 0;
        equalizerEngine.detachMediaElement(videoRef.current);
      } catch (e) {}
    } else if (effectiveFormat === 'video') {
      [audioRefA.current, audioRefB.current].forEach(a => {
        if (a) {
          try {
            a.pause();
            a.volume = 0;
            equalizerEngine.detachMediaElement(a);
          } catch (e) {}
        }
      });
    }
  }, [effectiveFormat]);

  // Reliable Auto-hide effect: whenever navbar is visible in player mode, hide after 4s (playing) or 5 minutes (paused)
  useEffect(() => {
    if (phase === 'player' && showNavBar && !showSubtitleMenu && !showShareModal && !showTestModal && !showEqualizerModal) {
      if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
      const timeoutDuration = isPlaying ? 4000 : 5 * 60 * 1000; // 4s if playing, 5 minutes (300,000ms) if paused
      navBarTimeoutRef.current = setTimeout(() => {
        setShowNavBar(false);
      }, timeoutDuration);
    }
    return () => {
      if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
    };
  }, [phase, showNavBar, isPlaying, showSubtitleMenu, showShareModal, showTestModal, showEqualizerModal]);

  // Master fade helper for smooth, acoustic volume ramps
  const fadeToVolume = (
    el: HTMLMediaElement | null,
    targetVolume: number,
    durationMs = 750,
    onComplete?: () => void
  ) => {
    if (!el) {
      if (onComplete) onComplete();
      return;
    }
    clearElFadeTimer(el);

    const startVol = typeof el.volume === 'number' ? el.volume : 0;
    // When screen is locked / backgrounded (e.g. Bluetooth car radio), setInterval is throttled to 1s/tick
    // on Android Chrome & iOS Safari, which would delay play/pause by up to 30 seconds. Apply immediately!
    if (
      durationMs <= 0 ||
      (typeof document !== 'undefined' && document.hidden) ||
      Math.abs(startVol - targetVolume) < 0.01
    ) {
      try {
        el.volume = targetVolume;
      } catch (e) {}
      if (onComplete) onComplete();
      return;
    }

    const steps = 30;
    const intervalMs = Math.max(10, Math.round(durationMs / steps));
    let step = 0;

    (el as any)._fadeTimer = setInterval(() => {
      step++;
      const progress = step / steps;
      // Gentle sinusoidal easing (S-curve) for organic acoustic fade in/out
      const easedProgress = targetVolume > startVol
        ? Math.sin((progress * Math.PI) / 2) // smooth ease-out for fade-in
        : 1 - Math.cos((progress * Math.PI) / 2); // smooth ease-in for fade-out
      const currentVol = Math.max(0, Math.min(1, startVol + (targetVolume - startVol) * easedProgress));
      if (el) {
        try {
          el.volume = currentVol;
        } catch (e) {}
      }
      if (step >= steps) {
        clearElFadeTimer(el);
        if (el) {
          try {
            el.volume = targetVolume;
          } catch (e) {}
        }
        if (onComplete) onComplete();
      }
    }, intervalMs);
  };

  // Smooth volume ramp-in helper to fade in gently when starting or resuming playback
  const startPlaybackWithVolumeRamp = (el: HTMLMediaElement | null, durationMs = 750) => {
    if (!el || shareTapGateActiveRef.current) return;
    clearElFadeTimer(el);
    shouldAutoPlayRef.current = false;

    // Strikte handhaving van actieve bronnen:
    // Als audio wordt gestart, pauzeer en ontkoppel video & intro audio.
    // Als video wordt gestart, pauzeer en ontkoppel intro audio.
    if (el === audioRefA.current || el === audioRefB.current) {
      if (videoRef.current && !videoRef.current.paused) {
        try {
          videoRef.current.pause();
          videoRef.current.currentTime = 0;
          equalizerEngine.detachMediaElement(videoRef.current);
        } catch (e) {}
      }
    } else if (el === videoRef.current) {
      [audioRefA.current, audioRefB.current].forEach(a => {
        if (a && a !== el && !a.paused) {
          try {
            a.pause();
            a.currentTime = 0;
            equalizerEngine.detachMediaElement(a);
          } catch (e) {}
        }
      });
    }

    if (introAudioRef.current && !introAudioRef.current.paused) {
      try {
        introAudioRef.current.pause();
        introAudioRef.current.currentTime = 0;
      } catch (e) {}
    }

    if (!isIOS && !isMobileDevice) {
      try {
        equalizerEngine.attachMediaElement(el);
        equalizerEngine.onResumeMediaElement(el, 150);
      } catch (e) {}
    }

    el.muted = isMuted;
    setIsAutoplayMuted(false);

    const targetVol = isMuted ? 0 : volume;
    if (targetVol <= 0) {
      if (!isIOS) {
        try {
          el.volume = 0;
        } catch (e) {}
      }
      const p = el.play();
      if (p !== undefined) {
        p.then(() => {
          shouldAutoPlayRef.current = false;
          setIsPlaying(true);
        }).catch(() => {});
      } else {
        setIsPlaying(true);
      }
      return;
    }

    // On iOS/iPadOS Safari, HTMLMediaElement.volume is read-only (hardware controls volume); avoid volume=0 ramp interference
    if (!isIOS) {
      try {
        el.volume = 0;
      } catch (e) {}
    }

    const playPromise = el.play();

    const runRamp = () => {
      shouldAutoPlayRef.current = false;
      setIsAutoplayMuted(false);
      setIsPlaying(true);
      if (!isIOS) {
        fadeToVolume(el, targetVol, durationMs);
      }
    };

    if (playPromise !== undefined) {
      playPromise.then(runRamp).catch(e => {
        // If playback was aborted because the audio element is still loading its src, keep shouldAutoPlayRef = true so onCanPlay/onLoadedData starts it!
        if (!e || e.name === 'AbortError') {
          shouldAutoPlayRef.current = true;
          return;
        }
        // Only fall back to muted autoplay / gesture prompt when the browser explicitly blocks unmuted autoplay (NotAllowedError)
        if (e.name !== 'NotAllowedError') {
          console.warn('Media playback error:', e);
          shouldAutoPlayRef.current = false;
          setIsPlaying(false);
          return;
        }

        console.warn('Playback with audio blocked by browser policy:', e);
        setIsPlaying(false);
        setIsAutoplayMuted(true);
        if (el === videoRef.current) {
          el.muted = true;
          const retryMuted = el.play();
          if (retryMuted !== undefined) {
            retryMuted.then(() => {
              setIsPlaying(true);
              shouldAutoPlayRef.current = false;
            }).catch(() => {
              shouldAutoPlayRef.current = true;
            });
          }
        } else {
          shouldAutoPlayRef.current = true;
        }

        if (autoplayGestureCleanupRef.current) {
          autoplayGestureCleanupRef.current();
          autoplayGestureCleanupRef.current = null;
        }

        const handleUserGesture = (evt?: Event) => {
          const targetEl = evt?.target as HTMLElement | null;
          // Let dedicated player control buttons (e.g., Play/Pause button) handle their own click directly
          if (targetEl?.closest?.('[data-player-control]')) {
            return;
          }
          if (autoplayGestureCleanupRef.current) {
            autoplayGestureCleanupRef.current();
            autoplayGestureCleanupRef.current = null;
          }
          if (!isIOS && !isMobileDevice) {
            try {
              equalizerEngine.onResumeMediaElement(el, 150);
            } catch (err) {}
          }
          if (el) {
            el.muted = isMuted;
            setIsAutoplayMuted(false);
            shouldAutoPlayRef.current = false;
            if (el.paused) {
              el.play().then(() => {
                setIsPlaying(true);
              }).catch(() => {
                setIsPlaying(false);
              });
            } else {
              setIsPlaying(true);
            }
            if (!isIOS) {
              fadeToVolume(el, targetVol, durationMs);
            }
          }
          enterBrowserFullscreenSafely(true);
        };

        const cleanup = () => {
          // NOTE: Use touchend + click + keydown (never touchstart, which iOS/iPadOS Safari rejects for unlocking audio)
          ['click', 'touchend', 'keydown'].forEach(evt => {
            window.removeEventListener(evt, handleUserGesture);
          });
        };
        autoplayGestureCleanupRef.current = cleanup;

        ['click', 'touchend', 'keydown'].forEach(evt => {
          window.addEventListener(evt, handleUserGesture, { once: true, passive: true });
        });
      });
    } else {
      runRamp();
    }
  };

  // Smooth volume ramp-out helper to fade out gently before pausing
  const pausePlaybackWithVolumeRamp = (el: HTMLMediaElement | null, durationMs = 850, onPaused?: () => void) => {
    clearElFadeTimer(el);
    setIsPlaying(false);
    shouldAutoPlayRef.current = false;

    if (!el) {
      equalizerEngine.onPauseMediaElement(null);
      if (onPaused) onPaused();
      return;
    }

    // On iOS/iPadOS Safari (read-only volume), when screen is locked/backgrounded (car radio),
    // or when instant pause is requested (durationMs <= 0), pause immediately without interval fade.
    if (isIOS || durationMs <= 0 || (typeof document !== 'undefined' && document.hidden) || el.paused || el.volume === 0) {
      if (!isIOS && !isMobileDevice) {
        equalizerEngine.onPauseMediaElement(el);
      }
      try {
        el.pause();
      } catch (e) {}
      if (onPaused) onPaused();
      return;
    }

    const targetVol = isMuted ? 0 : volume;
    fadeToVolume(el, 0, Math.max(200, durationMs), () => {
      if (!isIOS && !isMobileDevice) {
        equalizerEngine.onPauseMediaElement(el);
      }
      try {
        el.pause();
        el.volume = targetVol;
      } catch (e) {
        console.warn('Error pausing element after fade out:', e);
      }
      if (onPaused) onPaused();
    });
  };

  // Helper to check if an HTMLMediaElement already points to targetUrl without error
  const doesMediaElementMatchUrl = (el: HTMLMediaElement, targetUrl: string): boolean => {
    if (!el.src || !targetUrl) return false;
    try {
      // 1. Direct equality
      if (el.src === targetUrl) return true;

      // 2. Decode both and compare decoded strings
      const decodedEl = decodeURI(el.src);
      const decodedTarget = decodeURI(targetUrl);
      if (decodedEl === decodedTarget || decodedEl.endsWith(decodedTarget)) return true;

      // 3. Resolve targetUrl relative to browser location (handles relative URLs like /@music/...)
      if (typeof window !== 'undefined') {
        const resolvedTarget = new URL(targetUrl, window.location.origin).href;
        if (el.src === resolvedTarget) return true;
        if (decodeURI(el.src) === decodeURI(resolvedTarget)) return true;
      }

      // 4. Compare pathname without query string / hash
      const cleanElPath = decodedEl.split('?')[0].split('#')[0];
      const cleanTargetPath = decodedTarget.split('?')[0].split('#')[0];
      if (cleanElPath.endsWith(cleanTargetPath)) return true;
    } catch {
      if (el.src.includes(targetUrl) || targetUrl.includes(el.src)) return true;
    }
    return false;
  };

  // Play / Pause toggle with smooth fade-out on stop and smooth fade-in on play
  const togglePlayPause = () => {
    // Tijdens de filmische eind-overgang start het volgende nummer vanzelf; negeer play/pause dan even
    if (isEndTransitioningRef.current) return;
    if (autoNextTimeoutRef.current) {
      clearTimeout(autoNextTimeoutRef.current);
      autoNextTimeoutRef.current = null;
    }
    const activeFormat = getEffectiveFormat(currentTrack, selectedFormat);
    const el = activeFormat === 'video' ? videoRef.current : getActiveAudioEl();
    const isBgWaitingOrPlaying = Boolean(
      bgWavDelayTimerRef.current ||
      (bgAudioRef.current && !bgAudioRef.current.paused && !bgAudioRef.current.ended)
    );
    const isActuallyPlaying = isPlaying && ((el ? (!el.paused && !el.ended) : true) || isBgWaitingOrPlaying);

    if (isActuallyPlaying) {
      clearWavStageTimer();
      if (bgWavDelayTimerRef.current) {
        clearBgWavDelayTimer();
        bgPausedDuringDelayRef.current = true;
      }
      if (bgAudioRef.current && !bgAudioRef.current.paused) {
        pausePlaybackWithVolumeRamp(bgAudioRef.current, 600);
      }
      if (el && !el.paused) {
        pausePlaybackWithVolumeRamp(el, 850);
      } else {
        setIsPlaying(false);
      }
    } else {
      if (autoplayGestureCleanupRef.current) {
        autoplayGestureCleanupRef.current();
        autoplayGestureCleanupRef.current = null;
      }
      setPhase('player');
      const wasEndedSpokenTrack =
        showEndedSoundtrackCover && (activeFormat === 'audiobook' || activeFormat === 'podcast');
      setShowEndedSoundtrackCover(false);
      shouldAutoPlayRef.current = false;
      setIsAutoplayMuted(false);

      if (wasEndedSpokenTrack && currentTrack && (currentTrack.mp3 || currentTrack.videoMov || currentTrack.videoPortrait || currentTrack.videoLandscape)) {
        const songFormat = getEffectiveFormat(currentTrack, currentTrack.videoMov ? 'video' : 'mp3');
        playTrack(currentTrackIndex, songFormat);
        return;
      }

      if (el) {
        const needsInitialLoad = !el.src || Boolean(el.error);
        const initialMedia = currentTrack ? getInitialPlaybackMedia(currentTrack, activeFormat) : { url: undefined, stage: 'mp3' as TrackAudioStage };
        const targetMediaUrl = needsInitialLoad
          ? initialMedia.url
          : (currentTrack ? getCurrentStageMediaUrl(currentTrack, activeFormat) : undefined);
        if (needsInitialLoad && targetMediaUrl) {
          trackAudioStageRef.current = initialMedia.stage;
          setTrackAudioStage(initialMedia.stage);
        }
        if (targetMediaUrl && (needsInitialLoad || !doesMediaElementMatchUrl(el, targetMediaUrl))) {
          el.src = targetMediaUrl;
          try {
            el.load();
          } catch (e) {}
        }
        if (!isIOS && !isMobileDevice && isAutoplayMuted) {
          try {
            equalizerEngine.onResumeMediaElement(el, 150);
          } catch (err) {}
        }
        el.muted = isMuted;

        // If resuming a paused track and currentTime was preserved, ensure element stays at current position
        if (currentTime > 0 && Math.abs(el.currentTime - currentTime) > 1.5) {
          try {
            el.currentTime = currentTime;
          } catch (e) {}
        }

        // Start playback synchronously within the click gesture BEFORE requesting fullscreen
        if (needsInitialLoad && initialMedia.stage === 'introWav' && currentTrack?.backgroundAudio && activeFormat === 'mp3') {
          startIntroWithBackground(currentTrack, el);
        } else if (bgPausedDuringDelayRef.current && currentTrack?.backgroundAudio && trackAudioStageRef.current === 'introWav') {
          startIntroWithBackground(currentTrack, el);
        } else {
          if (bgAudioRef.current && bgAudioRef.current.src && bgAudioRef.current.paused && trackAudioStageRef.current === 'introWav') {
            try {
              bgAudioRef.current.muted = isMuted;
              const pBg = bgAudioRef.current.play();
              if (pBg !== undefined) {
                pBg.then(() => {
                  if (!isIOS && bgAudioRef.current) fadeToVolume(bgAudioRef.current, isMuted ? 0 : volume, 500);
                }).catch(() => {});
              }
            } catch (e) {}
          }
          startPlaybackWithVolumeRamp(el, 900);
        }
      }

      enterBrowserFullscreenSafely(true);
    }
    resetNavBarTimer();
    resetRatingButtonsTimer();
  };

  // Synchronously switches and starts media playback on the alternate deck with true crossfading
  const startDeckPlayback = (
    targetTrack: Track,
    targetEffectiveFormat: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video'
  ) => {
    const involvesWav = Boolean(
      currentTrack?.introWav ||
      currentTrack?.outroWav ||
      targetTrack?.introWav ||
      targetTrack?.outroWav
    );

    cancelEndTransition();
    stopBgAudio(involvesWav ? 0 : 300);
    setShowEndedSoundtrackCover(false);
    if (introAudioRef.current && !introAudioRef.current.paused) {
      try {
        introAudioRef.current.pause();
        introAudioRef.current.currentTime = 0;
      } catch (e) {}
    }

    const outgoingEl = effectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();

    let incomingEl: HTMLMediaElement | null = null;
    if (targetEffectiveFormat === 'video') {
      incomingEl = videoRef.current;
    } else if (isIOS || isMobileDevice) {
      // On all mobile devices (iOS & Android), keep reusing the same unlocked <audio> element (deck A)
      // so Bluetooth AVRCP / CarPlay / Android Auto Now Playing metadata and skip buttons stay continuously bound.
      activeDeckRef.current = 'A';
      incomingEl = audioRefA.current;
    } else {
      // Alternate audio deck for true acoustic crossfading on desktop
      const nextDeck = activeDeckRef.current === 'A' ? 'B' : 'A';
      activeDeckRef.current = nextDeck;
      incomingEl = nextDeck === 'A' ? audioRefA.current : audioRefB.current;
    }

    if (incomingEl) {
      clearElFadeTimer(incomingEl);
    }

    // Als er WAV-bestanden (introWav / outroWav) bij de huidige of nieuwe track horen:
    // stop alle andere decks direct zonder crossfade zodat WAV en MP3 nooit tegelijk klinken.
    if (involvesWav) {
      [audioRefA.current, audioRefB.current, videoRef.current].forEach((el) => {
        if (!el || el === incomingEl) return;
        clearElFadeTimer(el);
        try {
          if (!el.paused) el.pause();
          el.currentTime = 0;
          if (!isIOS && !isMobileDevice) {
            equalizerEngine.detachMediaElement(el);
          }
        } catch (e) {}
      });
    } else if (outgoingEl && outgoingEl !== incomingEl) {
      if (!outgoingEl.paused) {
        if (isIOS) {
          try {
            outgoingEl.pause();
            outgoingEl.currentTime = 0;
          } catch (e) {}
        } else {
          fadeToVolume(outgoingEl, 0, 320, () => {
            try {
              outgoingEl.pause();
              outgoingEl.currentTime = 0;
              if (!isIOS && !isMobileDevice) {
                equalizerEngine.detachMediaElement(outgoingEl);
              }
            } catch (e) {}
          });
        }
      } else if (!isIOS && !isMobileDevice) {
        try {
          equalizerEngine.detachMediaElement(outgoingEl);
        } catch (e) {}
      }
    }

    const { url: targetMediaUrl, stage: initialStage } = getInitialPlaybackMedia(targetTrack, targetEffectiveFormat);
    trackAudioStageRef.current = initialStage;
    setTrackAudioStage(initialStage);
    if (incomingEl && targetMediaUrl) {
      const needsLoad = !incomingEl.src || Boolean(incomingEl.error) || !doesMediaElementMatchUrl(incomingEl, targetMediaUrl);

      if (needsLoad) {
        incomingEl.src = targetMediaUrl;
      } else {
        try {
          incomingEl.currentTime = 0;
        } catch (e) {}
      }

      if (!isIOS) {
        try {
          incomingEl.volume = 0;
        } catch (e) {}
      }
      incomingEl.muted = isMuted;
      setIsAutoplayMuted(false);

      // Start playback SYNCHRONOUSLY within the user gesture context!
      // This preserves user activation on Android & iOS and prevents NotAllowedError / silence!
      if (initialStage === 'introWav' && targetEffectiveFormat === 'mp3' && targetTrack.backgroundAudio) {
        startIntroWithBackground(targetTrack, incomingEl);
      } else {
        startPlaybackWithVolumeRamp(incomingEl, 750);
      }
    }
  };

  // Finalizes React state, URL bar, and tracking metrics when track changes
  const finalizeTrackSwitch = (
    index: number,
    format?: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video',
    stageOverride?: TrackAudioStage,
    preserveLoopMode?: boolean
  ) => {
    const targetTrack = tracks[index] || tracks[0];
    const newSelectedFormat = format || selectedFormat || 'mp3';
    const targetEffectiveFormat = getEffectiveFormat(targetTrack, newSelectedFormat);

    if (stageOverride) {
      trackAudioStageRef.current = stageOverride;
      setTrackAudioStage(stageOverride);
    }

    if (newSelectedFormat === 'reflection' || targetEffectiveFormat === 'reflection') {
      setShowSubtitleMenu(false);
    }

    savedTimeRef.current = 0;
    setCurrentTime(0);
    hasRegisteredListenRef.current = false;
    activeListenRecordIdRef.current = null;
    isListenCompletedRef.current = false;

    if (!preserveLoopMode && index !== currentTrackIndex) {
      setLoopMode((prev) => (prev === 'off' ? 'all' : prev));
    }

    setSelectedFormat(newSelectedFormat);
    setCurrentTrackIndex(index);
    setShowEndedSoundtrackCover(false);
    setPhase('player');
    setShowNavBar(false);
    resetRatingButtonsTimer();

    if (targetTrack && window.history && window.history.replaceState) {
      try {
        const curSearch = new URLSearchParams(window.location.search);
        const curPath = window.location.pathname.toLowerCase();
        // Overschrijf NOOIT een album-URL (?album=... of /album/...) of bezoekerspreview met een losse 1-nummer (?v=...) URL!
        if (!isDirectAlbumRequested.current && !curSearch.has('album') && !curPath.startsWith('/album') && !isVisitorPreviewUrl()) {
          if (isDirectTrackRequested.current || loopMode !== 'all') {
            const cleanPath = getCleanSharePath(targetTrack, newSelectedFormat);
            window.history.replaceState({}, '', cleanPath);
          } else if (targetTrack.album) {
            window.history.replaceState({}, '', `/album/${slugifyAlbumTitle(targetTrack.album)}`);
          }
        }
      } catch (e) {}
    }
  };

  // Start playing a track directly
  const playTrack = (
    index: number,
    format?: 'mp3' | 'audiobook' | 'podcast' | 'reflection' | 'video',
    preserveLoopMode?: boolean
  ) => {
    cancelEndTransition();
    setShowEndedSoundtrackCover(false);
    enterBrowserFullscreenSafely();
    if (autoNextTimeoutRef.current) {
      clearTimeout(autoNextTimeoutRef.current);
      autoNextTimeoutRef.current = null;
    }
    clearFadeTimer();
    const targetTrack = tracks[index] || tracks[0];
    const newSelectedFormat = format || selectedFormat || 'mp3';
    const targetEffectiveFormat = getEffectiveFormat(targetTrack, newSelectedFormat);
    const { url: targetMediaUrl, stage: initialStage } = getInitialPlaybackMedia(targetTrack, targetEffectiveFormat);
    const activeEl = targetEffectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();
    const targetEncodedUrl = targetMediaUrl ? encodeURI(targetMediaUrl) : '';
    const isAlreadyLoadedOnActiveEl = Boolean(
      activeEl &&
      activeEl.src &&
      targetMediaUrl &&
      doesMediaElementMatchUrl(activeEl, targetMediaUrl)
    );

    // Only restart on the same deck if the exact track + media URL is ALREADY loaded on the active element in player mode:
    if (
      index === currentTrackIndex &&
      targetEffectiveFormat === effectiveFormat &&
      phase === 'player' &&
      isAlreadyLoadedOnActiveEl &&
      activeEl
    ) {
      setShowNavBar(false);
      resetRatingButtonsTimer();
      trackAudioStageRef.current = initialStage;
      setTrackAudioStage(initialStage);
      hasRegisteredListenRef.current = false;
      activeListenRecordIdRef.current = null;
      isListenCompletedRef.current = false;
      try {
        activeEl.currentTime = 0;
      } catch (e) {}
      setCurrentTime(0);
      savedTimeRef.current = 0;
      if (initialStage === 'introWav' && targetEffectiveFormat === 'mp3' && targetTrack.backgroundAudio) {
        startIntroWithBackground(targetTrack, activeEl);
      } else {
        stopBgAudio(250);
        startPlaybackWithVolumeRamp(activeEl, 750);
      }
      return;
    }

    startDeckPlayback(targetTrack, targetEffectiveFormat);
    finalizeTrackSwitch(index, newSelectedFormat, undefined, preserveLoopMode);
  };

  // Loop mode handler
  const cycleLoopMode = () => {
    let nextMode: 'all' | 'one' | 'off' = 'all';
    let label = 'Lijst herhalen';

    if (loopMode === 'all') {
      nextMode = 'one';
      label = '1 Nummer herhalen';
    } else if (loopMode === 'one') {
      nextMode = 'off';
      label = '1 Nummer afspelen (stopt na afspelen)';
    } else {
      nextMode = 'all';
      label = 'Lijst herhalen';
    }

    setLoopMode(nextMode);
    setLoopToast(label);
    setTimeout(() => {
      setLoopToast(null);
    }, 2200);
  };

  // Handle Track Ended => 3-stage playback (introWav -> mp3 -> outroWav), analytics & loop mode
  const handleTrackEnded = async () => {
    if (autoNextTimeoutRef.current) {
      clearTimeout(autoNextTimeoutRef.current);
      autoNextTimeoutRef.current = null;
    }
    clearWavStageTimer();

    const finishedStage = trackAudioStageRef.current;
    const finishedTrack = tracks[currentTrackIndex];
    const finishedEffectiveFormat = finishedTrack ? getEffectiveFormat(finishedTrack, selectedFormat) : 'mp3';

    // Register completed listen event in analytics only when the main mp3/track finishes (never for introWav or outroWav)
    if (finishedStage === 'mp3' && finishedTrack && !isOwnAnalyticsIgnored()) {
      const savedRating = localStorage.getItem(`krabbels_rating_${finishedTrack.id}_${finishedEffectiveFormat}`) as 'up' | 'down' | null;
      const trackDuration = Math.floor(duration || currentTime || 0);

      if (activeListenRecordIdRef.current) {
        // Upgrade de eerdere meting (na 10 seconden) naar completed: true
        updateMusicPlay(activeListenRecordIdRef.current, true, trackDuration);
      } else {
        // Als nummer direct tot einde is afgespeeld of korter dan 10s: registreer als completed: true
        recordMusicPlay(finishedTrack, finishedEffectiveFormat, savedRating, true, trackDuration);
        hasRegisteredListenRef.current = true;
      }
      isListenCompletedRef.current = true;
    }

    setIsPlaying(false);

    // Stage 1 -> Stage 2: na intro-WAV (zelfde naam als mp3) altijd de hoofd-MP3 afspelen
    if (finishedStage === 'introWav' && finishedTrack && finishedEffectiveFormat === 'mp3') {
      const mp3Url = getMediaUrl(finishedTrack, 'mp3');
      const activeAudio = getActiveAudioEl();
      trackAudioStageRef.current = 'mp3';
      setTrackAudioStage('mp3');
      savedTimeRef.current = 0;
      setCurrentTime(0);

      if (activeAudio && mp3Url) {
        const bgEl = bgAudioRef.current;
        const hasActiveBg = Boolean(bgEl && !bgEl.paused && !bgEl.ended);

        try {
          activeAudio.src = mp3Url;
          activeAudio.currentTime = 0;
          activeAudio.muted = isMuted;
        } catch (e) {}

        if (hasActiveBg && bgEl) {
          // Fade background audio uit in 3 seconden terwijl de hoofd-song tegelijk fade-in't
          stopBgAudio(3000);
          if (isIOS) {
            try {
              activeAudio.volume = isMuted ? 0 : volume;
              const p = activeAudio.play();
              if (p !== undefined) {
                p.then(() => {
                  setIsPlaying(true);
                }).catch(() => {
                  shouldAutoPlayRef.current = true;
                });
              } else {
                setIsPlaying(true);
              }
            } catch (e) {}
          } else {
            startPlaybackWithVolumeRamp(activeAudio, 3000);
          }
          return;
        }

        if (isIOS) {
          // Op iOS synchroon starten binnen onEnded zodat Safari autoplay niet blokkeert
          try {
            activeAudio.volume = isMuted ? 0 : volume;
            const p = activeAudio.play();
            if (p !== undefined) {
              p.then(() => {
                setIsPlaying(true);
              }).catch(() => {
                shouldAutoPlayRef.current = true;
              });
            } else {
              setIsPlaying(true);
            }
          } catch (e) {}
        } else {
          // Buffer alvast tijdens de 1s pauze (zelfde afbeelding blijft zichtbaar)
          try {
            activeAudio.load();
          } catch (e) {}
          wavStageTimerRef.current = setTimeout(() => {
            wavStageTimerRef.current = null;
            startPlaybackWithVolumeRamp(activeAudio, 400);
          }, 1000);
        }
        return;
      }
    }

    // Stage 2 -> Stage 3: na de MP3 eventuele outro-WAV (andere bestandsnaam in zelfde map) afspelen
    if (finishedStage === 'mp3' && finishedTrack && finishedEffectiveFormat === 'mp3' && finishedTrack.outroWav) {
      const activeAudio = getActiveAudioEl();
      if (activeAudio) {
        trackAudioStageRef.current = 'outroWav';
        setTrackAudioStage('outroWav');
        try {
          activeAudio.src = finishedTrack.outroWav;
          activeAudio.currentTime = 0;
          activeAudio.muted = isMuted;
          activeAudio.volume = isMuted ? 0 : volume;
          await activeAudio.play();
          setIsPlaying(true);
          return;
        } catch {
          trackAudioStageRef.current = 'mp3';
          setTrackAudioStage('mp3');
        }
      }
    }

    const targetVol = isMuted ? 0 : volume;
    const isLoopContinuingAudio =
      (loopMode === 'all' || loopMode === 'one') &&
      getEffectiveFormat(
        loopMode === 'all' ? (tracks[getNextTrackIndex()] || tracks[0]) : tracks[currentTrackIndex],
        selectedFormat
      ) !== 'video';

    // Op iOS/iPadOS behouden we bij doorlopende audio (LIJST / 1x) het actieve audio-element
    // synchroon in de onEnded-context zodat Safari autoplay niet blokkeert na de visuele fade.
    const activeAudioForIos = isIOS && isLoopContinuingAudio ? getActiveAudioEl() : null;

    [audioRefA.current, audioRefB.current].forEach(a => {
      if (a && a !== activeAudioForIos) {
        try {
          a.pause();
          a.currentTime = 0;
          a.volume = targetVol;
        } catch (e) {}
      }
    });
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
        videoRef.current.volume = targetVol;
      } catch (e) {}
    }

    // Indien "Album 1x afspelen en daarna stoppen" (&play=once) actief is en het laatste vrije nummer van het album klaar is: stop netjes op de cover
    const shouldStopAfterAlbumOnce = (() => {
      if (loopMode !== 'all' || !albumPlayOnceRef.current) return false;
      const playableList = unlockedAlbumTracks.length > 0
        ? unlockedAlbumTracks.map(item => item.track)
        : currentAlbumTracks;
      if (playableList.length <= 1) return true;
      const curInListIdx = playableList.findIndex(t => t.id === finishedTrack?.id);
      return curInListIdx !== -1 && curInListIdx >= playableList.length - 1;
    })();

    // 1. LIJST (loopMode === 'all') & 2. 1 TRACK (loopMode === 'one'):
    // Rustige filmische overgang: huidige afbeelding fade uit naar zwart -> afbeelding van het
    // (volgende of zelfde) nummer fade in -> pas daarna start het nieuwe nummer.
    if ((loopMode === 'all' || loopMode === 'one') && !shouldStopAfterAlbumOnce) {
      const targetIndex = loopMode === 'all' ? getNextTrackIndex() : currentTrackIndex;
      const targetFormat = selectedFormat;
      const targetTrack = tracks[targetIndex] || tracks[0];
      const targetEffectiveFormat = getEffectiveFormat(targetTrack, targetFormat);
      const { url: targetMediaUrl, stage: targetInitialStage } = getInitialPlaybackMedia(targetTrack, targetEffectiveFormat);

      if (loopMode === 'all') {
        isDirectVideoRequested.current = false;
      }

      // iOS/iPadOS: laad en start de volgende track direct ONGEMUTE binnen onEnded.
      // (Niet eerst muted=true afspelen en 3s later unmuten + currentTime=0 doen, want dat breekt iOS Bluetooth audio!)
      if (isIOS && targetEffectiveFormat !== 'video' && activeAudioForIos && targetMediaUrl) {
        savedTimeRef.current = 0;
        trackAudioStageRef.current = targetInitialStage;
        setTrackAudioStage(targetInitialStage);
        try {
          const encoded = encodeURI(targetMediaUrl);
          const isDifferent =
            !activeAudioForIos.src ||
            (activeAudioForIos.src !== targetMediaUrl &&
              !activeAudioForIos.src.endsWith(encoded) &&
              decodeURIComponent(activeAudioForIos.src) !== decodeURIComponent(targetMediaUrl));
          if (isDifferent) {
            activeAudioForIos.src = targetMediaUrl;
          } else {
            activeAudioForIos.currentTime = 0;
          }
          activeAudioForIos.muted = isMuted;
          const p = activeAudioForIos.play();
          if (p !== undefined) {
            p.then(() => {
              setIsPlaying(true);
            }).catch(() => {
              shouldAutoPlayRef.current = true;
            });
          } else {
            setIsPlaying(true);
          }
        } catch (e) {}
      }

      cancelEndTransition();
      isEndTransitioningRef.current = true;
      setShowNavBar(false);
      setEndTransitionPhase('fadingOut');

      // Stap A: na fade-out (scherm zwart) wisselen we stil naar het nieuwe nummer en laden de media voor
      const tSwitch = setTimeout(() => {
        finalizeTrackSwitch(targetIndex, targetFormat, targetInitialStage);
        setShowNavBar(false);

        if (targetMediaUrl && !(isIOS && targetEffectiveFormat !== 'video')) {
          const el = targetEffectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();
          if (el) {
            const encoded = encodeURI(targetMediaUrl);
            const isDifferent =
              !el.src ||
              (el.src !== targetMediaUrl &&
                !el.src.endsWith(encoded) &&
                decodeURIComponent(el.src) !== decodeURIComponent(targetMediaUrl));
            try {
              if (isDifferent) {
                el.src = targetMediaUrl;
              } else {
                el.currentTime = 0;
              }
              el.volume = 0;
            } catch (e) {}
          }
        }

        // Stap B: afbeelding van het nieuwe nummer fade in
        const tFadeIn = setTimeout(() => {
          setEndTransitionPhase('fadingIn');

          // Stap C: na de fade-in start het nieuwe nummer (zacht invaden)
          const tPlay = setTimeout(() => {
            isEndTransitioningRef.current = false;
            setEndTransitionPhase('idle');
            endTransitionTimersRef.current = [];
            const el = targetEffectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();
            if (el && targetMediaUrl) {
              if (isIOS && targetEffectiveFormat !== 'video') {
                // Op iOS speelt het nummer al ongemute vanaf onEnded; niet opnieuw seeken naar 0 of muten!
                if (el.paused) {
                  startPlaybackWithVolumeRamp(el, 900);
                } else {
                  setIsPlaying(true);
                }
              } else {
                try {
                  el.currentTime = 0;
                } catch (e) {}
                savedTimeRef.current = 0;
                startPlaybackWithVolumeRamp(el, 900);
              }
            }
          }, END_FADE_IN_MS);
          endTransitionTimersRef.current.push(tPlay);
        }, END_HOLD_MS);
        endTransitionTimersRef.current.push(tFadeIn);
      }, END_FADE_OUT_MS);
      endTransitionTimersRef.current.push(tSwitch);
      return;
    }

    // 3. 1X (loopMode === 'off'): fade-out naar zwart, daarna fade-in van de soundtrack-cover en zo blijven staan
    cancelEndTransition();
    isEndTransitioningRef.current = true;
    setShowNavBar(false);
    setEndTransitionPhase('fadingOut');

    const tHold = setTimeout(() => {
      setCurrentTime(0);
      savedTimeRef.current = 0;
      setIsPlaying(false);
      setShowEndedSoundtrackCover(true);

      const tFadeIn = setTimeout(() => {
        setEndTransitionPhase('fadingIn');

        const tDone = setTimeout(() => {
          isEndTransitioningRef.current = false;
          setEndTransitionPhase('idle');
          endTransitionTimersRef.current = [];
          if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
          setShowNavBar(true);
        }, END_FADE_IN_MS);
        endTransitionTimersRef.current.push(tDone);
      }, END_HOLD_MS);
      endTransitionTimersRef.current.push(tFadeIn);
    }, END_FADE_OUT_MS);
    endTransitionTimersRef.current.push(tHold);
  };

  // Swipe gesture & Kobo-style vertical volume control handling
  const [dragX, setDragX] = useState<number>(0);
  const [isSwiping, setIsSwiping] = useState<boolean>(false);
  const [isSwipingRelease, setIsSwipingRelease] = useState<boolean>(false);
  const [slideDirection, setSlideDirection] = useState<'next' | 'prev' | null>('next');

  // Kobo-style Left Vertical Volume Toast Indicator State
  const [showVolumeToast, setShowVolumeToast] = useState<boolean>(false);
  const volumeToastTimerRef = useRef<any>(null);

  const releaseTimerRef = useRef<any>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartVolumeRef = useRef<number>(0.8);
  const isLeftZoneRef = useRef<boolean>(false);
  const containerHeightRef = useRef<number>(400);
  const gestureTypeRef = useRef<'undecided' | 'volume' | 'track' | 'none'>('none');
  const lastTouchEndTimeRef = useRef<number>(0);

  const startGesture = (clientX: number, clientY: number, container: HTMLElement) => {
    resetRatingButtonsTimer();
    if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
    setIsSwipingRelease(false);

    const rect = container.getBoundingClientRect();
    touchStartXRef.current = clientX;
    touchStartYRef.current = clientY;
    touchStartVolumeRef.current = volume;
    containerHeightRef.current = rect.height || 400;

    // Left 40% of the screen/container triggers vertical volume control (Kobo style)
    const relativeX = clientX - rect.left;
    isLeftZoneRef.current = relativeX < rect.width * 0.4;
    gestureTypeRef.current = 'undecided';
    // Only set isSwiping = true once an actual swipe movement > 12px is detected in updateGesture
  };

  const updateGesture = (clientX: number, clientY: number) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const deltaX = clientX - touchStartXRef.current;
    const deltaY = clientY - touchStartYRef.current;

    if (gestureTypeRef.current === 'undecided') {
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);
      if (absX > 12 || absY > 12) {
        if (isLeftZoneRef.current && absY > absX * 1.1) {
          // Mobile phones have hardware volume buttons; disable touch volume gesture on mobile to prevent accidental hijacking
          if (!isIOS && !isMobileDevice) {
            gestureTypeRef.current = 'volume';
            setIsSwiping(true);
          } else {
            gestureTypeRef.current = 'none';
          }
        } else if (absX > absY * 1.1) {
          gestureTypeRef.current = 'track';
          setIsSwiping(true);
        } else {
          gestureTypeRef.current = 'none';
        }
      }
    }

    if (gestureTypeRef.current === 'volume') {
      // Swiping UP (-deltaY) increases volume, swiping DOWN (+deltaY) decreases volume
      const sensitivityPixels = Math.max(160, containerHeightRef.current * 0.55);
      const volumeChange = -deltaY / sensitivityPixels;
      const newVolume = Math.max(0, Math.min(1, touchStartVolumeRef.current + volumeChange));

      setVolume(newVolume);
      if (newVolume > 0 && isMuted) {
        setIsMuted(false);
      }

      setShowVolumeToast(true);
      if (volumeToastTimerRef.current) clearTimeout(volumeToastTimerRef.current);
      volumeToastTimerRef.current = setTimeout(() => {
        setShowVolumeToast(false);
      }, 5000);

      setDragX(0);
      setShowNavBar(false);
    } else if (gestureTypeRef.current === 'track') {
      setDragX(deltaX);
      setShowNavBar(false);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement;
    const isNonSwipeable = isCarMode
      ? target.closest('input, a, [data-car-non-swipeable]')
      : target.closest('input, button, a');

    if (isNonSwipeable) {
      touchStartXRef.current = null;
      touchStartYRef.current = null;
      gestureTypeRef.current = 'none';
      return;
    }
    startGesture(e.touches[0].clientX, e.touches[0].clientY, e.currentTarget as HTMLElement);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    updateGesture(e.touches[0].clientX, e.touches[0].clientY);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    // Ignore emulated mouse events fired right after touch events on mobile browsers
    if (Date.now() - lastTouchEndTimeRef.current < 650) return;
    const target = e.target as HTMLElement;
    const isNonSwipeable = isCarMode
      ? target.closest('input, a, [data-car-non-swipeable]')
      : target.closest('input, button, a');
    if (isNonSwipeable) return;
    startGesture(e.clientX, e.clientY, e.currentTarget as HTMLElement);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (Date.now() - lastTouchEndTimeRef.current < 650) return;
    updateGesture(e.clientX, e.clientY);
  };

  const handleScreenTap = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, input, a')) return;

    resetRatingButtonsTimer();

    const activeEl = effectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();
    if (isAutoplayMuted && activeEl) {
      if (!isIOS && !isMobileDevice) {
        try {
          equalizerEngine.onResumeMediaElement(activeEl, 200);
        } catch (err) {}
      }
      activeEl.muted = false;
      setIsAutoplayMuted(false);
      fadeToVolume(activeEl, volume, 400);
    }

    setShowNavBar(prev => {
      const next = !prev;
      if (next) resetNavBarTimer();
      return next;
    });
  };

  const finishGesture = (endX: number, endY: number, target?: EventTarget | null) => {
    if (touchStartXRef.current === null || touchStartYRef.current === null) {
      setDragX(0);
      setIsSwiping(false);
      setIsSwipingRelease(false);
      gestureTypeRef.current = 'none';
      return;
    }

    const deltaX = endX - touchStartXRef.current;
    const deltaY = endY - touchStartYRef.current;
    const isVolumeGesture = gestureTypeRef.current === 'volume';

    touchStartXRef.current = null;
    touchStartYRef.current = null;

    if (isVolumeGesture) {
      if (volumeToastTimerRef.current) clearTimeout(volumeToastTimerRef.current);
      volumeToastTimerRef.current = setTimeout(() => {
        setShowVolumeToast(false);
      }, 5000);

      gestureTypeRef.current = 'none';
      setIsSwiping(false);
      setDragX(0);
      return;
    }

    // Tap / Click detection: any single tap or click that is not a swipe toggles the control bar
    if (Math.abs(deltaX) < 25 && Math.abs(deltaY) < 25) {
      setIsSwiping(false);
      setDragX(0);
      gestureTypeRef.current = 'none';

      // If user tapped directly on an interactive button or slider, don't toggle nav bar (the button handler will handle it)
      const element = target as HTMLElement | null;
      if (element && element.closest('button, input, a, [data-car-button]')) {
        resetNavBarTimer();
        return;
      }

      resetRatingButtonsTimer();

      const activeEl = effectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();
      if (isAutoplayMuted && activeEl) {
        if (autoplayGestureCleanupRef.current) {
          autoplayGestureCleanupRef.current();
          autoplayGestureCleanupRef.current = null;
        }
        if (!isIOS && !isMobileDevice) {
          try {
            equalizerEngine.onResumeMediaElement(activeEl, 200);
          } catch (err) {}
        }
        const activeFmt = getEffectiveFormat(currentTrack, selectedFormat);
        const needsInitialLoad = !activeEl.src || Boolean(activeEl.error);
        const initialMedia = currentTrack ? getInitialPlaybackMedia(currentTrack, activeFmt) : { url: undefined, stage: 'mp3' as TrackAudioStage };
        const targetMediaUrl = needsInitialLoad
          ? initialMedia.url
          : (currentTrack ? getCurrentStageMediaUrl(currentTrack, activeFmt) : undefined);
        if (needsInitialLoad && targetMediaUrl) {
          trackAudioStageRef.current = initialMedia.stage;
          setTrackAudioStage(initialMedia.stage);
        }
        if (targetMediaUrl && (needsInitialLoad || !doesMediaElementMatchUrl(activeEl, targetMediaUrl))) {
          activeEl.src = targetMediaUrl;
          try {
            activeEl.load();
          } catch (err) {}
        }
        activeEl.muted = isMuted;
        setIsAutoplayMuted(false);
        shouldAutoPlayRef.current = false;
        if (activeEl.paused) {
          startPlaybackWithVolumeRamp(activeEl, 400);
        } else {
          setIsPlaying(true);
        }
      }

      enterBrowserFullscreenSafely(true);

      setShowNavBar(prev => {
        const next = !prev;
        if (next) {
          if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
          const timeoutDuration = isPlaying ? 4000 : 5 * 60 * 1000;
          navBarTimeoutRef.current = setTimeout(() => {
            setShowNavBar(false);
          }, timeoutDuration);
        } else {
          if (navBarTimeoutRef.current) clearTimeout(navBarTimeoutRef.current);
        }
        return next;
      });
      return;
    }

    const minSwipeDistance = 35;
    const isHorizontalSwipe = Math.abs(deltaX) >= minSwipeDistance && Math.abs(deltaX) > Math.abs(deltaY) * 1.2;

    if (isHorizontalSwipe) {
      const containerWidth = typeof window !== 'undefined' ? window.innerWidth : 400;
      setIsSwipingRelease(true);

      const targetIndex = deltaX < 0 ? getNextTrackIndex() : getPrevTrackIndex();
      const targetTrack = tracks[targetIndex] || tracks[0];
      const targetEffectiveFormat = getEffectiveFormat(targetTrack, selectedFormat);
      setDragX(deltaX < 0 ? -containerWidth : containerWidth);

      // Start playback SYNCHRONOUSLY within this touch release event!
      // This preserves user activation on Android & iOS, prevents browser autoplay muting,
      // and triggers the dual-deck acoustic crossfade immediately!
      startDeckPlayback(targetTrack, targetEffectiveFormat);

      if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = setTimeout(() => {
        finalizeTrackSwitch(targetIndex, selectedFormat);
        setDragX(0);
        setIsSwiping(false);
        setIsSwipingRelease(false);
      }, 250);
    } else {
      // Snap back to center smoothly
      setIsSwipingRelease(true);
      setDragX(0);
      if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
      releaseTimerRef.current = setTimeout(() => {
        setIsSwiping(false);
        setIsSwipingRelease(false);
      }, 280);
    }
    gestureTypeRef.current = 'none';
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    lastTouchEndTimeRef.current = Date.now();
    const endX = e.changedTouches[0]?.clientX ?? 0;
    const endY = e.changedTouches[0]?.clientY ?? 0;
    finishGesture(endX, endY, e.target);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    // Ignore emulated mouseup fired right after touchend on mobile browsers
    if (Date.now() - lastTouchEndTimeRef.current < 650) return;
    finishGesture(e.clientX, e.clientY, e.target);
  };

  // Next / Previous track actions with visual slide and acoustic crossfade (ZERO opacity fade)
  // Pass instant=true (or when screen is locked/backgrounded in car) so MediaSession track switches
  // finalize synchronously without waiting on throttled setTimeout timers.
  const handleNext = (instantOrEvent?: boolean | React.MouseEvent) => {
    const instant = instantOrEvent === true;
    resetNavBarTimer();
    setSlideDirection('next');
    const nextIndex = getNextTrackIndex();
    const targetTrack = tracks[nextIndex] || tracks[0];
    const targetEffectiveFormat = getEffectiveFormat(targetTrack, selectedFormat);
    startDeckPlayback(targetTrack, targetEffectiveFormat);

    if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
    if (instant || (typeof document !== 'undefined' && document.hidden)) {
      finalizeTrackSwitch(nextIndex, selectedFormat);
      setDragX(0);
      setIsSwiping(false);
      setIsSwipingRelease(false);
      return;
    }

    const containerWidth = typeof window !== 'undefined' ? window.innerWidth : 400;
    setIsSwipingRelease(true);
    setDragX(-containerWidth);
    releaseTimerRef.current = setTimeout(() => {
      finalizeTrackSwitch(nextIndex, selectedFormat);
      setDragX(0);
      setIsSwiping(false);
      setIsSwipingRelease(false);
    }, 280);
  };

  const handlePrev = (instantOrEvent?: boolean | React.MouseEvent) => {
    const instant = instantOrEvent === true;
    resetNavBarTimer();
    const effectiveFmt = getEffectiveFormat(currentTrack, selectedFormat);
    const el = effectiveFmt === 'video' ? videoRef.current : getActiveAudioEl();
    const currentProgress = el ? el.currentTime : currentTime;

    // If the track is more than 2 seconds in, restart the current track from the beginning
    if (currentProgress > 2) {
      if (el) {
        el.currentTime = 0;
      }
      setCurrentTime(0);
      savedTimeRef.current = 0;
      return;
    }

    setSlideDirection('prev');
    const prevIndex = getPrevTrackIndex();
    const targetTrack = tracks[prevIndex] || tracks[0];
    const targetEffectiveFormat = getEffectiveFormat(targetTrack, selectedFormat);
    startDeckPlayback(targetTrack, targetEffectiveFormat);

    if (releaseTimerRef.current) clearTimeout(releaseTimerRef.current);
    if (instant || (typeof document !== 'undefined' && document.hidden)) {
      finalizeTrackSwitch(prevIndex, selectedFormat);
      setDragX(0);
      setIsSwiping(false);
      setIsSwipingRelease(false);
      return;
    }

    const containerWidth = typeof window !== 'undefined' ? window.innerWidth : 400;
    setIsSwipingRelease(true);
    setDragX(containerWidth);
    releaseTimerRef.current = setTimeout(() => {
      finalizeTrackSwitch(prevIndex, selectedFormat);
      setDragX(0);
      setIsSwiping(false);
      setIsSwipingRelease(false);
    }, 280);
  };

  // Closes the music player, halts all audio/video playback, and navigates back to website homepage
  const handleCloseToHome = () => {
    if (audioRefA.current) {
      try {
        audioRefA.current.pause();
        audioRefA.current.currentTime = 0;
        audioRefA.current.removeAttribute('src');
        audioRefA.current.load();
        equalizerEngine.detachMediaElement(audioRefA.current);
      } catch (e) {}
    }
    if (audioRefB.current) {
      try {
        audioRefB.current.pause();
        audioRefB.current.currentTime = 0;
        audioRefB.current.removeAttribute('src');
        audioRefB.current.load();
        equalizerEngine.detachMediaElement(audioRefB.current);
      } catch (e) {}
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
        videoRef.current.removeAttribute('src');
        videoRef.current.load();
        equalizerEngine.detachMediaElement(videoRef.current);
      } catch (e) {}
    }
    if (introAudioRef.current) {
      try {
        introAudioRef.current.pause();
        introAudioRef.current.currentTime = 0;
      } catch (e) {}
    }

    clearFadeTimer();
    setIsPlaying(false);

    if (isBrowserFullscreen && typeof document !== 'undefined' && document.fullscreenElement) {
      try {
        document.exitFullscreen().catch(() => {});
      } catch (e) {}
    }

    navigate('/');
  };

  // Time format helper (e.g. 3:45)
  const formatTime = (seconds: number) => {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  // Synchronize audio volume across all decks and video
  useEffect(() => {
    if (audioRefA.current) {
      audioRefA.current.volume = isMuted ? 0 : volume;
    }
    if (audioRefB.current) {
      audioRefB.current.volume = isMuted ? 0 : volume;
    }
    if (videoRef.current) {
      videoRef.current.volume = isMuted ? 0 : volume;
    }
    if (introAudioRef.current) {
      introAudioRef.current.volume = isMuted ? 0 : volume;
    }
    if (bgAudioRef.current) {
      bgAudioRef.current.muted = isMuted;
      if (!(bgAudioRef.current as any)._fadeTimer) {
        bgAudioRef.current.volume = isMuted ? 0 : volume;
      }
    }
  }, [volume, isMuted]);

  // Keep always-fresh callbacks for MediaSession action handlers so we register them ONCE on mount
  // and NEVER clear them to `null` between tracks/duration updates (clearing to null disables Bluetooth AVRCP skip buttons!)
  const mediaSessionCallbacksRef = useRef({
    playNow: () => {},
    pauseNow: () => {},
    handlePrev: () => {},
    handleNext: () => {},
    seekTo: (_time: number) => {},
  });

  mediaSessionCallbacksRef.current = {
    playNow: () => {
      const effectiveFmt = getEffectiveFormat(currentTrack, selectedFormat);
      const el = effectiveFmt === 'video' ? videoRef.current : getActiveAudioEl();
      if (!el || el.paused || el.ended) {
        togglePlayPause();
      }
    },
    pauseNow: () => {
      const effectiveFmt = getEffectiveFormat(currentTrack, selectedFormat);
      const el = effectiveFmt === 'video' ? videoRef.current : getActiveAudioEl();
      // Pause immediately (0ms fade) when triggered from car radio / lock screen so Bluetooth hardware buttons respond instantly
      if (el && !el.paused) {
        pausePlaybackWithVolumeRamp(el, 0);
      } else if (isPlaying) {
        pausePlaybackWithVolumeRamp(el, 0);
      }
    },
    handlePrev: () => handlePrev(true),
    handleNext: () => handleNext(true),
    seekTo: (seekTime: number) => {
      const effectiveFmt = getEffectiveFormat(currentTrack, selectedFormat);
      const el = effectiveFmt === 'video' ? videoRef.current : getActiveAudioEl();
      if (el) el.currentTime = seekTime;
      setCurrentTime(seekTime);
    },
  };

  // Helper to (re-)bind MediaSession action handlers using always-fresh refs.
  // Called on mount AND re-confirmed whenever playback starts / metadata updates so Android Chrome,
  // iOS Safari, and Bluetooth AVRCP car radios ALWAYS keep next/prev/play/pause buttons active.
  const bindMediaSessionActionHandlers = () => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    const actionHandlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => {
        mediaSessionCallbacksRef.current.playNow();
      }],
      ['pause', () => {
        mediaSessionCallbacksRef.current.pauseNow();
      }],
      ['stop', () => {
        mediaSessionCallbacksRef.current.pauseNow();
      }],
      ['previoustrack', () => {
        mediaSessionCallbacksRef.current.handlePrev();
      }],
      ['nexttrack', () => {
        mediaSessionCallbacksRef.current.handleNext();
      }],
      ['seekto', (details) => {
        if (details.seekTime != null) {
          mediaSessionCallbacksRef.current.seekTo(details.seekTime);
        }
      }],
    ];

    actionHandlers.forEach(([action, handler]) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch (err) {}
    });

    // Explicitly ensure seekbackward/seekforward are unset so car radios always bind hardware skip buttons to prev/next track
    (['seekbackward', 'seekforward'] as MediaSessionAction[]).forEach((action) => {
      try {
        navigator.mediaSession.setActionHandler(action, null);
      } catch (err) {}
    });
  };

  // Register MediaSession action handlers on mount and clean up ONLY on unmount.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    bindMediaSessionActionHandlers();

    return () => {
      (['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekto'] as MediaSessionAction[]).forEach((action) => {
        try {
          navigator.mediaSession.setActionHandler(action, null);
        } catch (err) {}
      });
    };
  }, []);

  // iOS / Android Lock Screen, Control Center & Car Radio (Bluetooth AVRCP / CarPlay / Android Auto) MediaSession Metadata
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;

    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      return;
    }

    const rawArtworkUrl = getTrackBgImage(currentTrack, 'portrait') || '/apple-touch-icon.png';
    const rawAbsolute = typeof window !== 'undefined'
      ? (rawArtworkUrl?.startsWith('http') ? rawArtworkUrl : `${window.location.origin}${rawArtworkUrl?.startsWith('/') ? rawArtworkUrl : `/${rawArtworkUrl || 'apple-touch-icon.png'}`}`)
      : rawArtworkUrl;
    let absoluteArtworkUrl = rawAbsolute || '';
    try {
      if (absoluteArtworkUrl) absoluteArtworkUrl = encodeURI(decodeURI(absoluteArtworkUrl));
    } catch {
      absoluteArtworkUrl = encodeURI(absoluteArtworkUrl);
    }

    const artworkMimeType = /\.png(\?|$)/i.test(absoluteArtworkUrl)
      ? 'image/png'
      : /\.webp(\?|$)/i.test(absoluteArtworkUrl)
      ? 'image/webp'
      : 'image/jpeg';

    const trackTitle = currentTrack.title || 'SoundTrack';
    const isXmasMeta = isChristmasAlbumTrack(currentTrack);
    const bookTitle = currentTrack.album || (isXmasMeta ? 'Echoes of Christmas' : 'Paul van Geenen');
    const artistMeta = isXmasMeta ? 'Echoes of Christmas' : 'LionBooks';

    const applyMediaSessionMetadata = () => {
      try {
        const effectiveFmt = getEffectiveFormat(currentTrack, selectedFormat);
        const activeEl = effectiveFmt === 'video' ? videoRef.current : getActiveAudioEl();
        const actuallyPlaying = activeEl ? !activeEl.paused && !activeEl.ended : isPlaying;

        navigator.mediaSession.metadata = new MediaMetadata({
          title: trackTitle,
          artist: 'ROAR',
          album: bookTitle,
          artwork: absoluteArtworkUrl
            ? [{ src: absoluteArtworkUrl, type: artworkMimeType }]
            : [],
        });
        navigator.mediaSession.playbackState = actuallyPlaying ? 'playing' : 'paused';
        bindMediaSessionActionHandlers();

        if ('setPositionState' in navigator.mediaSession && activeEl) {
          const dur = activeEl.duration;
          const pos = activeEl.currentTime || 0;
          if (dur && !isNaN(dur) && isFinite(dur) && dur > 0) {
            navigator.mediaSession.setPositionState({
              duration: Math.max(0, dur),
              playbackRate: activeEl.playbackRate || 1,
              position: Math.min(Math.max(0, pos), dur),
            });
          }
        }
      } catch (e) {
        console.log('[MediaSession] metadata setup error:', e);
      }
    };

    // Fallback voor oudere Bluetooth autoradio's die ook document.title uitlezen
    const prevDocTitle = document.title;
    document.title = isXmasMeta ? `${trackTitle} — ${bookTitle}` : `${trackTitle} — LionBooks - ${bookTitle}`;

    applyMediaSessionMetadata();

    // iOS Safari, Android Chrome & Bluetooth AVRCP resetten soms Now Playing direct na het starten van <audio>/<video>:
    // herbevestig metadata + action handlers kort nadat afspelen actief is.
    let refreshTimer1: number | null = null;
    let refreshTimer2: number | null = null;
    if (isPlaying) {
      refreshTimer1 = window.setTimeout(applyMediaSessionMetadata, 350);
      refreshTimer2 = window.setTimeout(applyMediaSessionMetadata, 1200);
    }

    // Luister op ALLE media-elementen (deck A, deck B én video) zodat een deck-wissel nooit een 'playing' event mist
    const mediaEls = [audioRefA.current, audioRefB.current, videoRef.current].filter(Boolean) as HTMLMediaElement[];
    const onMediaEvent = () => applyMediaSessionMetadata();
    mediaEls.forEach((el) => {
      el.addEventListener('play', onMediaEvent);
      el.addEventListener('playing', onMediaEvent);
      el.addEventListener('pause', onMediaEvent);
      el.addEventListener('loadedmetadata', onMediaEvent);
    });
    document.addEventListener('visibilitychange', onMediaEvent);

    return () => {
      if (refreshTimer1) window.clearTimeout(refreshTimer1);
      if (refreshTimer2) window.clearTimeout(refreshTimer2);
      mediaEls.forEach((el) => {
        el.removeEventListener('play', onMediaEvent);
        el.removeEventListener('playing', onMediaEvent);
        el.removeEventListener('pause', onMediaEvent);
        el.removeEventListener('loadedmetadata', onMediaEvent);
      });
      document.removeEventListener('visibilitychange', onMediaEvent);
      document.title = prevDocTitle;
    };
  }, [currentTrack, isPlaying, phase, selectedFormat]);

  // Keep screen awake while music is playing or in Car Mode (Screen Wake Lock API)
  // Overrides Android system sleep timeout (e.g. 5-min corporate policy) without user-visible interruptions
  useEffect(() => {
    if (isPlaying || isCarMode) {
      requestScreenWakeLock();
    } else {
      releaseScreenWakeLock();
    }
    return () => {
      releaseScreenWakeLock();
    };
  }, [isPlaying, isCarMode]);

  // Main Mobile / Screen Content Component
  const renderScreenContent = () => {
    return (
      <div 
        className="relative w-full h-full bg-black text-white font-sans overflow-hidden select-none flex flex-col justify-between"
      >
        {/* ---------------- 1. STARTUP SPLASH SCREEN ---------------- */}
        <AnimatePresence>
          {phase === 'startup' && !isDirectTrackRequested.current && !isDirectAlbumRequested.current && (
            <motion.div
              key="startup-screen"
              initial={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 1.4, ease: [0.4, 0, 0.2, 1] }}
              className="absolute inset-0 z-50 bg-black overflow-hidden flex flex-col items-center justify-center cursor-pointer"
              onClick={() => {
                enterBrowserFullscreenSafely();
                endStartupPhase();
              }}
              onTouchStart={() => {
                enterBrowserFullscreenSafely();
                // Ensure intro audio can start playing if browser blocked initial autoplay
                if (introAudioRef.current && introAudioRef.current.paused) {
                  introAudioRef.current.play().catch(() => {});
                }
              }}
            >
              {isStartupVideoActive && activeStartupVideo ? (
                <video
                  key={`startup-video-${orientation}-${activeStartupVideo}`}
                  src={activeStartupVideo}
                  autoPlay
                  playsInline
                  muted
                  preload="auto"
                  onEnded={endStartupPhase}
                  onError={() => {
                    setStartupVideoFailed(prev => ({ ...prev, [orientation]: true }));
                  }}
                  className="w-full h-full object-cover object-center bg-black pointer-events-none"
                />
              ) : (
                <>
                  <img
                    src={orientation === 'portrait' ? startupPortrait : startupLandscape}
                    alt="Muzikale Albums Startup"
                    className="w-full h-full object-cover object-center bg-black pointer-events-none"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/images/phone-startup-screen.jpg';
                    }}
                  />

                  {/* Subtiele smalle progressbar voor wachttijd indicatie (alleen getoond bij JPG afbeelding) */}
                  <div className="absolute bottom-10 left-1/2 -translate-x-1/2 w-48 sm:w-64 h-1.5 bg-black/40 border border-white/10 rounded-full overflow-hidden backdrop-blur-md shadow-2xl pointer-events-none">
                    <motion.div
                      initial={{ width: '0%' }}
                      animate={{ width: '100%' }}
                      transition={{ duration: 7, ease: 'linear' }}
                      className="h-full bg-gradient-to-r from-earth-gold via-amber-200 to-earth-gold rounded-full shadow-[0_0_12px_rgba(212,170,63,0.9)]"
                    />
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ---------------- 1.5. ALBUM SELECTION VIEW ---------------- */}
        {phase === 'albums' && (
          <div className={`relative z-20 flex flex-col h-full bg-gradient-to-b from-[#141210] via-[#1c1916] to-[#0d0b09] ${effectiveOrientation === 'landscape' ? 'p-2 sm:p-3 overflow-hidden' : 'overflow-y-auto custom-scrollbar p-4 sm:p-5'}`}>
            {/* Top Bar */}
            <div className={`flex items-center justify-between border-b border-white/10 ${effectiveOrientation === 'landscape' ? 'pb-1.5 mb-1.5' : 'pb-3 mb-3 sm:mb-4'}`}>
              <div className="flex items-center gap-2">
                <Disc3 className="w-4 h-4 text-earth-gold animate-spin-slow" />
                <span className="text-xs font-bold uppercase tracking-widest text-earth-gold">
                  ROAR • {effectiveOrientation === 'landscape' 
                    ? t.albums.albumOf((((landscapeAlbumIndex % (orderedAlbums.length || 1)) + (orderedAlbums.length || 1)) % (orderedAlbums.length || 1)) + 1, orderedAlbums.length)
                    : t.albums.albumsCount(albums.length)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {canSelectSubtitles && (
                  <button
                    type="button"
                    onClick={() => setShowSubtitleMenu(true)}
                    className={`p-2 rounded-full border transition-all cursor-pointer shadow-md ${
                      subtitlesEnabled
                        ? 'border-earth-gold/60 bg-earth-gold/20 text-earth-gold hover:bg-earth-gold/30'
                        : 'border-white/10 bg-white/10 hover:bg-white/20 text-white/70 hover:text-white'
                    }`}
                    title={t.player.subtitlesTitle(subtitlesEnabled, subtitleLang)}
                  >
                    <Subtitles className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleBrowserFullscreen}
                  className="p-2 rounded-full border transition-all bg-white/10 hover:bg-white/20 border-white/10 text-white cursor-pointer"
                  title={isBrowserFullscreen ? t.topNav.fullscreenExit : t.topNav.fullscreenEnter}
                >
                  {isBrowserFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                {!isMobileDevice && desktopViewMode === 'fullscreen' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopViewMode('iphone');
                      if (isBrowserFullscreen) toggleBrowserFullscreen();
                    }}
                    className="p-2 rounded-full border transition-all bg-white/10 hover:bg-white/20 border-white/10 text-white cursor-pointer shadow-sm"
                    title={t.desktop.backToSimulator}
                  >
                    <Minimize2 className="w-4 h-4 text-earth-gold" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleOrientation}
                  className="p-2 rounded-full border transition-all bg-white/10 hover:bg-white/20 border-white/10 text-white cursor-pointer"
                  title={t.topNav.rotateScreen}
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                {SHOW_TEST_BUTTON && (
                  <button
                    type="button"
                    onClick={() => setShowTestModal(true)}
                    className="px-2.5 py-1.5 rounded-full bg-earth-gold/20 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shadow"
                    title="Test knoppen zichtbaarheid"
                  >
                    <FlaskConical className="w-3.5 h-3.5" />
                    <span>Test</span>
                  </button>
                )}
              </div>
            </div>

            {/* Album Grid / Carousel: Portrait = Responsive Grid (1 col on mobile, 2 col on tablet/desktop) */}
            {effectiveOrientation === 'portrait' ? (
              <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 content-start">
                {orderedAlbums.map((album) => {
                  const albumTracks = tracks.filter(t => (t.album || 'Muzikale Krabbels').toLowerCase() === album.title.toLowerCase());
                  const trackCount = albumTracks.length > 0 ? albumTracks.length : (album.title === 'Muzikale Krabbels' ? tracks.length : 0);
                  const albumCover = getAlbumCover(album, albumTracks);

                  return (
                    <div
                      key={album.id}
                      onClick={() => {
                        if (album.title !== selectedAlbum) {
                          setLoopMode((prev) => (prev === 'off' ? 'all' : prev));
                        }
                        setSelectedAlbum(album.title);
                        setPhase('list');
                      }}
                      className="group relative bg-[#1c1916]/95 hover:bg-[#26201b] border border-earth-gold/30 hover:border-earth-gold/80 rounded-2xl p-3.5 transition-all duration-300 shadow-xl hover:shadow-earth-gold/15 cursor-pointer overflow-hidden flex flex-col justify-between"
                    >
                      <div className="flex items-center gap-3.5">
                        {/* Album Cover with Vinyl Record Accent */}
                        <div className="relative shrink-0">
                          {/* Vinyl Disc poking out */}
                          <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#111] border-2 border-[#333] shadow-md flex items-center justify-center group-hover:translate-x-3 transition-transform duration-500">
                            <div className="w-5 h-5 rounded-full bg-earth-gold/60 border border-white/20 flex items-center justify-center">
                              <div className="w-1.5 h-1.5 rounded-full bg-black" />
                            </div>
                          </div>

                          {/* Album Thumbnail */}
                          <div className="relative z-10 w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-black/70 border border-white/20 shadow-2xl">
                            <img
                              src={albumCover}
                              alt={album.title}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                const title = (album.title || '').toLowerCase();
                                const fallback = title.includes('echo')
                                  ? '/images/banner-boek-2.jpg'
                                  : title.includes('geboorte')
                                  ? '/images/banner-boek-1.jpg'
                                  : '/images/banner-boek-3.jpg';
                                if (target.src !== fallback && !target.src.endsWith(fallback)) {
                                  target.src = fallback;
                                }
                              }}
                            />
                          </div>
                        </div>

                        {/* Album Info */}
                        <div className="min-w-0 flex-1 pl-1">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="px-2 py-0.5 rounded-full bg-earth-gold/20 text-earth-gold border border-earth-gold/30 text-[10px] font-bold uppercase tracking-wider">
                              {t.albums.tracksCount(trackCount)}
                            </span>
                          </div>
                          <h3 className="font-serif text-base sm:text-lg font-bold text-white group-hover:text-earth-gold transition-colors truncate">
                            {album.title}
                          </h3>
                          <p className="text-xs text-earth-light/80 truncate mb-1">
                            {album.artist || 'Paul van Geenen'}
                          </p>
                          {album.description && (
                            <p className="text-[11px] text-white/50 line-clamp-2 leading-relaxed">
                              {album.description}
                            </p>
                          )}
                        </div>

                        {/* Share & Chevron indicators */}
                        <div className="shrink-0 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCopiedLinkState(false);
                              setSharingAlbum(album);
                            }}
                            title={musicLang === 'nl' ? 'Deel dit album' : 'Share this album'}
                            className="w-8 h-8 rounded-full bg-white/10 hover:bg-earth-gold text-earth-gold hover:text-black border border-earth-gold/30 flex items-center justify-center transition-all shadow-md cursor-pointer"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                          </button>
                          <div className="w-8 h-8 rounded-full bg-earth-gold/20 group-hover:bg-earth-gold text-earth-gold group-hover:text-black flex items-center justify-center transition-all shadow-md">
                            <ChevronRight className="w-4 h-4 ml-0.5 group-hover:translate-x-0.5 transition-transform" />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Landscape Mode: Maximized Album Cover with Swipe & Navigation (clean & full size) */
              (() => {
                const totalAlbums = orderedAlbums.length || 1;
                const safeIndex = ((landscapeAlbumIndex % totalAlbums) + totalAlbums) % totalAlbums;
                const currentAlb = orderedAlbums[safeIndex] || orderedAlbums[0];
                if (!currentAlb) return null;
                const albumTracks = tracks.filter(t => (t.album || 'Muzikale Krabbels').toLowerCase() === currentAlb.title.toLowerCase());
                const trackCount = albumTracks.length > 0 ? albumTracks.length : (currentAlb.title === 'Muzikale Krabbels' ? tracks.length : 0);
                const albumCover = getAlbumCover(currentAlb, albumTracks);

                const handlePrevAlbum = (e?: React.MouseEvent) => {
                  if (e) e.stopPropagation();
                  setLandscapeAlbumIndex(prev => (prev - 1 + totalAlbums) % totalAlbums);
                };

                const handleNextAlbum = (e?: React.MouseEvent) => {
                  if (e) e.stopPropagation();
                  setLandscapeAlbumIndex(prev => (prev + 1) % totalAlbums);
                };

                return (
                  <div 
                    className="flex-1 flex flex-col justify-center items-center relative select-none w-full h-full min-h-0 px-2 sm:px-4"
                    onTouchStart={(e) => {
                      albumTouchStartXRef.current = e.touches[0].clientX;
                      albumTouchStartYRef.current = e.touches[0].clientY;
                      setIsAlbumSwiping(true);
                    }}
                    onTouchMove={(e) => {
                      if (!isAlbumSwiping) return;
                      const dx = e.touches[0].clientX - albumTouchStartXRef.current;
                      const dy = Math.abs(e.touches[0].clientY - albumTouchStartYRef.current);
                      if (Math.abs(dx) > dy) {
                        setAlbumSwipeOffset(dx);
                      }
                    }}
                    onTouchEnd={() => {
                      if (isAlbumSwiping) {
                        if (albumSwipeOffset < -40) {
                          handleNextAlbum();
                        } else if (albumSwipeOffset > 40) {
                          handlePrevAlbum();
                        }
                        setAlbumSwipeOffset(0);
                        setIsAlbumSwiping(false);
                      }
                    }}
                    onMouseDown={(e) => {
                      albumTouchStartXRef.current = e.clientX;
                      setIsAlbumSwiping(true);
                    }}
                    onMouseMove={(e) => {
                      if (!isAlbumSwiping) return;
                      const dx = e.clientX - albumTouchStartXRef.current;
                      setAlbumSwipeOffset(dx);
                    }}
                    onMouseUp={() => {
                      if (isAlbumSwiping) {
                        if (albumSwipeOffset < -40) {
                          handleNextAlbum();
                        } else if (albumSwipeOffset > 40) {
                          handlePrevAlbum();
                        }
                        setAlbumSwipeOffset(0);
                        setIsAlbumSwiping(false);
                      }
                    }}
                    onMouseLeave={() => {
                      if (isAlbumSwiping) {
                        setAlbumSwipeOffset(0);
                        setIsAlbumSwiping(false);
                      }
                    }}
                  >
                    {/* Previous Album Button */}
                    <button
                      type="button"
                      onClick={handlePrevAlbum}
                      className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/80 hover:bg-earth-gold text-white hover:text-black border border-white/20 hover:border-earth-gold flex items-center justify-center transition-all shadow-xl active:scale-95 cursor-pointer backdrop-blur-md"
                      title="Vorig album"
                    >
                      <ChevronLeft className="w-6 h-6 -ml-0.5" />
                    </button>

                    {/* Next Album Button */}
                    <button
                      type="button"
                      onClick={handleNextAlbum}
                      className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/80 hover:bg-earth-gold text-white hover:text-black border border-white/20 hover:border-earth-gold flex items-center justify-center transition-all shadow-xl active:scale-95 cursor-pointer backdrop-blur-md"
                      title="Volgend album"
                    >
                      <ChevronRight className="w-6 h-6 ml-0.5" />
                    </button>

                    {/* Full Maximum Size Album Cover Showcase */}
                    <div className="w-full flex-1 flex items-center justify-center min-h-0 py-1 px-12 sm:px-16">
                      <motion.div
                        key={currentAlb.id || currentAlb.title}
                        initial={{ opacity: 0.7, scale: 0.95 }}
                        animate={{ 
                          opacity: 1, 
                          scale: 1, 
                          x: albumSwipeOffset 
                        }}
                        transition={{ type: 'spring', damping: 26, stiffness: 280 }}
                        onClick={() => {
                          setSelectedAlbum(currentAlb.title);
                          setPhase('list');
                        }}
                        className="relative cursor-pointer group flex items-center justify-center h-full max-h-[calc(100%-0.5rem)] max-w-full aspect-square"
                      >
                        {/* Subtle Vinyl Disc Peek Behind Cover */}
                        <div className="absolute -right-4 sm:-right-6 top-1/2 -translate-y-1/2 h-[90%] aspect-square rounded-full bg-[#111] border-2 border-[#333] shadow-2xl flex items-center justify-center group-hover:translate-x-3 transition-transform duration-500 pointer-events-none">
                          <div className="w-1/3 aspect-square rounded-full bg-earth-gold/60 border border-white/20 flex items-center justify-center">
                            <div className="w-1/3 aspect-square rounded-full bg-black" />
                          </div>
                        </div>

                        {/* Main Album Artwork Cover */}
                        <div className="relative z-10 h-full w-full rounded-2xl sm:rounded-3xl overflow-hidden bg-black/90 border-2 border-earth-gold/60 shadow-[0_10px_40px_rgba(0,0,0,0.8)] group-hover:border-earth-gold transition-all duration-300">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCopiedLinkState(false);
                              setSharingAlbum(currentAlb);
                            }}
                            title={musicLang === 'nl' ? 'Deel dit album' : 'Share this album'}
                            className="absolute top-3 right-3 z-30 w-9 h-9 rounded-full bg-black/75 hover:bg-earth-gold text-earth-gold hover:text-black border border-earth-gold/40 flex items-center justify-center transition-all shadow-lg cursor-pointer backdrop-blur-sm"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                          <img
                            src={albumCover}
                            alt={currentAlb.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.target as HTMLImageElement;
                              const title = (currentAlb.title || '').toLowerCase();
                              const fallback = title.includes('echo')
                                ? '/images/banner-boek-2.jpg'
                                : title.includes('geboorte')
                                ? '/images/banner-boek-1.jpg'
                                : '/images/banner-boek-3.jpg';
                              if (target.src !== fallback && !target.src.endsWith(fallback)) {
                                target.src = fallback;
                              }
                            }}
                          />
                          {/* Subtle title pill and open hint */}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/30 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-between p-4 text-center">
                            <div className="text-[11px] font-bold uppercase tracking-widest text-earth-gold">
                              {currentAlb.title} ({t.albums.tracksCount(trackCount)})
                            </div>
                            <div className="text-xs font-serif font-bold text-white bg-black/70 backdrop-blur-sm px-3.5 py-1.5 rounded-full self-center border border-earth-gold/40 shadow-lg">
                              {t.albums.openAlbum}
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    </div>
                  </div>
                );
              })()
            )}

            {/* Bottom Footer note (portrait only) */}
            {effectiveOrientation === 'portrait' && (
              <div className="pt-2 pb-1 text-center text-[11px] text-white/40 border-t border-white/10 mt-2">
                {t.albums.selectAlbumPrompt}
              </div>
            )}
          </div>
        )}

        {/* ---------------- 2. TRACKLIST VIEW ---------------- */}
        {phase === 'list' && (
          <div className={`relative z-20 flex flex-col h-full bg-gradient-to-b from-[#141210] via-[#1c1916] to-[#0d0b09] ${effectiveOrientation === 'landscape' ? 'p-2 sm:p-3 overflow-hidden' : 'overflow-y-auto custom-scrollbar p-4 sm:p-5'}`}>
            {/* Top Bar with Back to Albums button */}
            <div className={`flex items-center justify-between border-b border-white/10 ${effectiveOrientation === 'landscape' ? 'pb-1.5 mb-1.5' : 'pb-3 mb-3 sm:mb-4'}`}>
              <button
                type="button"
                onClick={() => setPhase('albums')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-earth-gold/15 hover:bg-earth-gold/25 text-earth-gold border border-earth-gold/40 text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-95"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{t.topNav.toAlbums}</span>
              </button>

              <div className="text-center min-w-0 px-2">
                <p className="text-[10px] uppercase tracking-widest text-earth-gold font-bold truncate">
                  {selectedAlbum || 'Muzikale Krabbels'}
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {(() => {
                  const matchingAlb = albums.find(a => a.title.toLowerCase() === (selectedAlbum || '').toLowerCase());
                  if (!matchingAlb) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setCopiedLinkState(false);
                        setSharingAlbum(matchingAlb);
                      }}
                      className="p-2 rounded-full border border-earth-gold/30 bg-earth-gold/10 hover:bg-earth-gold/20 text-earth-gold transition-all cursor-pointer shadow-md"
                      title={musicLang === 'nl' ? 'Deel dit album' : 'Share this album'}
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  );
                })()}
                {(() => {
                  const matchingAlb = albums.find(a => a.title.toLowerCase() === (selectedAlbum || '').toLowerCase());
                  const has24h = isBook24hGuidActive(matchingAlb);
                  const hasUnlim = isBookUnlimitedGuidActive(matchingAlb);
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setGuidCodeInput('');
                        setGuidFeedback(null);
                        setShowGuidModal(true);
                      }}
                      className={`p-2 rounded-full border transition-all cursor-pointer shadow-md flex items-center gap-1 ${
                        hasUnlim
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                          : has24h
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
                          : 'border-earth-gold/30 bg-earth-gold/10 hover:bg-earth-gold/20 text-earth-gold'
                      }`}
                      title="Boekcode / GUID invoeren om SoundTracks te ontgrendelen of op slot te zetten"
                    >
                      <KeyRound className="w-4 h-4" />
                    </button>
                  );
                })()}
                {canSelectSubtitles && (
                  <button
                    type="button"
                    onClick={() => setShowSubtitleMenu(true)}
                    className={`p-2 rounded-full border transition-all cursor-pointer shadow-md ${
                      subtitlesEnabled
                        ? 'border-earth-gold/60 bg-earth-gold/20 text-earth-gold hover:bg-earth-gold/30'
                        : 'border-white/10 bg-white/10 hover:bg-white/20 text-white/70 hover:text-white'
                    }`}
                    title={t.player.subtitlesTitle(subtitlesEnabled, subtitleLang)}
                  >
                    <Subtitles className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleShareTrack()}
                  className="p-2 rounded-full border border-earth-gold/30 hover:border-earth-gold bg-earth-gold/10 hover:bg-earth-gold/20 text-earth-gold hover:text-amber-300 cursor-pointer transition-all shadow-md"
                  title={t.topNav.shareTrack}
                >
                  <Share2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={toggleBrowserFullscreen}
                  className="p-2 rounded-full border transition-all bg-white/10 hover:bg-white/20 border-white/10 text-white cursor-pointer"
                  title={isBrowserFullscreen ? t.topNav.fullscreenExit : t.topNav.fullscreenEnter}
                >
                  {isBrowserFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                {!isMobileDevice && desktopViewMode === 'fullscreen' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDesktopViewMode('iphone');
                      if (isBrowserFullscreen) toggleBrowserFullscreen();
                    }}
                    className="p-2 rounded-full border transition-all bg-white/10 hover:bg-white/20 border-white/10 text-white cursor-pointer shadow-sm"
                    title={t.desktop.backToSimulator}
                  >
                    <Minimize2 className="w-4 h-4 text-earth-gold" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleOrientation}
                  className="p-2 rounded-full border transition-all bg-white/10 hover:bg-white/20 border-white/10 text-white cursor-pointer"
                  title={t.topNav.rotateScreen}
                >
                  <RotateCw className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Layout container: In landscape mode, full-bleed landscape photo with track title */}
            {(() => {
              const matchingAlbum = albums.find(a => a.title.toLowerCase() === (selectedAlbum || '').toLowerCase());
              const albumCover = getAlbumCover(matchingAlbum, currentAlbumTracks);

              return effectiveOrientation === 'landscape' ? (
                /* Landscape mode: Full-Height & Full-Width Landscape Track View (+ Vault Slide for Locked Tracks) */
                (() => {
                  const hasVaultSlide = lockedAlbumTracks.length > 0;
                  const unlockedCount = unlockedAlbumTracks.length;
                  const totalCarouselSlides = Math.max(1, unlockedCount + (hasVaultSlide ? 1 : 0));
                  const safeSlideIdx = ((landscapeTrackInListIndex % totalCarouselSlides) + totalCarouselSlides) % totalCarouselSlides;
                  const isVaultSlide = hasVaultSlide && safeSlideIdx >= unlockedCount;

                  const currentUnlockedItem = !isVaultSlide
                    ? (unlockedAlbumTracks[safeSlideIdx] || unlockedAlbumTracks[0])
                    : null;
                  const currentTrackInList = currentUnlockedItem?.track;

                  const masterIdx = currentTrackInList ? tracks.findIndex(t => t.id === currentTrackInList.id) : -1;
                  const playIdx = masterIdx !== -1 ? masterIdx : (currentUnlockedItem?.albumIdx ?? 0);
                  const isSelected = currentTrackInList ? currentTrackIndex === playIdx : false;
                  const isTrackActiveAndPlaying = isSelected && isPlaying;
                  const trackArtwork = currentTrackInList
                    ? (currentTrackInList.landscapeJpg || currentTrackInList.portraitJpg || currentTrackInList.thumbnailJpg || albumCover)
                    : albumCover;

                  const handlePrevTrackInList = (e?: React.MouseEvent) => {
                    if (e) e.stopPropagation();
                    setLandscapeTrackInListIndex(prev => (prev - 1 + totalCarouselSlides) % totalCarouselSlides);
                  };

                  const handleNextTrackInList = (e?: React.MouseEvent) => {
                    if (e) e.stopPropagation();
                    setLandscapeTrackInListIndex(prev => (prev + 1) % totalCarouselSlides);
                  };

                  return (
                    <div 
                      className="flex-1 flex flex-col justify-between items-center relative select-none w-full h-full min-h-0 px-2 sm:px-4"
                      onTouchStart={(e) => {
                        trackListTouchStartXRef.current = e.touches[0].clientX;
                        trackListTouchStartYRef.current = e.touches[0].clientY;
                        setIsTrackListSwiping(true);
                      }}
                      onTouchMove={(e) => {
                        if (!isTrackListSwiping) return;
                        const dx = e.touches[0].clientX - trackListTouchStartXRef.current;
                        const dy = Math.abs(e.touches[0].clientY - trackListTouchStartYRef.current);
                        if (Math.abs(dx) > dy) {
                          setTrackListSwipeOffset(dx);
                        }
                      }}
                      onTouchEnd={() => {
                        if (isTrackListSwiping) {
                          if (trackListSwipeOffset < -40) {
                            handleNextTrackInList();
                          } else if (trackListSwipeOffset > 40) {
                            handlePrevTrackInList();
                          }
                          setTrackListSwipeOffset(0);
                          setIsTrackListSwiping(false);
                        }
                      }}
                      onMouseDown={(e) => {
                        trackListTouchStartXRef.current = e.clientX;
                        setIsTrackListSwiping(true);
                      }}
                      onMouseMove={(e) => {
                        if (!isTrackListSwiping) return;
                        const dx = e.clientX - trackListTouchStartXRef.current;
                        setTrackListSwipeOffset(dx);
                      }}
                      onMouseUp={() => {
                        if (isTrackListSwiping) {
                          if (trackListSwipeOffset < -40) {
                            handleNextTrackInList();
                          } else if (trackListSwipeOffset > 40) {
                            handlePrevTrackInList();
                          }
                          setTrackListSwipeOffset(0);
                          setIsTrackListSwiping(false);
                        }
                      }}
                      onMouseLeave={() => {
                        if (isTrackListSwiping) {
                          setTrackListSwipeOffset(0);
                          setIsTrackListSwiping(false);
                        }
                      }}
                    >
                      {/* Previous Slide Button */}
                      {totalCarouselSlides > 1 && (
                        <button
                          type="button"
                          onClick={handlePrevTrackInList}
                          className="absolute left-1 md:left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/80 hover:bg-earth-gold text-white hover:text-black border border-white/20 hover:border-earth-gold flex items-center justify-center transition-all shadow-2xl active:scale-95 cursor-pointer backdrop-blur-md"
                          title="Vorige"
                        >
                          <ChevronLeft className="w-6 h-6 -ml-0.5" />
                        </button>
                      )}

                      {/* Next Slide Button */}
                      {totalCarouselSlides > 1 && (
                        <button
                          type="button"
                          onClick={handleNextTrackInList}
                          className="absolute right-1 md:right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/80 hover:bg-earth-gold text-white hover:text-black border border-white/20 hover:border-earth-gold flex items-center justify-center transition-all shadow-2xl active:scale-95 cursor-pointer backdrop-blur-md"
                          title="Volgende"
                        >
                          <ChevronRight className="w-6 h-6 ml-0.5" />
                        </button>
                      )}

                      {/* Full Landscape Track Artwork OR Landscape Vault Template */}
                      <div className="w-full flex-1 flex items-center justify-center min-h-0 px-8 sm:px-12 py-1">
                        {isVaultSlide ? (
                          <motion.div
                            key="landscape-vault-card"
                            initial={{ opacity: 0.6, scale: 0.98 }}
                            animate={{
                              opacity: 1,
                              scale: 1,
                              x: trackListSwipeOffset
                            }}
                            transition={{ type: 'spring', damping: 26, stiffness: 280 }}
                            onClick={(e) => handleRattleLock('landscape-vault-all', e)}
                            className="w-full h-full max-h-full rounded-2xl sm:rounded-3xl overflow-hidden relative shadow-2xl border-2 border-earth-gold/40 bg-gradient-to-br from-[#17120e] via-[#0e0b09] to-[#060504] flex flex-col justify-between p-3 sm:p-5 cursor-pointer"
                          >
                            {/* Subtle blurred album cover ambiance */}
                            <img
                              src={albumCover}
                              alt=""
                              aria-hidden="true"
                              className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-15 pointer-events-none"
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/70 pointer-events-none" />

                            {/* Top Row: Vault Header */}
                            <div className="relative z-10 flex items-center justify-between gap-2">
                              <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-earth-gold border border-earth-gold/40 text-xs sm:text-sm font-bold uppercase tracking-wider shadow-lg flex items-center gap-1.5">
                                <Lock className="w-3.5 h-3.5 text-earth-gold" />
                                <span>{lockedAlbumTracks.length} {lockedAlbumTracks.length === 1 ? 'nummer' : 'nummers'} op slot</span>
                              </span>
                              <span className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono text-white/70">
                                {unlockedAlbumTracks.length} / {currentAlbumTracks.length} open
                              </span>
                            </div>

                            {/* Center: Responsive Landscape Grid of All Remaining Locks */}
                            <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center my-1.5 overflow-y-auto custom-scrollbar px-1">
                              <div
                                className={`grid gap-1.5 sm:gap-2 w-full my-auto ${
                                  lockedAlbumTracks.length <= 12
                                    ? 'grid-cols-6'
                                    : lockedAlbumTracks.length <= 24
                                    ? 'grid-cols-8'
                                    : 'grid-cols-8 sm:grid-cols-10'
                                }`}
                              >
                                {lockedAlbumTracks.map(({ track: lockedTr, albumIdx }) => {
                                  const lockKey = `land-lock-${lockedTr.id || albumIdx}`;
                                  const isRattling = rattlingLockKey === lockKey || rattlingLockKey === 'landscape-vault-all';
                                  return (
                                    <motion.button
                                      key={lockKey}
                                      type="button"
                                      onClick={(e) => handleRattleLock(lockKey, e)}
                                      animate={
                                        isRattling
                                          ? {
                                              rotate: [0, -18, 18, -14, 14, -9, 9, -4, 4, 0],
                                              x: [0, -4, 4, -3, 3, -1.5, 1.5, 0],
                                              scale: [1, 1.12, 1.08, 1.1, 1]
                                            }
                                          : { rotate: 0, x: 0, scale: 1 }
                                      }
                                      transition={{ duration: 0.48, ease: 'easeInOut' }}
                                      className="aspect-square rounded-lg sm:rounded-xl bg-gradient-to-b from-earth-gold/15 via-black/70 to-black/90 border border-earth-gold/35 hover:border-earth-gold hover:bg-earth-gold/25 flex flex-col items-center justify-center gap-0.5 shadow-md transition-colors cursor-pointer group/lock"
                                      title={`Track ${albumIdx + 1} (Op slot)`}
                                    >
                                      <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-earth-gold group-hover/lock:text-amber-200 transition-colors" />
                                      <span className="text-[9px] sm:text-[10px] font-mono font-bold text-earth-gold/80 group-hover/lock:text-white leading-none">
                                        {String(albumIdx + 1).padStart(2, '0')}
                                      </span>
                                    </motion.button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Bottom Row */}
                            <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] sm:text-xs text-white/50 font-serif italic">
                              <span>Scan de QR-code in het boek om een nummer vrij te spelen</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setGuidCodeInput('');
                                  setGuidFeedback(null);
                                  setShowGuidModal(true);
                                }}
                                className="not-italic font-sans font-bold text-[10px] px-2.5 py-1 rounded-full bg-earth-gold/15 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 flex items-center gap-1 transition-all cursor-pointer shrink-0"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Code invoeren</span>
                              </button>
                            </div>
                          </motion.div>
                        ) : currentTrackInList ? (
                          <motion.div
                            key={currentTrackInList.id || currentTrackInList.title}
                            initial={{ opacity: 0.6, scale: 0.98 }}
                            animate={{ 
                              opacity: 1, 
                              scale: 1, 
                              x: trackListSwipeOffset 
                            }}
                            transition={{ type: 'spring', damping: 26, stiffness: 280 }}
                            onClick={() => playTrack(playIdx)}
                            className="w-full h-full max-h-full rounded-2xl sm:rounded-3xl overflow-hidden relative shadow-2xl border-2 border-earth-gold/40 hover:border-earth-gold transition-all cursor-pointer group bg-black/90 flex flex-col justify-between"
                          >
                            {/* Full Landscape Photo Covering Available Container */}
                            <img
                              src={trackArtwork}
                              alt={currentTrackInList.title}
                              className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-700 pointer-events-none"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = albumCover;
                              }}
                            />

                            {/* Gradient Vignette for High Legibility */}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-black/60 pointer-events-none" />

                            {/* Top Row Overlay: Track Index & Play Indicator */}
                            <div className="relative z-10 p-3 sm:p-4 flex items-center justify-between pointer-events-none">
                              <div className="flex items-center gap-2">
                                <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md text-earth-gold border border-earth-gold/40 text-xs sm:text-sm font-bold uppercase tracking-wider shadow-lg">
                                  Track {(currentUnlockedItem?.albumIdx ?? 0) + 1} / {currentAlbumTracks.length}
                                </span>
                              </div>

                              {/* Play or Equalizer Pulse Badge */}
                              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/70 backdrop-blur-md border border-earth-gold/60 text-earth-gold flex items-center justify-center shadow-2xl group-hover:scale-110 group-hover:bg-earth-gold group-hover:text-black transition-all">
                                {isTrackActiveAndPlaying ? (
                                  <div className="flex items-end gap-1 h-5">
                                    <span className="w-1 bg-current animate-bounce h-full" style={{ animationDelay: '0ms' }} />
                                    <span className="w-1 bg-current animate-bounce h-full" style={{ animationDelay: '150ms' }} />
                                    <span className="w-1 bg-current animate-bounce h-full" style={{ animationDelay: '300ms' }} />
                                  </div>
                                ) : (
                                  <Play className="w-5 h-5 fill-current ml-0.5" />
                                )}
                              </div>
                            </div>

                            {/* Bottom Row Overlay: Track Title and Artist */}
                            <div className="relative z-10 p-3 sm:p-5 flex flex-col items-start gap-1 pointer-events-none">
                              <h3 className="font-serif text-xl sm:text-2xl md:text-3xl font-bold text-white tracking-wide drop-shadow-md">
                                {currentTrackInList.title}
                              </h3>
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <p className="text-xs sm:text-sm text-earth-light font-medium drop-shadow-sm">
                                  {matchingAlbum?.artist || 'Paul van Geenen'}
                                </p>
                                <span className="px-2 py-0.5 rounded-md bg-earth-gold/20 text-earth-gold border border-earth-gold/30 text-[10px] font-medium flex items-center gap-1 backdrop-blur-sm">
                                  <Music2 className="w-3 h-3" />
                                  <span>Muziek</span>
                                </span>
                                {currentTrackInList.audiobook && (
                                  <span className="px-2 py-0.5 rounded-md bg-blue-500/30 text-blue-200 border border-blue-400/30 text-[10px] font-medium flex items-center gap-1 backdrop-blur-sm">
                                    <Headphones className="w-3 h-3" />
                                    <span>Audiobook</span>
                                  </span>
                                )}
                                {currentTrackInList.reflection && (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-500/30 text-amber-200 border border-amber-400/30 text-[10px] font-medium flex items-center gap-1 backdrop-blur-sm">
                                    <BookOpen className="w-3 h-3" />
                                    <span>Reflectie</span>
                                  </span>
                                )}
                                {currentTrackInList.videoMov && (
                                  <span className="px-2 py-0.5 rounded-md bg-purple-500/30 text-purple-200 border border-purple-400/30 text-[10px] font-medium flex items-center gap-1 backdrop-blur-sm">
                                    <Film className="w-3 h-3" />
                                    <span>Video</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </motion.div>
                        ) : null}
                      </div>
                    </div>
                  );
                })()
              ) : (
                /* Portrait Mode: Full Stack Layout */
                <>
                  {/* Album Header Showcase with Full, Clearly Visible Album Cover */}
                  <div className="flex flex-col items-center text-center mb-6 pt-1">
                    {/* Full Album Cover: Clearly and Fully Visible */}
                    <div className="relative w-48 h-48 sm:w-56 sm:h-56 max-w-[80vw] rounded-2xl overflow-hidden bg-black/80 border-2 border-earth-gold/50 shadow-2xl shadow-black/80">
                      <img
                        src={albumCover}
                        alt={selectedAlbum || 'Album'}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = logoHeader;
                        }}
                      />
                    </div>

                    {/* Album Details */}
                    <div className="mt-3.5 space-y-1.5 flex flex-col items-center">
                      <h3 className="font-serif text-xl sm:text-2xl font-bold text-white tracking-wide">
                        {selectedAlbum || 'Muzikale Krabbels'}
                      </h3>
                      <p className="text-xs sm:text-sm text-earth-light/80 font-medium">
                        {matchingAlbum?.artist || 'Paul van Geenen'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5">
                        <span className="inline-block px-3 py-0.5 rounded-full bg-earth-gold/15 text-earth-gold border border-earth-gold/30 text-[11px] font-bold">
                          {currentAlbumTracks.length} {t.tracklist.tracksCount(currentAlbumTracks.length)}
                        </span>
                        {isBookUnlimitedGuidActive(matchingAlbum) && (
                          <button
                            type="button"
                            onClick={() => {
                              setGuidCodeInput('');
                              setGuidFeedback(null);
                              setShowGuidModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[10px] font-bold cursor-pointer hover:bg-emerald-500/30 transition-all"
                            title="Onbeperkte vrijgave actief — klik om de code nogmaals in te voeren en weer op slot te zetten"
                          >
                            <LockOpen className="w-3 h-3" />
                            <span>Onbeperkt open (Code)</span>
                          </button>
                        )}
                        {!isBookUnlimitedGuidActive(matchingAlbum) && isBook24hGuidActive(matchingAlbum) && (
                          <button
                            type="button"
                            onClick={() => {
                              setGuidCodeInput('');
                              setGuidFeedback(null);
                              setShowGuidModal(true);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold cursor-pointer hover:bg-amber-500/30 transition-all"
                          >
                            <Clock className="w-3 h-3" />
                            <span>24u Vrijgave Actief</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Track List: Responsive Grid in Portrait Mode (Unlocked Covers + Single Vault Card with Remaining Locks) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 flex-1 pb-4">
                    <div className="flex items-center justify-between mb-1 px-1 col-span-full">
                      <h4 className="text-xs font-bold uppercase tracking-widest text-white/50">
                        {t.tracklist.tracksHeader(currentAlbumTracks.length)}
                      </h4>
                      {lockedAlbumTracks.length > 0 && (
                        <span className="text-[11px] font-mono text-earth-gold/80 flex items-center gap-1">
                          <Lock className="w-3 h-3" />
                          <span>{unlockedAlbumTracks.length} open • {lockedAlbumTracks.length} op slot</span>
                        </span>
                      )}
                    </div>
                    
                    {/* 1. Render all unlocked tracks with their full art covers */}
                    {unlockedAlbumTracks.map(({ track, albumIdx }) => {
                      const masterIdx = tracks.findIndex(t => t.id === track.id);
                      const playIdx = masterIdx !== -1 ? masterIdx : albumIdx;
                      const isSelected = currentTrackIndex === playIdx;
                      const trackArtwork = getTrackCoverJpg(track) || track.portraitJpg || track.thumbnailJpg || track.landscapeJpg || albumCover;

                      return (
                        <div
                          key={track.id}
                          onClick={() => playTrack(playIdx)}
                          className={`group relative w-full max-w-sm mx-auto aspect-square rounded-2xl overflow-hidden border-2 transition-all duration-300 cursor-pointer shadow-2xl bg-black/90 active:scale-[0.98] ${
                            isSelected 
                              ? 'border-earth-gold ring-2 ring-earth-gold/40 shadow-earth-gold/20' 
                              : 'border-white/10 hover:border-earth-gold/60'
                          }`}
                        >
                          {/* Ambient blur for soft glow and graceful framing */}
                          <img
                            src={trackArtwork}
                            alt=""
                            aria-hidden="true"
                            className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-30 pointer-events-none"
                          />

                          {/* Full track cover image */}
                          <img
                            src={trackArtwork}
                            alt={track.title}
                            className="relative z-10 w-full h-full object-contain p-1.5 sm:p-2.5 group-hover:scale-105 transition-transform duration-500 pointer-events-none drop-shadow-[0_10px_30px_rgba(0,0,0,0.8)]"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              const target = e.currentTarget;
                              if (albumCover && target.src !== albumCover) {
                                target.src = albumCover;
                              }
                            }}
                          />

                          {/* Playing State Indicator Badge */}
                          {isSelected && isPlaying && (
                            <div className="absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-black/85 backdrop-blur-md border border-earth-gold/60 flex items-center gap-1.5 shadow-xl">
                              <div className="flex items-end gap-0.5 h-3 text-earth-gold">
                                <span className="w-1 bg-current rounded-full animate-bounce h-full" style={{ animationDelay: '0ms' }} />
                                <span className="w-1 bg-current rounded-full animate-bounce h-2/3" style={{ animationDelay: '150ms' }} />
                                <span className="w-1 bg-current rounded-full animate-bounce h-4/5" style={{ animationDelay: '300ms' }} />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* 2. Single Vault Template Card (same size as a soundtrack art cover) holding all remaining locks */}
                    {lockedAlbumTracks.length > 0 && (
                      <div
                        key="portrait-vault-card"
                        onClick={(e) => handleRattleLock('portrait-vault-all', e)}
                        className="relative w-full max-w-sm mx-auto aspect-square rounded-2xl overflow-hidden border-2 border-earth-gold/35 hover:border-earth-gold/60 transition-all duration-300 shadow-2xl bg-gradient-to-br from-[#17120e] via-[#0e0b09] to-[#060504] flex flex-col justify-between p-3.5 sm:p-4 select-none cursor-pointer"
                      >
                        {/* Subtle ambient blur of album cover without revealing track art */}
                        <img
                          src={albumCover}
                          alt=""
                          aria-hidden="true"
                          className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-15 pointer-events-none"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/75 pointer-events-none" />

                        {/* Top Bar inside Vault Template */}
                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <span className="px-2.5 py-1 rounded-full bg-black/80 border border-earth-gold/40 text-earth-gold text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 shadow-md">
                            <Lock className="w-3 h-3 text-earth-gold" />
                            <span>{lockedAlbumTracks.length} op slot</span>
                          </span>
                          <span className="text-[10px] font-mono text-white/60 bg-white/5 px-2 py-0.5 rounded-full border border-white/10">
                            {unlockedAlbumTracks.length}/{currentAlbumTracks.length}
                          </span>
                        </div>

                        {/* Center Grid of All Remaining Locks */}
                        <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center my-2 overflow-y-auto custom-scrollbar pr-0.5">
                          <div
                            className={`grid gap-1.5 w-full my-auto ${
                              lockedAlbumTracks.length <= 9
                                ? 'grid-cols-3'
                                : lockedAlbumTracks.length <= 16
                                ? 'grid-cols-4'
                                : lockedAlbumTracks.length <= 30
                                ? 'grid-cols-5'
                                : lockedAlbumTracks.length <= 42
                                ? 'grid-cols-6'
                                : 'grid-cols-7'
                            }`}
                          >
                            {lockedAlbumTracks.map(({ track: lockedTr, albumIdx }) => {
                              const lockKey = `port-lock-${lockedTr.id || albumIdx}`;
                              const isRattling = rattlingLockKey === lockKey || rattlingLockKey === 'portrait-vault-all';
                              return (
                                <motion.button
                                  key={lockKey}
                                  type="button"
                                  onClick={(e) => handleRattleLock(lockKey, e)}
                                  animate={
                                    isRattling
                                      ? {
                                          rotate: [0, -18, 18, -14, 14, -9, 9, -4, 4, 0],
                                          x: [0, -4, 4, -3, 3, -1.5, 1.5, 0],
                                          scale: [1, 1.12, 1.08, 1.1, 1]
                                        }
                                      : { rotate: 0, x: 0, scale: 1 }
                                  }
                                  transition={{ duration: 0.48, ease: 'easeInOut' }}
                                  className="aspect-square rounded-lg bg-gradient-to-b from-earth-gold/15 via-black/75 to-black/95 border border-earth-gold/30 hover:border-earth-gold hover:bg-earth-gold/25 flex flex-col items-center justify-center gap-0.5 shadow-md transition-colors cursor-pointer group/lock"
                                  title={`Track ${albumIdx + 1} (Op slot)`}
                                >
                                  <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-earth-gold group-hover/lock:text-amber-200 transition-colors" />
                                  <span className="text-[8px] sm:text-[9px] font-mono font-bold text-earth-gold/80 group-hover/lock:text-white leading-none">
                                    {String(albumIdx + 1).padStart(2, '0')}
                                  </span>
                                </motion.button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Subtle bottom caption + Code Entry Button */}
                        <div className="relative z-10 flex items-center justify-between gap-2 text-[10px] text-white/50 font-serif italic">
                          <span className="truncate">Ontgrendel met QR-code in het boek</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setGuidCodeInput('');
                              setGuidFeedback(null);
                              setShowGuidModal(true);
                            }}
                            className="not-italic font-sans font-bold text-[10px] px-2.5 py-1 rounded-full bg-earth-gold/15 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 flex items-center gap-1 transition-all cursor-pointer shrink-0"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Code</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {/* Bottom Footer note (portrait only) */}
            {effectiveOrientation === 'portrait' && (
              <div className="pt-4 pb-2 text-center text-[11px] text-white/40 border-t border-white/10 mt-4">
                Selecteer een nummer om de visuele speler te starten
              </div>
            )}
          </div>
        )}

        {/* ---------------- 3. IMMERSIVE PLAYER VIEW ---------------- */}
        {phase === 'player' && (
          <div 
            className="relative w-full h-full overflow-hidden bg-black flex flex-col justify-between touch-none select-none cursor-grab active:cursor-grabbing"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
          >
            {/* Direct Track / QR Entry Fade-In Curtain: keeps pure black until right SoundTrack & artwork are loaded, then fades calmly in */}
            {directEntryCurtainVisible && (
              <motion.div
                key="direct-entry-curtain"
                initial={{ opacity: 1 }}
                animate={{ opacity: directEntryReadyToReveal ? 0 : 1 }}
                transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                className="fixed inset-0 z-[70] bg-black pointer-events-none"
              />
            )}

            {/* Cinematic Track Unlock Ceremony: Lock appears -> Rattles with sound -> SoundTrack Cover Fades in for 5s -> Fades out to Player */}
            <AnimatePresence>
              {unlockCeremonyPhase !== 'idle' && (
                <motion.div
                  key="unlock-ceremony-overlay"
                  initial={{ opacity: 1 }}
                  animate={{ opacity: unlockCeremonyPhase === 'fading-out' ? 0 : 1 }}
                  exit={{ opacity: 0 }}
                  transition={{
                    duration: unlockCeremonyPhase === 'fading-out' ? 1.05 : 0.35,
                    ease: [0.4, 0, 0.2, 1]
                  }}
                  className="absolute inset-0 z-50 bg-black flex flex-col items-center justify-center p-6 pointer-events-auto select-none"
                >
                  {/* Warm Ambient Golden Glow */}
                  <motion.div
                    animate={{
                      scale: unlockCeremonyPhase === 'opening' || unlockCeremonyPhase === 'cover-in' || unlockCeremonyPhase === 'fading-out' ? 1.6 : 1,
                      opacity: unlockCeremonyPhase === 'fading-out' ? 0 : unlockCeremonyPhase === 'opening' || unlockCeremonyPhase === 'cover-in' ? 0.55 : 0.25
                    }}
                    transition={{ duration: 0.7 }}
                    className="absolute w-64 h-64 sm:w-80 sm:h-80 rounded-full bg-earth-gold/30 blur-3xl pointer-events-none"
                  />

                  {unlockCeremonyPhase === 'cover-in' || unlockCeremonyPhase === 'fading-out' ? (
                    <motion.div
                      key="ceremony-cover"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
                      className="relative z-10 flex flex-col items-center text-center space-y-5 max-w-sm"
                    >
                      <div className="w-64 h-64 sm:w-72 sm:h-72 rounded-2xl overflow-hidden border-2 border-earth-gold/60 shadow-[0_25px_70px_rgba(0,0,0,0.95)] bg-black">
                        <img
                          src={getTrackCoverCandidates(currentTrack, effectiveOrientation)[0]}
                          alt={currentTrack?.title || 'SoundTrack'}
                          className="w-full h-full object-contain"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const img = e.currentTarget;
                            const candidates = getTrackCoverCandidates(currentTrack, effectiveOrientation);
                            const nextIdx = Number(img.dataset.fallbackIdx || '0') + 1;
                            if (nextIdx < candidates.length) {
                              img.dataset.fallbackIdx = String(nextIdx);
                              img.src = candidates[nextIdx];
                            }
                          }}
                        />
                      </div>
                      <div className="space-y-1">
                        {!unlockCeremonyWasAlreadyUnlocked && (
                          <span className="text-[11px] uppercase tracking-[0.2em] text-earth-gold font-mono font-bold block">
                            SoundTrack Ontgrendeld
                          </span>
                        )}
                        <h3 className="text-2xl sm:text-3xl font-serif font-bold text-white">
                          {currentTrack?.title}
                        </h3>
                      </div>
                    </motion.div>
                  ) : (
                    <div className="relative z-10 flex flex-col items-center space-y-5 text-center">
                      {/* Ornate Metallic Lock Emblem */}
                      <motion.div
                        animate={
                          unlockCeremonyPhase === 'rattling'
                            ? {
                                rotate: [0, -18, 18, -15, 15, -10, 10, -6, 6, 0],
                                x: [0, -8, 8, -6, 6, -4, 4, -2, 2, 0],
                                scale: [1, 1.08, 1.05, 1.1, 1.04, 1]
                              }
                            : unlockCeremonyPhase === 'opening'
                            ? { scale: 1.14, rotate: 0, x: 0 }
                            : { scale: 1, rotate: 0, x: 0 }
                        }
                        transition={{
                          duration: unlockCeremonyPhase === 'rattling' ? 0.58 : 0.8,
                          ease: 'easeInOut'
                        }}
                        className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-3xl bg-gradient-to-b from-[#2a2118] via-[#15100c] to-[#080604] border-2 border-earth-gold/60 shadow-[0_0_60px_rgba(212,175,55,0.35)] flex items-center justify-center"
                      >
                        {unlockCeremonyPhase === 'opening' ? (
                          <LockOpen className="w-14 h-14 sm:w-16 sm:h-16 text-amber-300 drop-shadow-[0_0_20px_rgba(252,211,77,0.8)]" />
                        ) : (
                          <Lock className="w-14 h-14 sm:w-16 sm:h-16 text-earth-gold drop-shadow-[0_0_15px_rgba(212,175,55,0.5)]" />
                        )}
                      </motion.div>
                      {!unlockCeremonyWasAlreadyUnlocked && (
                        <span className="text-xs uppercase tracking-[0.2em] text-earth-gold font-mono font-bold">
                          SoundTrack Ontgrendeld
                        </span>
                      )}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
            {/* Background Image Layer: Ribbon Filmstrip of previous, current, and next track (Pure physical slide, ZERO opacity fade) */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none bg-black">
              {/* Left Panel: Previous Track Image */}
              {prevBgImage && (
                <div
                  className="absolute inset-0 w-full h-full overflow-hidden bg-black"
                  style={{
                    transform: `translateX(calc(-100% + ${dragX}px))`,
                    transition: isSwipingRelease ? 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)' : 'none'
                  }}
                >
                  <img
                    src={prevBgImage}
                    alt={prevTrack?.title || 'Previous track'}
                    className="w-full h-full object-cover object-center select-none pointer-events-none"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                </div>
              )}

              {/* End-of-track cinematic fade: fade to black, switch track, then fade the new image in */}
              <motion.div
                initial={false}
                animate={{ opacity: endTransitionPhase === 'fadingOut' ? 1 : 0 }}
                transition={{
                  duration: (endTransitionPhase === 'fadingOut' ? END_FADE_OUT_MS : END_FADE_IN_MS) / 1000,
                  ease: [0.45, 0, 0.55, 1]
                }}
                className="absolute inset-0 w-full h-full bg-black z-20 pointer-events-none"
              />

              {/* Soundtrack cover shown after single-track playback finishes (fade-in and stay, full screen without distortion or text) */}
              {showEndedSoundtrackCover && currentTrack && (
                <div className="absolute inset-0 w-full h-full bg-black z-[15] flex items-center justify-center overflow-hidden pointer-events-none">
                  <img
                    src={getTrackCoverCandidates(currentTrack, effectiveOrientation)[0]}
                    alt=""
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-45 brightness-75 select-none pointer-events-none"
                    referrerPolicy="no-referrer"
                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                  />
                  <img
                    src={getTrackCoverCandidates(currentTrack, effectiveOrientation)[0]}
                    alt={currentTrack.title || 'SoundTrack'}
                    className="relative z-10 w-full h-full object-contain object-center select-none"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      const candidates = getTrackCoverCandidates(currentTrack, effectiveOrientation);
                      const nextIdx = Number(img.dataset.fallbackIdx || '0') + 1;
                      if (nextIdx < candidates.length) {
                        img.dataset.fallbackIdx = String(nextIdx);
                        img.src = candidates[nextIdx];
                      }
                    }}
                  />
                </div>
              )}

              {/* Center Panel: Current Track Image / Looping Video Fallback / Dynamic Slideshow */}
              {(() => {
                const fallbackLoopVideoUrl =
                  effectiveFormat !== 'video' &&
                  currentTrack &&
                  isAmbientLoopVideoTrack(currentTrack, effectiveOrientation)
                    ? effectiveOrientation === 'portrait'
                      ? currentTrack.videoPortrait || currentTrack.videoMov || currentTrack.videoLandscape
                      : currentTrack.videoLandscape || currentTrack.videoMov || currentTrack.videoPortrait
                    : undefined;

                if (fallbackLoopVideoUrl) {
                  const alternateLoopVideoUrl =
                    effectiveOrientation === 'portrait'
                      ? currentTrack?.videoLandscape || currentTrack?.videoMov
                      : currentTrack?.videoPortrait || currentTrack?.videoMov;
                  return (
                    <div
                      className="absolute inset-0 w-full h-full overflow-hidden z-10 bg-black flex items-center justify-center"
                      style={{
                        transform: `translateX(${dragX}px)`,
                        transition: isSwipingRelease ? 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)' : 'none'
                      }}
                    >
                      <CrossfadeLoopVideo
                        key={fallbackLoopVideoUrl}
                        src={fallbackLoopVideoUrl}
                        alternateSrc={alternateLoopVideoUrl}
                        isPlaying={isPlaying}
                      />
                    </div>
                  );
                }

                if (!currBgImage) return null;
                return (
                  <div
                    className="absolute inset-0 w-full h-full overflow-hidden z-10 bg-black"
                    style={{
                      transform: `translateX(${dragX}px)`,
                      transition: isSwipingRelease ? 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)' : 'none'
                    }}
                  >
                    <TrackSlideshowLayer
                      baseImageUrl={currBgImage}
                      alt={currentTrack?.title || 'Current track'}
                      fallbackImageUrl={
                        effectiveOrientation === 'landscape'
                          ? (startupLandscape || startupPortrait)
                          : (startupPortrait || startupLandscape)
                      }
                      slides={[]}
                      currentTime={currentTime}
                      isPlaying={isPlaying}
                      trackKey={String(currentTrack?.id || currentTrackFolder || currBgImage)}
                    />
                  </div>
                );
              })()}

              {/* Right Panel: Next Track Image */}
              {nextBgImage && (
                <div
                  className="absolute inset-0 w-full h-full overflow-hidden bg-black"
                  style={{
                    transform: `translateX(calc(100% + ${dragX}px))`,
                    transition: isSwipingRelease ? 'transform 0.28s cubic-bezier(0.25, 1, 0.5, 1)' : 'none'
                  }}
                >
                  <img
                    src={nextBgImage}
                    alt={nextTrack?.title || 'Next track'}
                    className="w-full h-full object-cover object-center select-none pointer-events-none"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                </div>
              )}

              {/* Persistent Video Player: Stays continuously mounted across swiping gestures to eliminate black flickering */}
              <div
                className={`absolute inset-0 w-full h-full overflow-hidden z-10 flex items-center justify-center bg-black pointer-events-none ${
                  effectiveFormat === 'video' && currentMediaUrl ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  transform: (isSwiping || isSwipingRelease) ? `translateX(${dragX}px)` : 'none',
                  transition: isSwipingRelease ? 'transform 0.3s cubic-bezier(0.25, 1, 0.5, 1)' : 'none'
                }}
              >
                <video
                  ref={videoRef}
                  playsInline
                  preload="auto"
                  className="w-full h-full object-cover object-center bg-transparent"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
                  onTimeUpdate={() => {
                    if (effectiveFormat === 'video') handleMediaTimeUpdate(videoRef.current);
                  }}
                  onSeeked={() => {
                    if (videoRef.current && effectiveFormat === 'video' && pendingOrientationResumeRef.current) {
                      const { shouldPlay } = pendingOrientationResumeRef.current;
                      pendingOrientationResumeRef.current = null;
                      savedTimeRef.current = 0;
                      shouldAutoPlayRef.current = false;
                      if (shouldPlay) {
                        videoRef.current.play().catch(() => {});
                      }
                    }
                  }}
                  onCanPlay={() => {
                    if (videoRef.current && effectiveFormat === 'video') {
                      if (pendingOrientationResumeRef.current) {
                        const { time, shouldPlay } = pendingOrientationResumeRef.current;
                        if (Math.abs(videoRef.current.currentTime - time) > 0.5) {
                          try {
                            videoRef.current.currentTime = time;
                          } catch {
                            // ignore
                          }
                          return;
                        }
                        pendingOrientationResumeRef.current = null;
                        savedTimeRef.current = 0;
                        shouldAutoPlayRef.current = false;
                        if (shouldPlay) {
                          videoRef.current.play().catch(() => {});
                        }
                        return;
                      }
                      if ((shouldAutoPlayRef.current || isDirectVideoRequested.current) && !shareTapGateActiveRef.current && shareTapGateTrackIdx === null) {
                        shouldAutoPlayRef.current = false;
                        isDirectVideoRequested.current = false;
                        startPlaybackWithVolumeRamp(videoRef.current);
                      }
                    }
                  }}
                  onLoadedData={() => {
                    if (videoRef.current && effectiveFormat === 'video') {
                      if (pendingOrientationResumeRef.current) {
                        return;
                      }
                      if ((shouldAutoPlayRef.current || isDirectVideoRequested.current) && !shareTapGateActiveRef.current && shareTapGateTrackIdx === null) {
                        shouldAutoPlayRef.current = false;
                        isDirectVideoRequested.current = false;
                        startPlaybackWithVolumeRamp(videoRef.current);
                      }
                    }
                  }}
                  onLoadedMetadata={() => {
                    if (videoRef.current && effectiveFormat === 'video') {
                      if (pendingOrientationResumeRef.current) {
                        try {
                          videoRef.current.currentTime = pendingOrientationResumeRef.current.time;
                        } catch {
                          // ignore
                        }
                        return;
                      }
                      if (savedTimeRef.current > 0) {
                        videoRef.current.currentTime = savedTimeRef.current;
                        savedTimeRef.current = 0;
                      }
                      if ((shouldAutoPlayRef.current || isDirectVideoRequested.current) && !shareTapGateActiveRef.current && shareTapGateTrackIdx === null) {
                        shouldAutoPlayRef.current = false;
                        isDirectVideoRequested.current = false;
                        startPlaybackWithVolumeRamp(videoRef.current);
                      }
                    }
                  }}
                  onEnded={() => {
                    if (effectiveFormat === 'video') handleTrackEnded();
                  }}
                  onPlay={() => {
                    if (effectiveFormat === 'video') setIsPlaying(true);
                  }}
                  onPause={() => {
                    if (effectiveFormat === 'video') setIsPlaying(false);
                  }}
                />
              </div>

              {/* Fallback gradient for contrast when UI is visible; hidden during swipe so ONLY cover images show */}
              <div className={`absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/60 z-[1] transition-opacity duration-300 ${(isSwiping || !showNavBar) ? 'opacity-0' : 'opacity-100'}`} />
            </div>

            {/* Kobo-style Left Vertical Volume Toast Indicator */}
            <AnimatePresence>
              {showVolumeToast && (
                <motion.div
                  initial={{ opacity: 0, x: -20, scale: 0.9 }}
                  animate={{ opacity: 1, x: 0, scale: 1 }}
                  exit={{ opacity: 0, x: -20, scale: 0.9 }}
                  transition={{ duration: 0.35, ease: "easeInOut" }}
                  className="absolute top-1/2 left-3 sm:left-5 -translate-y-1/2 h-[80%] z-50 bg-black/85 border border-earth-gold/50 backdrop-blur-md px-3 py-4 rounded-2xl shadow-[0_0_30px_rgba(0,0,0,0.85)] flex flex-col items-center justify-between text-white pointer-events-none select-none"
                >
                  {/* Top Volume Icon */}
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-5 h-5 text-red-400 shrink-0" />
                  ) : volume < 0.5 ? (
                    <Volume1 className="w-5 h-5 text-amber-300 shrink-0" />
                  ) : (
                    <Volume2 className="w-5 h-5 text-earth-gold shrink-0" />
                  )}

                  {/* Vertical Volume Bar Fill (Takes 80% screen height proportion) */}
                  <div className="w-3 flex-1 my-2 bg-white/20 rounded-full overflow-hidden relative flex flex-col justify-end p-0.5 border border-white/10">
                    <div 
                      className="w-full bg-gradient-to-t from-earth-gold via-amber-300 to-yellow-100 rounded-full transition-all duration-75 shadow-[0_0_10px_rgba(212,170,63,0.8)]"
                      style={{ height: `${isMuted ? 0 : Math.round(volume * 100)}%` }}
                    />
                  </div>

                  {/* Percentage Label */}
                  <span className="text-[10px] sm:text-[11px] font-mono font-bold text-earth-gold shrink-0">
                    {isMuted ? '0%' : `${Math.round(volume * 100)}%`}
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Loop Toast Notification Overlay */}
            <AnimatePresence>
              {loopToast && (
                <motion.div
                  initial={{ opacity: 0, y: -15, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -15, scale: 0.9 }}
                  transition={{ duration: 0.25 }}
                  className="absolute top-16 left-1/2 -translate-x-1/2 z-40 bg-black/85 border border-earth-gold/40 text-earth-gold backdrop-blur-md px-4 py-2 rounded-full text-xs font-medium shadow-2xl flex items-center gap-2 pointer-events-none"
                >
                  {loopMode === 'one' ? <Repeat1 className="w-4 h-4 text-amber-300" /> : <Repeat className="w-4 h-4 text-earth-gold" />}
                  <span>{loopToast}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Share Toast Notification Overlay */}
            <AnimatePresence>
              {shareToast && (
                <motion.div
                  initial={{ opacity: 0, y: -15, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -15, scale: 0.9 }}
                  transition={{ duration: 0.25 }}
                  className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-black/90 border border-earth-gold/60 text-earth-gold backdrop-blur-md px-4 py-2 rounded-full text-xs font-semibold shadow-2xl flex items-center gap-2 pointer-events-none"
                >
                  <Share2 className="w-4 h-4 text-earth-gold" />
                  <span>{shareToast}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Thumbs Up & Thumbs Down rating buttons overlay vertically centered along the right edge of the screen */}
            <AnimatePresence>
              {showRatingButtons && !isSwiping && !isCarMode && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.85 }}
                  transition={{ duration: 0.35, ease: "easeInOut" }}
                  className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-50 flex flex-col items-center gap-2.5 bg-black/60 backdrop-blur-md p-1.5 sm:p-2 rounded-full border border-white/20 shadow-2xl"
                  onClick={(e) => { e.stopPropagation(); resetRatingButtonsTimer(); }}
                  onTouchStart={(e) => { e.stopPropagation(); resetRatingButtonsTimer(); }}
                  onTouchMove={(e) => { e.stopPropagation(); }}
                  onTouchEnd={(e) => { e.stopPropagation(); }}
                  onMouseDown={(e) => { e.stopPropagation(); }}
                  onMouseMove={(e) => { e.stopPropagation(); }}
                  onMouseUp={(e) => { e.stopPropagation(); }}
                  onPointerDown={(e) => { e.stopPropagation(); }}
                  onPointerUp={(e) => { e.stopPropagation(); }}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetRatingButtonsTimer();
                      handleRating('up');
                    }}
                    onTouchStart={(e) => { e.stopPropagation(); resetRatingButtonsTimer(); }}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      resetRatingButtonsTimer();
                      handleRating('up');
                    }}
                    onMouseDown={(e) => { e.stopPropagation(); }}
                    onMouseUp={(e) => { e.stopPropagation(); }}
                    onPointerDown={(e) => { e.stopPropagation(); }}
                    className={`p-2.5 sm:p-3 rounded-full transition-all cursor-pointer border active:scale-90 flex items-center justify-center ${
                      userRating === 'up'
                        ? 'bg-emerald-500/30 border-emerald-400 text-emerald-300 shadow-lg shadow-emerald-900/50'
                        : 'bg-white/10 border-white/20 text-white/70 hover:text-white hover:bg-white/20'
                    }`}
                    title="Vind ik leuk (Duimpje omhoog)"
                  >
                    <ThumbsUp className={`w-5 h-5 sm:w-6 sm:h-6 pointer-events-none ${userRating === 'up' ? 'fill-current text-emerald-300' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetRatingButtonsTimer();
                      handleRating('down');
                    }}
                    onTouchStart={(e) => { e.stopPropagation(); resetRatingButtonsTimer(); }}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      resetRatingButtonsTimer();
                      handleRating('down');
                    }}
                    onMouseDown={(e) => { e.stopPropagation(); }}
                    onMouseUp={(e) => { e.stopPropagation(); }}
                    onPointerDown={(e) => { e.stopPropagation(); }}
                    className={`p-2.5 sm:p-3 rounded-full transition-all cursor-pointer border active:scale-90 flex items-center justify-center ${
                      userRating === 'down'
                        ? 'bg-rose-500/30 border-rose-400 text-rose-300 shadow-lg shadow-rose-900/50'
                        : 'bg-white/10 border-white/20 text-white/70 hover:text-white hover:bg-white/20'
                    }`}
                    title="Vind ik niet leuk (Duimpje omlaag)"
                  >
                    <ThumbsDown className={`w-5 h-5 sm:w-6 sm:h-6 pointer-events-none ${userRating === 'down' ? 'fill-current text-rose-300' : ''}`} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Top Bar overlay (fades in/out on tap, strictly hidden when swiping) */}
            <AnimatePresence>
              {showNavBar && !isSwiping && !isSwipingRelease && (
                isCarMode ? (
                  <motion.div
                    key="car-top-bar"
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.25 }}
                    className="relative z-30 flex items-center justify-between p-3 sm:p-5 bg-gradient-to-b from-black/90 via-black/60 to-transparent"
                    onClick={(e) => { e.stopPropagation(); resetNavBarTimer(); }}
                  >
                    {/* Left: SoundTrack Title (Leading) + Book Title underneath (No artist name) */}
                    <div className="flex-1 min-w-0 pr-2">
                      <h2 className="text-lg sm:text-2xl md:text-3xl font-serif font-black text-white truncate drop-shadow-md">
                        {currentTrack?.title || 'SoundTrack'}
                      </h2>
                      <p className="text-xs sm:text-sm md:text-base font-bold text-earth-gold tracking-wide truncate mt-0.5 drop-shadow">
                        {currentTrack?.album || 'SoundTrack'}
                      </p>
                    </div>

                    {/* Right: Loop button (Lijst / 1x / Uit) & Mode toggle (Normaal) */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <button
                        type="button"
                        data-car-non-swipeable="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          cycleLoopMode();
                          resetNavBarTimer();
                        }}
                        className={`h-10 sm:h-12 px-3 sm:px-4 rounded-2xl transition-all cursor-pointer text-xs sm:text-sm font-bold border flex items-center gap-1.5 sm:gap-2 shadow-lg active:scale-95 ${
                          loopMode === 'all'
                            ? 'bg-earth-gold/30 border-earth-gold text-earth-gold'
                            : loopMode === 'one'
                            ? 'bg-amber-400/30 border-amber-400 text-amber-300'
                            : 'bg-white/10 hover:bg-white/20 border-white/20 text-white/80'
                        }`}
                        title={loopMode === 'all' ? t.player.loopListTitle : loopMode === 'one' ? t.player.loopOneTitle : t.player.loopOffTitle}
                      >
                        {loopMode === 'one' ? (
                          <Repeat1 className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300 pointer-events-none" />
                        ) : (
                          <Repeat className="w-4 h-4 sm:w-5 sm:h-5 text-earth-gold pointer-events-none" />
                        )}
                        <span className="font-mono tracking-wider uppercase text-[11px] sm:text-xs pointer-events-none">
                          {loopMode === 'all' && (t.player.loopList || 'Lijst')}
                          {loopMode === 'one' && (t.player.loopOne || '1x')}
                          {loopMode === 'off' && (t.player.loopOff || 'Uit')}
                        </span>
                      </button>

                      <button
                        type="button"
                        data-car-non-swipeable="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCarMode();
                        }}
                        className="h-10 sm:h-12 px-3 sm:px-4 rounded-2xl bg-white/15 hover:bg-white/25 active:bg-white/30 border border-white/25 text-white flex items-center gap-2 cursor-pointer transition-all active:scale-95 shadow-lg"
                        title={t.player.carModeNormalTitle}
                      >
                        <img
                          src="/images/car-mode-icon.png"
                          alt={t.player.carModeNormal}
                          className="w-5 h-3.5 sm:w-7 sm:h-5 object-contain pointer-events-none"
                        />
                        <span className="text-xs sm:text-sm font-bold tracking-wider uppercase pointer-events-none">
                          {t.player.carModeNormal}
                        </span>
                      </button>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="normal-top-bar"
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.25 }}
                    className="relative z-30 flex items-center justify-between p-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent"
                    onClick={(e) => { e.stopPropagation(); resetNavBarTimer(); }}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPhase('albums')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md text-xs transition-all cursor-pointer active:scale-95 ${
                          showEndedSoundtrackCover && !isPlaying
                            ? 'bg-earth-gold hover:bg-amber-400 text-black font-bold border border-amber-200 shadow-[0_0_22px_rgba(217,160,54,0.6)] ring-2 ring-earth-gold/45 animate-pulse'
                            : 'bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/20 font-semibold shadow-sm'
                        }`}
                        title={t.topNav.albumsTitle}
                      >
                        <Disc3 className={`w-3.5 h-3.5 ${showEndedSoundtrackCover && !isPlaying ? 'text-black' : 'text-earth-gold'}`} />
                        <span>{t.topNav.toAlbums}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhase('list')}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full backdrop-blur-md text-xs font-bold transition-all cursor-pointer active:scale-95 ${
                          showEndedSoundtrackCover && !isPlaying
                            ? 'bg-earth-gold/30 hover:bg-earth-gold/45 text-amber-200 border border-earth-gold shadow-[0_0_20px_rgba(217,160,54,0.5)] ring-2 ring-earth-gold/40 animate-pulse'
                            : 'bg-earth-gold/20 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 shadow-sm'
                        }`}
                        title={t.topNav.tracksTitle}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{t.topNav.toTracks}</span>
                      </button>
                    </div>

                    {effectiveOrientation !== 'portrait' ? (
                      <div className="text-center min-w-0 px-2 flex-1">
                        <p className="text-[10px] uppercase tracking-widest text-earth-gold font-bold truncate">
                          {currentTrack?.album || 'Muzikale Krabbels'}
                        </p>
                        <h3 className="text-sm font-serif text-white truncate">{currentTrack?.title}</h3>
                      </div>
                    ) : (
                      <div className="flex-1 min-w-0" />
                    )}

                    <div className="flex items-center gap-2">
                      {/* Subtitles CC Button in Top Bar (Always available when track has subtitles or multilingual spoken content) */}
                      {canSelectSubtitles && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            resetNavBarTimer();
                            setShowSubtitleMenu(prev => !prev);
                          }}
                          className={`p-2 rounded-full border backdrop-blur-md transition-all cursor-pointer shadow-sm flex items-center justify-center ${
                            subtitlesEnabled
                              ? 'bg-earth-gold/20 border-earth-gold/60 text-earth-gold shadow-earth-gold/10'
                              : 'bg-white/10 hover:bg-white/20 border-white/10 text-white/50 hover:text-white'
                          }`}
                          title={t.player.subtitlesTitle(subtitlesEnabled, activeSubtitleLang)}
                        >
                          <Subtitles className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleShareTrack();
                        }}
                        className="p-2 rounded-full bg-earth-gold/20 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 backdrop-blur-md transition-all cursor-pointer shadow-md"
                        title={t.topNav.shareTrack}
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      {/* Equalizer / Klank Instellingen Knop */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowEqualizerModal(true);
                        }}
                        className={`p-2 rounded-full backdrop-blur-md transition-all cursor-pointer border ${
                          equalizerPrefs.enabled && equalizerPrefs.presetId !== 'flat'
                            ? 'bg-earth-gold/25 border-earth-gold/60 text-earth-gold shadow-md'
                            : 'bg-white/10 hover:bg-white/20 border-white/15 text-white/80 hover:text-white'
                        }`}
                        title={t.player.eqTitle(equalizerPrefs.enabled, equalizerPrefs.presetId)}
                      >
                        <SlidersHorizontal className="w-4 h-4 text-earth-gold" />
                      </button>
                      <button
                        type="button"
                        onClick={toggleBrowserFullscreen}
                        className="p-2 rounded-full backdrop-blur-md transition-all bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                        title={isBrowserFullscreen ? t.topNav.fullscreenExit : t.topNav.fullscreenEnter}
                      >
                        {isBrowserFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                      </button>
                      {!isMobileDevice && desktopViewMode === 'fullscreen' && (
                        <button
                          type="button"
                          onClick={() => {
                            setDesktopViewMode('iphone');
                            if (isBrowserFullscreen) toggleBrowserFullscreen();
                          }}
                          className="p-2 rounded-full backdrop-blur-md transition-all bg-white/10 hover:bg-white/20 border border-white/15 text-white cursor-pointer shadow-sm"
                          title={t.desktop.backToSimulator}
                        >
                          <Minimize2 className="w-4 h-4 text-earth-gold" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={toggleOrientation}
                        className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition-all cursor-pointer"
                        title={t.topNav.rotateScreen}
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>
                      {SHOW_TEST_BUTTON && (
                        <button
                          type="button"
                          onClick={() => setShowTestModal(true)}
                          className="px-2.5 py-1.5 rounded-full bg-earth-gold/20 hover:bg-earth-gold/30 text-earth-gold border border-earth-gold/40 backdrop-blur-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shadow"
                          title="Test knoppen zichtbaarheid"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          <span>Test</span>
                        </button>
                      )}
                    </div>
                  </motion.div>
                )
              )}
            </AnimatePresence>

            {/* Car Mode Center Screen-Spanning Buttons (Vorige, Play/Pauze, Volgende) */}
            <AnimatePresence>
              {isCarMode && showNavBar && !isSwiping && !isSwipingRelease && (
                <motion.div
                  key="car-center-controls"
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  transition={{ duration: 0.2 }}
                  className="relative z-30 flex-1 flex items-center justify-center px-3 sm:px-8 py-2 w-full gap-3 sm:gap-6 my-auto select-none pointer-events-auto"
                  onClick={(e) => { e.stopPropagation(); resetNavBarTimer(); }}
                >
                  {/* Left: Previous Track */}
                  <button
                    type="button"
                    data-car-button="prev"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetNavBarTimer();
                      handlePrev();
                    }}
                    className="flex-1 h-32 sm:h-44 md:h-56 max-h-[60vh] rounded-3xl bg-white/10 hover:bg-white/15 active:bg-white/25 border-2 border-white/15 flex flex-col items-center justify-center cursor-pointer transition-all active:scale-[0.98] select-none shadow-2xl group"
                    title={t.player.prevTrack}
                  >
                    <SkipBack className="w-12 h-12 sm:w-18 sm:h-18 md:w-24 md:h-24 text-white fill-current drop-shadow-lg group-hover:scale-110 transition-transform pointer-events-none" />
                    <span className="text-xs sm:text-sm md:text-base font-bold text-white/70 tracking-widest uppercase mt-2 pointer-events-none">
                      {t.player.carModePrev}
                    </span>
                  </button>

                  {/* Center: Play / Pause (Earth Gold) */}
                  <button
                    type="button"
                    data-car-button="play"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetNavBarTimer();
                      togglePlayPause();
                    }}
                    className="flex-[1.25] sm:flex-[1.35] h-36 sm:h-48 md:h-64 max-h-[65vh] rounded-3xl bg-earth-gold hover:bg-earth-gold/90 active:bg-earth-gold/80 text-black flex flex-col items-center justify-center cursor-pointer transition-all active:scale-[0.97] select-none shadow-[0_0_50px_rgba(217,160,54,0.4)] border-2 border-amber-300/40 group"
                    title={isPlaying ? t.player.carModePause : t.player.carModePlay}
                  >
                    {isPlaying ? (
                      <Pause className="w-16 h-16 sm:w-24 sm:h-24 md:w-32 md:h-32 fill-black drop-shadow group-hover:scale-110 transition-transform pointer-events-none" />
                    ) : (
                      <Play className="w-16 h-16 sm:w-24 sm:h-24 md:w-32 md:h-32 fill-black ml-2 drop-shadow group-hover:scale-110 transition-transform pointer-events-none" />
                    )}
                    <span className="text-xs sm:text-sm md:text-base font-black text-black tracking-widest uppercase mt-2 pointer-events-none">
                      {isPlaying ? t.player.carModePause : t.player.carModePlay}
                    </span>
                  </button>

                  {/* Right: Next Track */}
                  <button
                    type="button"
                    data-car-button="next"
                    onClick={(e) => {
                      e.stopPropagation();
                      resetNavBarTimer();
                      handleNext();
                    }}
                    className="flex-1 h-32 sm:h-44 md:h-56 max-h-[60vh] rounded-3xl bg-white/10 hover:bg-white/15 active:bg-white/25 border-2 border-white/15 flex flex-col items-center justify-center cursor-pointer transition-all active:scale-[0.98] select-none shadow-2xl group"
                    title={t.player.nextTrack}
                  >
                    <SkipForward className="w-12 h-12 sm:w-18 sm:h-18 md:w-24 md:h-24 text-white fill-current drop-shadow-lg group-hover:scale-110 transition-transform pointer-events-none" />
                    <span className="text-xs sm:text-sm md:text-base font-bold text-white/70 tracking-widest uppercase mt-2 pointer-events-none">
                      {t.player.carModeNext}
                    </span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Live Synchronized Subtitle / Lyrics Overlay (Supported in both Portrait & Landscape) */}
            {subtitlesEnabled && areSubtitlesAvailableInCurrentView && !isSwiping && !isSwipingRelease && (
              <div
                className={`absolute left-1/2 -translate-x-1/2 z-30 pointer-events-none text-center px-3 sm:px-4 md:px-6 w-[96vw] max-w-[94vw] flex items-end justify-center transition-[bottom] duration-300 ease-out ${
                  effectiveOrientation === 'portrait'
                    ? (showNavBar ? 'bottom-32 sm:bottom-36' : 'bottom-16 sm:bottom-20')
                    : (showNavBar
                        ? 'bottom-20 sm:bottom-24'
                        : (desktopViewMode === 'fullscreen' || isBrowserFullscreen
                            ? 'bottom-6 sm:bottom-8 md:bottom-10 lg:bottom-12'
                            : 'bottom-3 sm:bottom-5'))
                }`}
              >
                <div
                  className="inline-block text-center select-none w-full max-w-full transition-opacity duration-150 ease-out"
                  style={{ opacity: currentCue?.text ? 1 : 0 }}
                >
                  <div
                    className="text-white font-sans font-bold tracking-normal leading-[1.35] text-center w-full select-none"
                    style={{
                      fontSize: (() => {
                        const isFs = desktopViewMode === 'fullscreen' || isBrowserFullscreen;
                        if (effectiveOrientation === 'portrait') {
                          if (subtitleSize === 'sm') return 'clamp(0.85rem, 3.4vw, 1.05rem)';
                          if (subtitleSize === 'lg') return 'clamp(1.2rem, 4.6vw, 1.45rem)';
                          if (subtitleSize === 'xl') return 'clamp(1.4rem, 5.4vw, 1.75rem)';
                          return 'clamp(1rem, 4vw, 1.25rem)';
                        }
                        if (subtitleSize === 'sm') {
                          return isFs ? 'clamp(0.85rem, 1.25vw, 1.25rem)' : 'clamp(0.7rem, 1.1vw, 0.95rem)';
                        }
                        if (subtitleSize === 'lg') {
                          return isFs ? 'clamp(1.3rem, 2.05vw, 2.05rem)' : 'clamp(1.05rem, 1.75vw, 1.55rem)';
                        }
                        if (subtitleSize === 'xl') {
                          return isFs ? 'clamp(1.6rem, 2.55vw, 2.65rem)' : 'clamp(1.3rem, 2.2vw, 1.95rem)';
                        }
                        // Default 'md'
                        return isFs ? 'clamp(1.05rem, 1.6vw, 1.6rem)' : 'clamp(0.85rem, 1.4vw, 1.2rem)';
                      })(),
                      textShadow: `
                        -2px -2px 0 #000,
                         0   -2px 0 #000,
                         2px -2px 0 #000,
                         2px  0   0 #000,
                         2px  2px 0 #000,
                         0    2px 0 #000,
                        -2px  2px 0 #000,
                        -2px  0   0 #000,
                        -1px -1px 0 #000,
                         1px -1px 0 #000,
                        -1px  1px 0 #000,
                         1px  1px 0 #000,
                         0 2px 8px rgba(0, 0, 0, 0.95),
                         0 4px 16px rgba(0, 0, 0, 0.9)
                      `.replace(/\s+/g, ' ').trim()
                    }}
                  >
                    {(currentCue?.text || '').split('\n').map((line, idx) => (
                      <span key={idx} className="block whitespace-normal sm:whitespace-pre-wrap">
                        {line.trim()}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Song & Album Title Overlay (Shows in both portrait & landscape on track start or rotation) */}
            <AnimatePresence>
              {Boolean(
                phase === 'player' &&
                !isCarMode &&
                !isPlayingWav &&
                currentTrack &&
                !isSwiping &&
                !isSwipingRelease &&
                (songCreditVisible || (currentTime >= 1.5 && currentTime <= 9.0))
              ) && (() => {
                const matchingAlbumObj = albums.find(a => a.id === selectedAlbum || a.title === currentTrack?.album);
                const effectiveSongTitle =
                  qrSongTitleOverride && qrSongTitleOverride.trackId === currentTrack.id
                    ? qrSongTitleOverride.title
                    : currentTrack.title;
                const songTitle = effectiveSongTitle ? `"${effectiveSongTitle}"` : '';
                const rawAlbum = currentTrack.album || matchingAlbumObj?.title || 'De Echo';
                const albumDisplay = rawAlbum === 'De Echo' ? 'De Echo Soundtrack' : rawAlbum;

                return (
                  <motion.div
                    key={`song-credit-${currentTrack.id}`}
                    initial={{ opacity: 0, y: 10, filter: 'blur(4px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    exit={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                    transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                    className={`absolute left-3 sm:left-4 md:left-6 z-40 pointer-events-none select-none max-w-[78%] sm:max-w-[300px] md:max-w-[340px] transition-all duration-300 ${
                      effectiveOrientation === 'portrait'
                        ? (showNavBar ? 'bottom-32 sm:bottom-36' : 'bottom-10 sm:bottom-12')
                        : (showNavBar
                            ? 'bottom-20 sm:bottom-24'
                            : (desktopViewMode === 'fullscreen' || isBrowserFullscreen
                                ? 'bottom-5 sm:bottom-7 md:bottom-8'
                                : 'bottom-4 sm:bottom-6 pb-[env(safe-area-inset-bottom,0px)]'))
                    }`}
                  >
                    <div className="flex items-center gap-2.5 sm:gap-3 bg-black/85 backdrop-blur-xl px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-lg sm:rounded-xl border border-earth-gold/35 shadow-[0_8px_24px_rgba(0,0,0,0.85)] ring-1 ring-black/50">
                      {/* Dangling Ivory Heart */}
                      <div className="shrink-0 -my-0.5">
                        <div className="animate-pendant-dangle w-5 h-6 sm:w-6 sm:h-7 md:w-7 md:h-8 flex items-center justify-center drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
                          <IvoryHeartPendant size="sm" className="w-5 h-5 sm:w-6 sm:h-6" />
                        </div>
                      </div>

                      {/* Title & Album Text (Compact, Crisp, Balanced Typography) */}
                      <div className="min-w-0 flex-1">
                        {/* Song Title in Quotes */}
                        <p
                          className="text-earth-gold font-sans font-bold tracking-tight text-xs sm:text-sm md:text-base leading-snug truncate"
                          style={{
                            textShadow: '0 1px 3px #000, 0 0 8px rgba(0,0,0,0.9), 1px 1px 1px #000'
                          }}
                        >
                          {songTitle}
                        </p>

                        {/* Artist & Album Name */}
                        <p
                          className="text-white font-sans font-medium tracking-normal text-[10px] sm:text-xs md:text-xs leading-snug truncate mt-0.5 opacity-90"
                          style={{
                            textShadow: '0 1px 3px #000, 0 0 6px rgba(0,0,0,0.9), 1px 1px 1px #000'
                          }}
                        >
                          ROAR • Album: {albumDisplay}
                        </p>
                      </div>
                    </div>
                  </motion.div>
                );
              })()}
            </AnimatePresence>

            {/* Autoplay Muted / Blocked Floating Unmute & Start Prompt */}
            <AnimatePresence>
              {isAutoplayMuted && (
                <motion.div
                  initial={{ opacity: 0, y: 15, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 15, scale: 0.95 }}
                  transition={{ duration: 0.25 }}
                  className="absolute bottom-24 left-1/2 -translate-x-1/2 z-50 pointer-events-auto"
                >
                  <button
                    type="button"
                    data-player-control="start-autoplay"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (autoplayGestureCleanupRef.current) {
                        autoplayGestureCleanupRef.current();
                        autoplayGestureCleanupRef.current = null;
                      }
                      const activeEl = effectiveFormat === 'video' ? videoRef.current : getActiveAudioEl();
                      if (activeEl) {
                        if (!isIOS && !isMobileDevice) {
                          try {
                            equalizerEngine.resume();
                          } catch (err) {}
                        }
                        const activeFmt = getEffectiveFormat(currentTrack, selectedFormat);
                        const needsInitialLoad = !activeEl.src || Boolean(activeEl.error);
                        const initialMedia = currentTrack ? getInitialPlaybackMedia(currentTrack, activeFmt) : { url: undefined, stage: 'mp3' as TrackAudioStage };
                        const targetMediaUrl = needsInitialLoad
                          ? initialMedia.url
                          : (currentTrack ? getCurrentStageMediaUrl(currentTrack, activeFmt) : undefined);
                        if (needsInitialLoad && targetMediaUrl) {
                          trackAudioStageRef.current = initialMedia.stage;
                          setTrackAudioStage(initialMedia.stage);
                        }
                        if (targetMediaUrl && (needsInitialLoad || !doesMediaElementMatchUrl(activeEl, targetMediaUrl))) {
                          activeEl.src = targetMediaUrl;
                          try {
                            activeEl.load();
                          } catch (err) {}
                        }
                        activeEl.muted = isMuted;
                        setIsAutoplayMuted(false);
                        shouldAutoPlayRef.current = false;
                        startPlaybackWithVolumeRamp(activeEl, 400);
                        enterBrowserFullscreenSafely(true);
                      }
                    }}
                    className="flex items-center gap-2.5 px-5 py-3 rounded-full bg-earth-gold hover:bg-amber-400 text-black text-xs sm:text-sm font-bold border border-white/30 shadow-[0_10px_40px_rgba(212,175,55,0.6)] cursor-pointer transition-all hover:scale-105 active:scale-95 animate-bounce"
                  >
                    <Volume2 className="w-4 h-4 text-black" />
                    <span>{t.tapGate.startSoundtrack}</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* 'Tik om te luisteren'-scherm voor gedeelde links (garandeert geluid op iPhone/iPad) */}
            <AnimatePresence>
              {shareTapGateTrackIdx !== null && tracks[shareTapGateTrackIdx] && (() => {
                const gateTrack = tracks[shareTapGateTrackIdx];
                const isXmasGate = isChristmasAlbumTrack(gateTrack);
                const gateNl = (isXmasGate ? christmasGeoLang : musicLang) === 'nl';
                const gateAlbumObj = isAlbumTapGate
                  ? albums.find(a => a.title.toLowerCase() === (gateTrack.album || '').toLowerCase() || String(a.id) === String(gateTrack.albumId))
                  : null;
                const gateAlbumCover = gateAlbumObj?.cover ? sanitizeCoverImageUrl(gateAlbumObj.cover) : undefined;
                const rawGateCovers = getTrackCoverCandidates(gateTrack, 'portrait');
                const rawGateLandscapeCovers = getTrackCoverCandidates(gateTrack, 'landscape');
                const gateCovers = gateAlbumCover
                  ? Array.from(new Set([gateAlbumCover, ...rawGateCovers]))
                  : rawGateCovers;
                const handleGateTap = (e: React.MouseEvent | React.TouchEvent) => {
                  e.stopPropagation();
                  const action = shareTapGateActionRef.current;
                  shareTapGateActionRef.current = null;
                  shareTapGateActiveRef.current = false;
                  // Synchroon binnen het tik-gebaar starten zodat Safari het geluid toestaat
                  if (action) action();
                  setShareTapGateTrackIdx(null);
                  setIsAlbumTapGate(false);
                  enterBrowserFullscreenSafely(true);
                };
                return (
                  <motion.div
                    key="share-tap-gate"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, transition: { duration: 1.15, ease: 'easeInOut' } }}
                    onClick={handleGateTap}
                    className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#100e0c] cursor-pointer select-none overflow-hidden px-6"
                  >
                    {/* Preload de exacte achtergrond van het volgende scherm zodat er geen zwart beeld ontstaat tijdens het overvloeien */}
                    {rawGateLandscapeCovers[0] && (
                      <img src={rawGateLandscapeCovers[0]} alt="" aria-hidden="true" className="hidden" referrerPolicy="no-referrer" />
                    )}
                    {rawGateCovers[0] && (
                      <img src={rawGateCovers[0]} alt="" aria-hidden="true" className="hidden" referrerPolicy="no-referrer" />
                    )}
                    {gateCovers[0] && (
                      <img
                        src={gateCovers[0]}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-40 brightness-75 pointer-events-none"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="relative z-10 flex flex-col items-center text-center gap-3 sm:gap-5 w-full max-w-3xl py-4">
                      {gateCovers[0] && (
                        <img
                          src={gateCovers[0]}
                          alt={isAlbumTapGate ? (gateAlbumObj?.title || gateTrack.album || gateTrack.title) : gateTrack.title}
                          className={`${
                            isAlbumTapGate
                              ? 'w-[min(86vw,62vh)] h-[min(86vw,62vh)] sm:w-[min(76vw,66vh)] sm:h-[min(76vw,66vh)] md:w-[min(64vw,70vh)] md:h-[min(64vw,70vh)] lg:w-[min(56vw,72vh)] lg:h-[min(56vw,72vh)] max-w-[680px] max-h-[680px]'
                              : 'w-[min(78vw,46vh)] h-[min(78vw,46vh)] sm:w-[min(68vw,52vh)] sm:h-[min(68vw,52vh)] md:w-[min(56vw,56vh)] md:h-[min(56vw,56vh)] lg:w-[min(48vw,60vh)] lg:h-[min(48vw,60vh)] max-w-[540px] max-h-[540px]'
                          } aspect-square object-cover rounded-2xl border border-amber-300/40 shadow-[0_20px_60px_rgba(0,0,0,0.8),0_0_40px_rgba(212,175,55,0.35)]`}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const img = e.currentTarget;
                            const idx = Number(img.dataset.fallbackIdx || '0') + 1;
                            if (idx < gateCovers.length) {
                              img.dataset.fallbackIdx = String(idx);
                              img.src = gateCovers[idx];
                            }
                          }}
                        />
                      )}
                      {!isAlbumTapGate && (
                        <div>
                          <div className="text-lg sm:text-xl font-serif font-bold text-white drop-shadow">{gateTrack.title}</div>
                          {gateTrack.album && (
                            <div className="text-xs sm:text-sm text-amber-200/80 mt-1">{gateTrack.album}</div>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-earth-gold text-black text-sm sm:text-base font-bold border border-white/30 shadow-[0_10px_40px_rgba(212,175,55,0.6)] animate-pulse">
                        <Play className="w-5 h-5 fill-current" />
                        <span>
                          {isXmasGate
                            ? (gateNl ? 'Tik om je kerstwens te openen' : 'Tap to open your Christmas greeting')
                            : isAlbumTapGate
                              ? t.tapGate.playAlbum
                              : t.tapGate.tapToListen}
                        </span>
                      </div>
                    </div>
                  </motion.div>
                );
              })()}
            </AnimatePresence>

            {/* Follow-up Action Button after fade-out (e.g. "Klik hier voor het inkijkexemplaar" configured on QR code) */}
            <AnimatePresence>
              {showEndedSoundtrackCover && (() => {
                const urlParams = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
                const nextUrl = (urlParams.get('nextUrl') || '').trim();

                if (!nextUrl && isChristmasAlbumTrack(currentTrack)) {
                  // Volgende nummer binnen HETZELFDE album als het huidige nummer; na het laatste terug naar het eerste.
                  const curAlbumKey = (currentTrack?.album || '').toLowerCase().trim();
                  const curAlbumId = currentTrack?.albumId !== undefined ? String(currentTrack.albumId) : '';
                  const christmasTracks = tracks
                    .filter(tr => {
                      if (tr.id === currentTrack?.id) return true;
                      if ((tr as any).isHidden === true || (tr as any).is_hidden === 1) return false;
                      if (curAlbumId && tr.albumId !== undefined) return String(tr.albumId) === curAlbumId;
                      return (tr.album || '').toLowerCase().trim() === curAlbumKey;
                    })
                    .sort((a, b) => {
                      const orderA = parseInt(String(a.albumOrder ?? a.order ?? '999'), 10);
                      const orderB = parseInt(String(b.albumOrder ?? b.order ?? '999'), 10);
                      if (!isNaN(orderA) && !isNaN(orderB) && orderA !== orderB) return orderA - orderB;
                      return 0;
                    });
                  const currentXmasIdx = christmasTracks.findIndex(tr => tr.id === currentTrack?.id);
                  const nextXmasTrack = christmasTracks.length > 0
                    ? christmasTracks[currentXmasIdx !== -1 ? (currentXmasIdx + 1) % christmasTracks.length : 0]
                    : null;
                  const nextXmasGlobalIdx = nextXmasTrack
                    ? tracks.findIndex(tr => tr.id === nextXmasTrack.id)
                    : -1;
                  const nextCoverCandidates = nextXmasTrack
                    ? getTrackCoverCandidates(nextXmasTrack, 'portrait')
                    : [];
                  const nextCover =
                    nextCoverCandidates[0] ||
                    nextXmasTrack?.coverJpg ||
                    nextXmasTrack?.portraitJpg ||
                    nextXmasTrack?.thumbnailJpg ||
                    nextXmasTrack?.landscapeJpg ||
                    '';
                  const isNl = christmasGeoLang === 'nl';

                  const handlePlayChristmasTrack = (targetTr: Track, e: React.MouseEvent) => {
                    e.stopPropagation();
                    const globalIdx = tracks.findIndex(tr => tr.id === targetTr.id);
                    if (globalIdx < 0) return;
                    unlockTrack(targetTr);
                    setShowEndedSoundtrackCover(false);
                    const targetFormat = getEffectiveFormat(targetTr, 'video');
                    startDeckPlayback(targetTr, targetFormat);
                    finalizeTrackSwitch(globalIdx, targetFormat);
                  };

                  // Heeft het volgende nummer een videoclip? Dan prikkelen we de nieuwsgierigheid extra.
                  const nextIsVideo = Boolean(nextXmasTrack) && getEffectiveFormat(nextXmasTrack!, 'video') === 'video';
                  const xmasAlbumObj =
                    albums.find(
                      a =>
                        (curAlbumId && String(a.id) === curAlbumId) ||
                        a.title.toLowerCase().includes('echoes of christmas')
                    ) || null;
                  const xmasAlbumIcon = xmasAlbumObj
                    ? getAlbumCover(xmasAlbumObj, christmasTracks)
                    : '/images/Echos%20of%20Christmas.jpg';

                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 20, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 16, scale: 0.96 }}
                      transition={{ duration: 0.4 }}
                      className="fixed inset-x-0 bottom-3 sm:bottom-8 z-50 flex flex-col items-center gap-3 px-3 sm:px-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="w-full max-w-md rounded-2xl bg-black/88 backdrop-blur-xl border border-amber-400/40 p-3.5 sm:p-5 shadow-[0_20px_60px_rgba(0,0,0,0.9)] flex flex-col gap-3 max-h-[84vh] overflow-y-auto">
                        {/* Album Header met Echoes of Christmas icoon (hover/tik voor groot albumcover) */}
                        <div className="flex items-center gap-3 pb-2 border-b border-white/10">
                          <div
                            className="relative shrink-0 cursor-zoom-in"
                            onMouseEnter={() => setShowXmasAlbumZoom(true)}
                            onMouseLeave={() => setShowXmasAlbumZoom(false)}
                            onClick={(e) => {
                              e.stopPropagation();
                              setShowXmasAlbumZoom((v) => !v);
                            }}
                          >
                            <img
                              src={xmasAlbumIcon}
                              alt="Echoes of Christmas"
                              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl object-cover border border-amber-400/50 shadow-md hover:scale-105 transition-transform"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs sm:text-sm font-serif font-bold text-amber-300 truncate">
                              Echoes of Christmas • {christmasTracks.length} {isNl ? 'nummers' : 'songs'}
                            </div>
                            <div className="text-[11px] text-white/75 leading-snug">
                              {isNl
                                ? 'Kies een nummer van het album (het oplichtende icoon is de volgende)'
                                : 'Choose any song from the album (the glowing icon is up next)'}
                            </div>
                          </div>
                        </div>

                        {/* Alle nummers van het album als vierkante iconen */}
                        <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
                          {christmasTracks.map((tr) => {
                            const isNext = nextXmasTrack?.id === tr.id && tr.id !== currentTrack?.id;
                            const isCurrent = currentTrack?.id === tr.id;
                            const trHasVideo = getEffectiveFormat(tr, 'video') === 'video';
                            const trCovers = getTrackCoverCandidates(tr, 'portrait');
                            const trCover =
                              trCovers[0] ||
                              tr.coverJpg ||
                              tr.portraitJpg ||
                              tr.thumbnailJpg ||
                              tr.landscapeJpg ||
                              '';

                            return (
                              <button
                                key={tr.id}
                                type="button"
                                onClick={(e) => handlePlayChristmasTrack(tr, e)}
                                className={`group relative flex flex-col items-center text-center p-1.5 rounded-xl transition-all cursor-pointer active:scale-95 ${
                                  isNext
                                    ? 'bg-amber-400/20 border-2 border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.55)] hover:scale-[1.03]'
                                    : isCurrent
                                      ? 'bg-white/5 border border-white/15 opacity-75 hover:opacity-100'
                                      : 'bg-white/[0.04] border border-white/15 hover:border-amber-400/60 hover:bg-white/10 hover:scale-[1.02]'
                                }`}
                              >
                                <div className="relative w-full aspect-square rounded-lg overflow-hidden">
                                  {trCover && (
                                    <img
                                      src={trCover}
                                      alt={tr.title}
                                      className={`w-full h-full object-cover ${isNext ? 'brightness-110' : ''}`}
                                      referrerPolicy="no-referrer"
                                      onError={(e) => {
                                        const img = e.currentTarget;
                                        const idx = Number(img.dataset.fallbackIdx || '0') + 1;
                                        if (idx < trCovers.length) {
                                          img.dataset.fallbackIdx = String(idx);
                                          img.src = trCovers[idx];
                                        }
                                      }}
                                    />
                                  )}

                                  {/* Pulserend licht & Play-knop op het volgende nummer */}
                                  {isNext && (
                                    <>
                                      <div className="absolute inset-0 rounded-lg ring-2 ring-amber-300/90 animate-pulse bg-amber-300/15 pointer-events-none" />
                                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                        <div className="w-8 h-8 rounded-full bg-earth-gold text-black flex items-center justify-center shadow-[0_0_16px_rgba(251,191,36,0.9)] animate-pulse">
                                          <Play className="w-4 h-4 fill-current ml-0.5" />
                                        </div>
                                      </div>
                                      <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-earth-gold text-black text-[9px] font-extrabold uppercase tracking-wide shadow">
                                        {isNl ? 'Volgende' : 'Next'}
                                      </span>
                                    </>
                                  )}

                                  {/* Subtiel vinkje op net beluisterd nummer */}
                                  {isCurrent && !isNext && (
                                    <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-white/90 text-[9px] font-semibold border border-white/20">
                                      {isNl ? '✓ Gehoord' : '✓ Played'}
                                    </span>
                                  )}

                                  {/* Video-badge als het nummer een videoclip heeft */}
                                  {trHasVideo && (
                                    <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/75 text-amber-300 text-[9px] font-bold flex items-center gap-0.5 border border-amber-400/30">
                                      <Film className="w-2.5 h-2.5" />
                                    </span>
                                  )}
                                </div>

                                <span
                                  className={`mt-1.5 text-[10px] sm:text-[11px] leading-tight line-clamp-2 font-medium ${
                                    isNext ? 'text-amber-200 font-bold' : 'text-white/85'
                                  }`}
                                >
                                  {tr.title}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Nieuwsgierig makende aanbeveling voor het oplichtende volgende nummer */}
                        {nextXmasTrack && (
                          <button
                            type="button"
                            onClick={(e) => handlePlayChristmasTrack(nextXmasTrack, e)}
                            className="w-full px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-left transition-all cursor-pointer flex items-center justify-between gap-2"
                          >
                            <span className="text-[11px] sm:text-xs text-amber-100 leading-snug">
                              {nextIsVideo
                                ? (isNl
                                    ? `🎬 Wat er in "${nextXmasTrack.title}" gebeurt, raad je nooit… Kijk zelf!`
                                    : `🎬 You’ll never guess what happens in "${nextXmasTrack.title}"… Watch now!`)
                                : (isNl
                                    ? `✨ Volgende: "${nextXmasTrack.title}" — laat je verrassen`
                                    : `✨ Up next: "${nextXmasTrack.title}" — tap to listen`)}
                            </span>
                            <ChevronRight className="w-4 h-4 text-amber-300 shrink-0" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowShareModal(true);
                          }}
                          className="w-full py-3 px-4 rounded-xl bg-earth-gold hover:bg-amber-400 text-black font-bold text-sm flex items-center justify-center gap-2 transition-all hover:scale-[1.01] active:scale-[0.98] cursor-pointer shadow-lg"
                        >
                          <Share2 className="w-4 h-4 shrink-0" />
                          <span>{isNl ? 'Stuur dit kerstnummer door' : 'Forward this Christmas song'}</span>
                        </button>

                        <a
                          href="/"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="self-center text-xs text-white/50 hover:text-white/80 underline underline-offset-4 py-1 transition-colors cursor-pointer"
                        >
                          {isNl ? 'Bezoek de website' : 'Visit the website'}
                        </a>
                      </div>

                      {/* Grote weergave van de Echoes of Christmas albumcover bij hover (of tik op mobiel) */}
                      <AnimatePresence>
                        {showXmasAlbumZoom && (
                          <motion.div
                            initial={{ opacity: 0, scale: 0.92 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.92 }}
                            transition={{ duration: 0.2 }}
                            onClick={() => setShowXmasAlbumZoom(false)}
                            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-6 pointer-events-auto sm:pointer-events-none"
                          >
                            <img
                              src={xmasAlbumIcon}
                              alt="Echoes of Christmas"
                              className="w-[min(86vw,520px)] h-[min(86vw,520px)] max-h-[82vh] aspect-square object-cover rounded-2xl border-2 border-amber-400/60 shadow-[0_25px_80px_rgba(0,0,0,0.95),0_0_50px_rgba(212,175,55,0.35)]"
                              referrerPolicy="no-referrer"
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  );
                }

                if (!nextUrl) {
                  const spokenLang = getSpokenContentLanguage();
                  const isDutchSpoken = spokenLang === 'NL';
                  const isSpanishSpoken = spokenLang === 'ES';
                  const isDutchUi = musicLang === 'nl';
                  const isSpanishUi = musicLang === 'es';

                  const hasLocalizedAudiobook = Boolean(
                    isDutchSpoken
                      ? (currentTrack?.audiobooks?.NL || currentTrack?.audiobook)
                      : isSpanishSpoken
                        ? (currentTrack?.audiobooks?.ES || currentTrack?.audiobook)
                        : (currentTrack?.audiobooks?.EN || currentTrack?.audiobooks?.GB || currentTrack?.audiobook)
                  );
                  const hasLocalizedPodcast = Boolean(
                    isDutchSpoken
                      ? (currentTrack?.podcasts?.NL || currentTrack?.podcast)
                      : isSpanishSpoken
                        ? (currentTrack?.podcasts?.ES || currentTrack?.podcast)
                        : (currentTrack?.podcasts?.EN || currentTrack?.podcasts?.GB || currentTrack?.podcast)
                  );

                  const offerAudiobook = Boolean(hasLocalizedAudiobook && effectiveFormat !== 'audiobook');
                  const offerPodcast = Boolean(hasLocalizedPodcast && effectiveFormat !== 'podcast');
                  const offerReflection = Boolean(isDutchSpoken && currentTrack?.reflection && effectiveFormat !== 'reflection');

                  if (!currentTrack || isPlaying || (!offerAudiobook && !offerPodcast && !offerReflection)) {
                    return null;
                  }

                  const albumLower = (currentTrack.album || '').toLowerCase().trim();
                  const isKrabbels = albumLower.includes('krabbels');
                  const isBookAlbum =
                    !isKrabbels &&
                    (albumLower.includes('de echo') ||
                      albumLower === 'echo' ||
                      albumLower.includes('leeuw') ||
                      albumLower.includes('geboorte') ||
                      albumLower.includes('bestemming'));

                  const encouragementText = isSpanishUi
                    ? offerAudiobook && offerPodcast
                      ? '¿Quieres escuchar la historia detrás de esta canción o el podcast completo?'
                      : offerPodcast
                        ? '¿Quieres escuchar el podcast sobre esta canción?'
                        : '¿Quieres escuchar la historia y el significado detrás de esta canción?'
                    : !isDutchUi
                      ? offerAudiobook && offerPodcast
                        ? 'Curious about the story behind this song? Choose the spoken background or the podcast.'
                        : offerPodcast
                          ? 'Want to dive deeper? Listen to the podcast about this song.'
                          : 'Curious about the story behind this song? Listen to the spoken background.'
                      : offerAudiobook && offerPodcast
                        ? isKrabbels
                          ? 'Dit nummer is gebaseerd op een krabbel. Wil je de voorgelezen tekst of de podcast luisteren?'
                          : isBookAlbum
                            ? 'Ontdek meer achter dit nummer: kies het voorgelezen fragment of de podcast.'
                            : 'Benieuwd naar de achtergrond van dit nummer? Kies het verhaal of de podcast.'
                        : offerAudiobook && offerReflection
                          ? isKrabbels
                            ? 'Dit nummer is gebaseerd op een geschreven tekst. Zin in het verhaal of de gedachte erachter?'
                            : isBookAlbum
                              ? 'Dit nummer hoort bij een geschreven verhaal uit mijn boek. Ontdek ook het fragment of mijn reflectie.'
                              : 'Benieuwd naar het verhaal en de gedachte achter dit nummer? Luister de gesproken achtergrond of reflectie.'
                          : offerPodcast
                            ? 'Wil je dieper duiken in dit nummer? Luister ook naar de podcast.'
                            : offerAudiobook
                              ? isKrabbels
                                ? 'Dit nummer is gebaseerd op een geschreven tekst. Hoor nu de originele krabbel voorgelezen.'
                                : isBookAlbum
                                  ? 'Dit nummer hoort bij een verhaal uit mijn boek. Luister ook naar het voorgelezen fragment.'
                                  : 'Benieuwd naar het verhaal en de betekenis achter dit nummer? Luister naar de gesproken achtergrond.'
                              : 'Benieuwd wat er achter dit nummer zit? Luister naar mijn korte persoonlijke reflectie.';

                  const audiobookButtonLabel = isSpanishUi
                    ? 'Escuchar historia'
                    : !isDutchUi
                      ? 'Listen to story'
                      : isKrabbels
                        ? 'Luister de krabbel'
                        : isBookAlbum
                          ? 'Luisterboek'
                          : 'Luister het verhaal';

                  const podcastButtonLabel = isSpanishUi
                    ? 'Escuchar podcast'
                    : !isDutchUi
                      ? 'Listen to podcast'
                      : 'Luister podcast';

                  return (
                    <motion.div
                      initial={{ opacity: 0, y: 18, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 14, scale: 0.96 }}
                      transition={{ duration: 0.35 }}
                      className="fixed inset-x-0 bottom-36 sm:bottom-44 z-40 flex justify-center px-3 sm:px-4 pointer-events-none"
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="pointer-events-auto w-full max-w-md rounded-2xl bg-black/85 backdrop-blur-xl border border-earth-gold/45 p-3.5 sm:p-4 shadow-[0_18px_50px_rgba(0,0,0,0.85)] space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs sm:text-sm text-amber-100/95 leading-snug font-medium">
                            {encouragementText}
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowEndedSoundtrackCover(false)}
                            aria-label="Sluiten"
                            className="p-1 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {offerAudiobook && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowEndedSoundtrackCover(false);
                                playTrack(currentTrackIndex, 'audiobook');
                              }}
                              className="flex-1 min-w-[140px] py-2 px-3 rounded-xl bg-earth-gold hover:bg-amber-400 text-black font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer"
                            >
                              <BookOpen className="w-4 h-4 shrink-0" />
                              <span>{audiobookButtonLabel}</span>
                            </button>
                          )}

                          {offerPodcast && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowEndedSoundtrackCover(false);
                                playTrack(currentTrackIndex, 'podcast');
                              }}
                              className={`flex-1 min-w-[140px] py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer ${
                                offerAudiobook
                                  ? 'bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-100 border border-emerald-400/50'
                                  : 'bg-earth-gold hover:bg-amber-400 text-black'
                              }`}
                            >
                              <Headphones className="w-4 h-4 shrink-0" />
                              <span>{podcastButtonLabel}</span>
                            </button>
                          )}

                          {offerReflection && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowEndedSoundtrackCover(false);
                                playTrack(currentTrackIndex, 'reflection');
                              }}
                              className={`flex-1 min-w-[140px] py-2 px-3 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md transition-all active:scale-95 cursor-pointer ${
                                offerAudiobook || offerPodcast
                                  ? 'bg-purple-500/25 hover:bg-purple-500/35 text-purple-100 border border-purple-400/50'
                                  : 'bg-earth-gold hover:bg-amber-400 text-black'
                              }`}
                            >
                              <MessageCircle className="w-4 h-4 shrink-0" />
                              <span>Luister reflectie</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  );
                }
                const customLabel = (urlParams.get('nextLabel') || '').trim();
                const buttonLabel =
                  customLabel ||
                  (nextUrl.toLowerCase().includes('inkijk')
                    ? 'Klik hier voor het inkijkexemplaar'
                    : 'Ga verder →');

                const handleOpenNextUrl = (e: React.MouseEvent) => {
                  e.stopPropagation();
                  if (nextUrl.toLowerCase().includes('/inkijkexemplaar')) {
                    document.documentElement.requestFullscreen?.().catch(() => {});
                  }
                  if (nextUrl.startsWith('/')) {
                    navigate(nextUrl);
                  } else {
                    window.location.href = nextUrl;
                  }
                };

                return (
                  <motion.div
                    initial={{ opacity: 0, y: 24, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 20, scale: 0.94 }}
                    transition={{ duration: 0.45 }}
                    className="fixed bottom-10 left-0 right-0 z-50 flex flex-col items-center gap-3 px-4"
                  >
                    <button
                      type="button"
                      onClick={handleOpenNextUrl}
                      className="flex items-center gap-2.5 px-6 py-3.5 rounded-full bg-earth-gold hover:bg-amber-400 text-black text-sm sm:text-base font-bold border border-white/30 shadow-[0_10px_40px_rgba(212,175,55,0.65)] cursor-pointer transition-all hover:scale-105 active:scale-95 animate-bounce"
                    >
                      <BookOpen className="w-4 h-4 text-black shrink-0" />
                      <span>{buttonLabel}</span>
                    </button>
                  </motion.div>
                );
              })()}
            </AnimatePresence>

            {/* Subtitle Settings Popover Modal (Centered overlay, responsive and perfectly sized across mobile, desktop, iPad, landscape) */}
            <AnimatePresence>
              {showSubtitleMenu && (
                <div
                  className="absolute inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-sm"
                  onClick={(e) => { e.stopPropagation(); setShowSubtitleMenu(false); }}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <motion.div
                    initial={{ opacity: 0, scale: 0.94, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.94, y: 10 }}
                    transition={{ duration: 0.2 }}
                    className="w-full max-w-[340px] sm:max-w-[380px] max-h-[90%] overflow-y-auto custom-scrollbar bg-[#171412] border border-earth-gold/50 rounded-2xl p-4 sm:p-5 shadow-[0_16px_48px_rgba(0,0,0,0.95)] space-y-3.5 text-white"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2">
                        <Subtitles className="w-4 h-4 text-earth-gold" />
                        <h4 className="font-serif text-sm font-semibold text-earth-gold">{t.subtitlesModal.title}</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSubtitleMenu(false)}
                        className="p-1 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                        title={t.subtitlesModal.close}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Current Track Status */}
                    {currentTrack && (
                      <div className="bg-white/5 rounded-xl p-2.5 border border-white/10 flex items-center justify-between text-xs">
                        <div className="min-w-0 pr-2">
                          <span className="text-white/50 text-[10px] uppercase tracking-wider block">{t.subtitlesModal.currentTrack}</span>
                          <span className="font-serif text-white font-medium truncate block">{currentTrack.title}</span>
                        </div>
                        <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded shrink-0 ${
                          hasSubtitles 
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' 
                            : 'bg-white/10 text-white/40'
                        }`}>
                          {hasSubtitles ? `✓ ${t.subtitlesModal.srtAvailable}` : t.subtitlesModal.noSrt}
                        </span>
                      </div>
                    )}

                    {/* Toggle: Ondertitels Aan / Uit */}
                    <div className="flex items-center justify-between bg-white/5 p-3 rounded-xl border border-white/10">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-white">{t.subtitlesModal.toggleShow}</div>
                        <div className="text-[11px] text-white/50">{t.subtitlesModal.toggleDescription}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleSubtitles()}
                        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                          subtitlesEnabled ? 'bg-earth-gold' : 'bg-white/20'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-black transition-transform ${
                            subtitlesEnabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Language Selection: GB vs NL vs ES with SVG flags */}
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-earth-light/70">{t.subtitlesModal.chooseLanguage}</label>
                      <div className="grid grid-cols-3 gap-2">
                        {/* GB - English */}
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectSubtitleLang('GB');
                            if (!subtitlesEnabled) handleToggleSubtitles(true);
                          }}
                          className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                            subtitleLang === 'GB'
                              ? 'bg-earth-gold/25 border-earth-gold text-white font-semibold shadow-inner'
                              : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-center">
                            <UkFlag className="w-6 h-4" />
                          </div>
                          <div className="flex items-center gap-1">
                            <span>{t.subtitlesModal.english}</span>
                            {subtitleLang === 'GB' && <Check className="w-3.5 h-3.5 text-earth-gold shrink-0" />}
                          </div>
                          {availableSubtitles.GB || availableSubtitles.EN ? (
                            <span className="text-[9px] text-emerald-400 font-mono mt-0.5 font-bold">{t.subtitlesModal.available}</span>
                          ) : (
                            <span className="text-[9px] text-white/40 font-mono mt-0.5">{t.subtitlesModal.notAvailable}</span>
                          )}
                        </button>

                        {/* NL - Dutch */}
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectSubtitleLang('NL');
                            if (!subtitlesEnabled) handleToggleSubtitles(true);
                          }}
                          className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                            subtitleLang === 'NL'
                              ? 'bg-earth-gold/25 border-earth-gold text-white font-semibold shadow-inner'
                              : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-center">
                            <NlFlag className="w-6 h-4" />
                          </div>
                          <div className="flex items-center gap-1">
                            <span>{t.subtitlesModal.dutch}</span>
                            {subtitleLang === 'NL' && <Check className="w-3.5 h-3.5 text-earth-gold shrink-0" />}
                          </div>
                          {availableSubtitles.NL ? (
                            <span className="text-[9px] text-emerald-400 font-mono mt-0.5 font-bold">{t.subtitlesModal.available}</span>
                          ) : (
                            <span className="text-[9px] text-white/40 font-mono mt-0.5">{t.subtitlesModal.notAvailable}</span>
                          )}
                        </button>

                        {/* ES - Spanish */}
                        <button
                          type="button"
                          onClick={() => {
                            handleSelectSubtitleLang('ES');
                            if (!subtitlesEnabled) handleToggleSubtitles(true);
                          }}
                          className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                            subtitleLang === 'ES'
                              ? 'bg-earth-gold/25 border-earth-gold text-white font-semibold shadow-inner'
                              : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-center">
                            <EsFlag className="w-6 h-4" />
                          </div>
                          <div className="flex items-center gap-1">
                            <span>{(t.subtitlesModal as any).spanish || 'Spaans (ES)'}</span>
                            {subtitleLang === 'ES' && <Check className="w-3.5 h-3.5 text-earth-gold shrink-0" />}
                          </div>
                          {availableSubtitles.ES ? (
                            <span className="text-[9px] text-emerald-400 font-mono mt-0.5 font-bold">{t.subtitlesModal.available}</span>
                          ) : (
                            <span className="text-[9px] text-white/40 font-mono mt-0.5">{t.subtitlesModal.notAvailable}</span>
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Font Size Selection: Klein, Normaal, Groot, Extra groot */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-earth-light/70 flex items-center gap-1.5">
                          <Type className="w-3.5 h-3.5 text-earth-gold" />
                          <span>{t.subtitlesModal.fontSize}</span>
                        </label>
                        <span className="text-[10px] font-mono text-earth-gold font-semibold">
                          {subtitleSize === 'sm' && `${t.subtitlesModal.sizes.sm} (80%)`}
                          {subtitleSize === 'md' && `${t.subtitlesModal.sizes.md} (100%)`}
                          {subtitleSize === 'lg' && `${t.subtitlesModal.sizes.lg} (125%)`}
                          {subtitleSize === 'xl' && `${t.subtitlesModal.sizes.xl} (150%)`}
                        </span>
                      </div>

                      <div className="grid grid-cols-4 gap-1.5 p-1 bg-white/5 rounded-xl border border-white/10">
                        {[
                          { id: 'sm', label: t.subtitlesModal.sizes.sm, symbol: 'A⁻' },
                          { id: 'md', label: t.subtitlesModal.sizes.md, symbol: 'A' },
                          { id: 'lg', label: t.subtitlesModal.sizes.lg, symbol: 'A⁺' },
                          { id: 'xl', label: t.subtitlesModal.sizes.xl, symbol: 'A⁺⁺' },
                        ].map((item) => {
                          const isSelected = subtitleSize === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                handleSelectSubtitleSize(item.id as SubtitleSize);
                                if (!subtitlesEnabled) handleToggleSubtitles(true);
                              }}
                              className={`flex flex-col items-center justify-center py-2 px-1 rounded-lg text-xs transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-earth-gold text-black font-bold shadow-[0_2px_8px_rgba(212,175,55,0.4)] scale-[1.02]'
                                  : 'text-white/70 hover:text-white hover:bg-white/10'
                              }`}
                            >
                              <span className={`font-serif leading-none mb-0.5 ${
                                item.id === 'sm' ? 'text-xs' : item.id === 'md' ? 'text-sm' : item.id === 'lg' ? 'text-base font-bold' : 'text-lg font-bold'
                              }`}>
                                {item.symbol}
                              </span>
                              <span className="text-[9px] truncate tracking-tight">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Live interactive sample preview in modal */}
                      <div className="mt-2 px-3 py-2.5 rounded-xl bg-black/60 border border-white/10 text-center flex flex-col items-center justify-center min-h-[58px] overflow-hidden">
                        <span className="text-[9px] uppercase tracking-widest text-white/40 mb-1 font-mono">{t.subtitlesModal.livePreview}</span>
                        <div
                          className="text-white font-sans font-bold tracking-normal leading-snug text-center transition-all duration-200"
                          style={{
                            fontSize: subtitleSize === 'sm' ? '12px' : subtitleSize === 'md' ? '14.5px' : subtitleSize === 'lg' ? '17.5px' : '21px',
                            textShadow: `
                              -1.5px -1.5px 0 #000,
                               1.5px -1.5px 0 #000,
                              -1.5px  1.5px 0 #000,
                               1.5px  1.5px 0 #000,
                               0 2px 6px rgba(0, 0, 0, 0.95)
                            `.replace(/\s+/g, ' ').trim()
                          }}
                        >
                          {t.subtitlesModal.sampleText}
                        </div>
                      </div>
                    </div>

                    <p className="text-[10px] text-white/50 leading-relaxed border-t border-white/10 pt-2 text-center">
                      {t.subtitles.cookieNotice}
                    </p>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* Bottom MP3 Navigation Bar (Format switcher, progress bar, play/pause controls, loop mode) */}
            <AnimatePresence>
              {showNavBar && !isSwiping && !isSwipingRelease && (
                isCarMode ? (
                  <motion.div
                    key="car-bottom-bar"
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 30 }}
                    transition={{ duration: 0.25 }}
                    className="relative z-30 px-4 sm:px-8 py-3 pb-[max(1rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black via-black/90 to-transparent shrink-0"
                    onClick={(e) => { e.stopPropagation(); resetNavBarTimer(); }}
                  >
                    <div 
                      className="w-full flex items-center gap-3 sm:gap-4"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span className="font-mono text-xs sm:text-base text-white/80 font-bold min-w-[45px]">
                        {formatTime(currentTime)}
                      </span>
                      <div
                        data-car-non-swipeable="true"
                        className="flex-1 h-3.5 sm:h-5 bg-white/20 rounded-full overflow-hidden cursor-pointer relative"
                        onClick={(e) => {
                          e.stopPropagation();
                          resetNavBarTimer();
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                          const newTime = pct * (duration || 0);
                          const effectiveFmt = getEffectiveFormat(currentTrack, selectedFormat);
                          const el = effectiveFmt === 'video' ? videoRef.current : getActiveAudioEl();
                          if (el) el.currentTime = newTime;
                          setCurrentTime(newTime);
                        }}
                      >
                        <div
                          className="h-full bg-earth-gold transition-all duration-100 rounded-full"
                          style={{ width: `${duration ? (currentTime / duration) * 100 : 0}%` }}
                        />
                      </div>
                      <span className="font-mono text-xs sm:text-base text-white/80 font-bold min-w-[45px] text-right">
                        {formatTime(duration)}
                      </span>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="normal-bottom-bar"
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 30 }}
                    transition={{ duration: 0.25 }}
                    className="relative z-30 px-4 sm:px-5 pt-2 sm:pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-black via-black/95 to-transparent space-y-2 shrink-0"
                    onClick={(e) => { e.stopPropagation(); resetNavBarTimer(); }}
                  >
                  {/* Format/Version Switcher Pills (Top row of bottom bar, only shown if 2 or more formats exist) */}
                  {currentTrack && (
                    (() => {
                      const availableFormatsCount = [
                        currentTrack.mp3,
                        currentTrack.audiobook,
                        currentTrack.podcast,
                        currentTrack.reflection,
                        currentTrack.videoMov
                      ].filter(Boolean).length;

                      if (availableFormatsCount <= 1) return null;

                      return (
                        <div className="flex items-center justify-center gap-2 overflow-x-auto no-scrollbar [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden min-h-[32px]">
                          {currentTrack.mp3 && effectiveFormat !== 'mp3' && (
                            <button
                              type="button"
                              onClick={() => playTrack(currentTrackIndex, 'mp3')}
                              className="text-xs sm:text-sm px-3.5 py-1 rounded-full transition-all cursor-pointer font-medium bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/10 active:scale-95 shadow-sm"
                            >
                              {t.player.music}
                            </button>
                          )}

                          {currentTrack.audiobook && effectiveFormat !== 'audiobook' && (
                            <button
                              type="button"
                              onClick={() => playTrack(currentTrackIndex, 'audiobook')}
                              className="text-xs sm:text-sm px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer font-medium bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/10 active:scale-95 shadow-sm"
                            >
                              <BookOpen className="w-3.5 h-3.5 text-amber-300" /> {t.player.audiobook}
                            </button>
                          )}

                          {currentTrack.podcast && effectiveFormat !== 'podcast' && (
                            <button
                              type="button"
                              onClick={() => playTrack(currentTrackIndex, 'podcast')}
                              className="text-xs sm:text-sm px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer font-medium bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/10 active:scale-95 shadow-sm"
                            >
                              <Headphones className="w-3.5 h-3.5 text-emerald-300" /> Podcast
                            </button>
                          )}

                          {currentTrack.reflection && effectiveFormat !== 'reflection' && (
                            <button
                              type="button"
                              onClick={() => playTrack(currentTrackIndex, 'reflection')}
                              className="text-xs sm:text-sm px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer font-medium bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/10 active:scale-95 shadow-sm"
                            >
                              <MessageCircle className="w-3.5 h-3.5 text-purple-300" /> {t.player.reflection}
                            </button>
                          )}

                          {currentTrack.videoMov && effectiveFormat !== 'video' && (
                            <button
                              type="button"
                              onClick={() => playTrack(currentTrackIndex, 'video')}
                              className="text-xs sm:text-sm px-3.5 py-1 rounded-full transition-all flex items-center gap-1.5 cursor-pointer font-medium bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/10 active:scale-95 shadow-sm"
                            >
                              <Video className="w-3.5 h-3.5 text-blue-300" /> {t.player.video}
                            </button>
                          )}
                        </div>
                      );
                    })()
                  )}

                  {/* Progress Seek Bar */}
                  <div className="space-y-1">
                    <input
                      type="range"
                      min={0}
                      max={duration || 100}
                      value={currentTime}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setCurrentTime(val);
                        savedTimeRef.current = val;
                        if (selectedFormat === 'video' && videoRef.current) {
                          videoRef.current.currentTime = val;
                        } else {
                          const activeAudio = getActiveAudioEl();
                          if (activeAudio) activeAudio.currentTime = val;
                        }
                      }}
                      className="w-full h-1.5 bg-white/20 rounded-lg appearance-none cursor-pointer accent-earth-gold"
                    />
                    <div className="flex justify-between items-center text-[11px] font-mono text-white/60">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>

                  {/* Action buttons row: LIJST (loop button) & Subtitle (CC) Button side-by-side with identical size */}
                  <div className="flex items-center justify-start gap-2 pt-0.5 min-h-[32px]">
                    {/* LIJST / Loop Mode Button */}
                    <button
                      type="button"
                      onClick={cycleLoopMode}
                      className={`h-7.5 px-3 rounded-full transition-all cursor-pointer text-xs font-medium border shrink-0 active:scale-95 flex items-center gap-1.5 shadow-sm ${
                        loopMode === 'all'
                          ? 'bg-earth-gold/25 border-earth-gold/70 text-earth-gold font-semibold'
                          : loopMode === 'one'
                          ? 'bg-amber-400/25 border-amber-400/70 text-amber-300 font-semibold'
                          : 'bg-white/10 hover:bg-white/20 border-white/15 text-white/70 hover:text-white'
                      }`}
                      title={loopMode === 'all' ? t.player.loopListTitle : loopMode === 'one' ? t.player.loopOneTitle : t.player.loopOffTitle}
                    >
                      {loopMode === 'one' ? (
                        <Repeat1 className="w-3.5 h-3.5 text-amber-300" />
                      ) : (
                        <Repeat className="w-3.5 h-3.5 text-earth-gold" />
                      )}
                      <span className="text-[10px] font-bold tracking-wider uppercase">
                        {loopMode === 'all' && t.player.loopList}
                        {loopMode === 'one' && t.player.loopOne}
                        {loopMode === 'off' && t.player.loopOff}
                      </span>
                    </button>

                    {/* Subtitle CC Button (Always available when track has subtitles or multilingual spoken content) */}
                    {canSelectSubtitles && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          resetNavBarTimer();
                          setShowSubtitleMenu(prev => !prev);
                        }}
                        className={`h-7.5 px-3 rounded-full transition-all cursor-pointer text-xs font-medium border shrink-0 active:scale-95 flex items-center gap-1.5 shadow-sm ${
                          subtitlesEnabled
                            ? 'bg-earth-gold/25 border-earth-gold/70 text-earth-gold font-semibold'
                            : 'bg-white/10 hover:bg-white/20 border-white/15 text-white/70 hover:text-white'
                        }`}
                        title={t.player.ccTitle(subtitlesEnabled, activeSubtitleLang)}
                      >
                        <Subtitles className="w-3.5 h-3.5 text-earth-gold" />
                        <span className="text-[10px] font-mono font-bold tracking-wider uppercase">
                          {subtitlesEnabled ? `CC ${activeSubtitleLang}` : t.player.ccOff}
                        </span>
                      </button>
                    )}

                    {/* Equalizer (Klank) Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        resetNavBarTimer();
                        setShowEqualizerModal(true);
                      }}
                      className={`h-7.5 px-3 rounded-full transition-all cursor-pointer text-xs font-medium border shrink-0 active:scale-95 flex items-center gap-1.5 shadow-sm ${
                        equalizerPrefs.enabled && equalizerPrefs.presetId !== 'flat'
                          ? 'bg-earth-gold/25 border-earth-gold/70 text-earth-gold font-semibold'
                          : 'bg-white/10 hover:bg-white/20 border-white/15 text-white/70 hover:text-white'
                      }`}
                      title={t.player.eqTitle(equalizerPrefs.enabled, equalizerPrefs.presetId)}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 text-earth-gold" />
                      <span className="text-[10px] font-mono font-bold tracking-wider uppercase">
                        {equalizerPrefs.enabled && equalizerPrefs.presetId !== 'flat'
                          ? equalizerPrefs.presetId === 'vocal' ? t.player.eqVocal : equalizerPrefs.presetId === 'acoustic' ? t.player.eqAcoustic : equalizerPrefs.presetId === 'bass' ? t.player.eqBass : `EQ ${equalizerPrefs.presetId.toUpperCase()}`
                          : 'EQ'}
                      </span>
                    </button>
                  </div>

                  {/* Main Controls Row: Prev, Play/Pause, Next & Ivory Heart Pendant (Identical & centered in both portrait and landscape) */}
                  <div className="flex items-center justify-between pt-1 w-full gap-2">
                    {/* Left: Home Button to close player and return to website homepage */}
                    <div className="flex-1 flex items-center justify-start">
                      <button
                        type="button"
                        onClick={handleCloseToHome}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/20 backdrop-blur-md text-xs font-semibold transition-all cursor-pointer active:scale-95 shadow-sm"
                        title={t.topNav.homeTitle}
                      >
                        <Home className="w-3.5 h-3.5 text-earth-gold" />
                        <span>{t.topNav.toHome}</span>
                      </button>
                    </div>

                    {/* Middle: Prev, Play/Pause, Next strictly centered */}
                    <div className="flex items-center justify-center gap-3 sm:gap-4 shrink-0">
                      <button
                        type="button"
                        onClick={handlePrev}
                        className="p-2 text-white/80 hover:text-white transition-all cursor-pointer active:scale-90"
                        title={t.player.prevTrack}
                      >
                        <SkipBack className="w-5 h-5 fill-current" />
                      </button>

                      <button
                        type="button"
                        data-player-control="play-pause"
                        onClick={togglePlayPause}
                        className="w-12 h-12 rounded-full bg-earth-gold hover:bg-earth-gold/90 text-black flex items-center justify-center shadow-lg transition-transform active:scale-90 cursor-pointer shrink-0"
                        title={isPlaying ? t.player.pause : t.player.play}
                      >
                        {isPlaying ? (
                          <Pause className="w-5 h-5 fill-black" />
                        ) : (
                          <Play className="w-5 h-5 fill-black ml-0.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleNext}
                        className="p-2 text-white/80 hover:text-white transition-all cursor-pointer active:scale-90"
                        title={t.player.nextTrack}
                      >
                        <SkipForward className="w-5 h-5 fill-current" />
                      </button>
                    </div>

                    {/* Right: Ivory Heart Pendant & Car Mode Toggle Button */}
                    <div className="flex-1 flex items-center justify-end shrink-0 gap-2 sm:gap-3">
                      <button
                        type="button"
                        onClick={toggleCarMode}
                        className="p-1 hover:scale-110 active:scale-95 transition-transform cursor-pointer relative group"
                        title={t.player.carModeToggleTitle}
                      >
                        <img
                          src="/images/car-mode-icon.png"
                          alt={t.player.carModeToggleTitle}
                          className="w-10 h-7 sm:w-12 sm:h-8 object-contain drop-shadow-[0_2px_8px_rgba(239,68,68,0.5)] group-hover:drop-shadow-[0_0_12px_rgba(239,68,68,0.8)]"
                        />
                      </button>
                      <IvoryHeartPendant size="md" className="w-14 h-14 sm:w-16 sm:h-16 pointer-events-none drop-shadow-xl" interactive={false} />
                    </div>
                  </div>
                </motion.div>
                )
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {/* Achtergrond-audio element voor intro-WAV sequenties */}
      <audio ref={bgAudioRef} preload="auto" playsInline loop />

      {/* Global Persistent Audio Decks (Deck A & Deck B) - enables true acoustic crossfading without mobile autoplay blocking */}
      <audio
        ref={audioRefA}
        preload="auto"
        playsInline
        crossOrigin={!isIOS && !isMobileDevice ? 'anonymous' : undefined}
        onTimeUpdate={() => {
          if (activeDeckRef.current === 'A') handleMediaTimeUpdate(audioRefA.current);
        }}
        onCanPlay={() => {
          if (activeDeckRef.current === 'A' && audioRefA.current && shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
            shouldAutoPlayRef.current = false;
            startPlaybackWithVolumeRamp(audioRefA.current);
          }
        }}
        onCanPlayThrough={() => {
          if (activeDeckRef.current === 'A' && audioRefA.current && shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
            shouldAutoPlayRef.current = false;
            startPlaybackWithVolumeRamp(audioRefA.current);
          }
        }}
        onLoadedData={() => {
          if (activeDeckRef.current === 'A' && audioRefA.current && shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
            shouldAutoPlayRef.current = false;
            startPlaybackWithVolumeRamp(audioRefA.current);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRefA.current && activeDeckRef.current === 'A') {
            if (savedTimeRef.current > 0) {
              audioRefA.current.currentTime = savedTimeRef.current;
            }
            if (shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
              shouldAutoPlayRef.current = false;
              startPlaybackWithVolumeRamp(audioRefA.current);
            }
          }
        }}
        onEnded={() => {
          if (activeDeckRef.current === 'A') handleTrackEnded();
        }}
        onPlay={() => {
          if (activeDeckRef.current === 'A') setIsPlaying(true);
        }}
        onPause={() => {
          if (activeDeckRef.current === 'A') setIsPlaying(false);
        }}
        onError={(e) => {
          console.warn('[Music] Audio deck A error:', (e.currentTarget as HTMLAudioElement).error);
          if (activeDeckRef.current === 'A') {
            shouldAutoPlayRef.current = false;
            setIsPlaying(false);
          }
        }}
      />

      <audio
        ref={audioRefB}
        preload="auto"
        playsInline
        crossOrigin={!isIOS && !isMobileDevice ? 'anonymous' : undefined}
        onTimeUpdate={() => {
          if (activeDeckRef.current === 'B') handleMediaTimeUpdate(audioRefB.current);
        }}
        onCanPlay={() => {
          if (activeDeckRef.current === 'B' && audioRefB.current && shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
            shouldAutoPlayRef.current = false;
            startPlaybackWithVolumeRamp(audioRefB.current);
          }
        }}
        onCanPlayThrough={() => {
          if (activeDeckRef.current === 'B' && audioRefB.current && shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
            shouldAutoPlayRef.current = false;
            startPlaybackWithVolumeRamp(audioRefB.current);
          }
        }}
        onLoadedData={() => {
          if (activeDeckRef.current === 'B' && audioRefB.current && shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
            shouldAutoPlayRef.current = false;
            startPlaybackWithVolumeRamp(audioRefB.current);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRefB.current && activeDeckRef.current === 'B') {
            if (savedTimeRef.current > 0) {
              audioRefB.current.currentTime = savedTimeRef.current;
            }
            if (shouldAutoPlayRef.current && phase === 'player' && effectiveFormat !== 'video') {
              shouldAutoPlayRef.current = false;
              startPlaybackWithVolumeRamp(audioRefB.current);
            }
          }
        }}
        onEnded={() => {
          if (activeDeckRef.current === 'B') handleTrackEnded();
        }}
        onPlay={() => {
          if (activeDeckRef.current === 'B') setIsPlaying(true);
        }}
        onPause={() => {
          if (activeDeckRef.current === 'B') setIsPlaying(false);
        }}
        onError={(e) => {
          console.warn('[Music] Audio deck B error:', (e.currentTarget as HTMLAudioElement).error);
          if (activeDeckRef.current === 'B') {
            shouldAutoPlayRef.current = false;
            setIsPlaying(false);
          }
        }}
      />

      {/* Intro Audio element for startup splash */}
      <audio
        ref={introAudioRef}
        src={startupAudio || '/@music/intro.mp3'}
        preload="auto"
        playsInline
        onEnded={endStartupPhase}
        onError={(e) => {
          console.log('[Music] Startup intro.mp3 fallback note:', e);
        }}
      />

      {!isMobileDevice && desktopViewMode === 'iphone' ? (
        <div className="min-h-screen bg-[#0a0908] text-earth-light flex flex-col md:flex-row items-center justify-between p-6 md:p-12 gap-8 relative overflow-hidden">
          {/* Background Atmosphere */}
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(212,163,115,0.1),transparent_50%)] pointer-events-none" />

        {/* Left Side: Desktop Control Panel & Info */}
        <div className="flex-1 max-w-xl space-y-6 z-10">
          <div className="flex items-center justify-between gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/15 transition-all cursor-pointer shadow-md"
            >
              <ArrowLeft className="w-4 h-4 text-earth-gold" />
              <span>{t.desktop.backToHome}</span>
            </Link>

            {/* Subtle 7-flag Language selector */}
            <LanguageSwitcher
              lang={musicLang}
              onSelect={setMusicLang}
              align="right"
              size="md"
            />
          </div>

          <div className="flex items-center gap-4">
            <h1 className="text-4xl lg:text-5xl font-serif text-white leading-tight">
              {t.desktop.title}
            </h1>
            <IvoryHeartPendant size="md" className="shrink-0 -mt-1" />
          </div>

          <p className="text-earth-light/70 text-sm leading-relaxed">
            {t.desktop.description}
          </p>

          {/* Controls to rotate iPhone & switch views */}
          <div className="p-5 rounded-2xl bg-white/5 border border-white/10 space-y-4 backdrop-blur-sm">
            <h3 className="text-xs font-bold uppercase tracking-widest text-earth-gold">{t.desktop.simulationControl}</h3>
            
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={toggleOrientation}
                className="flex items-center gap-2 px-4 py-2.5 font-semibold rounded-xl transition-all shadow-md bg-earth-gold text-black hover:bg-earth-gold/90 cursor-pointer"
                title={t.topNav.rotateScreen}
              >
                <RotateCw className="w-4 h-4" />
                <span>{t.desktop.rotateIphone(orientation === 'portrait' ? t.desktop.standing : t.desktop.lying)}</span>
              </button>

              <button
                type="button"
                onClick={() => setDesktopViewMode('fullscreen')}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all bg-white/10 hover:bg-white/20 text-white border-white/15 cursor-pointer shadow-md"
                title={t.desktop.fullscreenBtn}
              >
                <Maximize2 className="w-4 h-4" />
                <span>{t.desktop.fullscreenBtn}</span>
              </button>
            </div>

            <div className="text-xs text-earth-light/50 italic flex flex-wrap items-center gap-1.5">
              <span>{t.desktop.currentOrientation}: <strong className="text-white capitalize">{orientation === 'portrait' ? t.desktop.portraitLabel : t.desktop.landscapeLabel}</strong></span>
              <span>•</span>
              <span>{phase === 'startup' ? t.desktop.phaseStartup : phase === 'list' ? t.desktop.phaseList : t.desktop.phasePlayer}</span>
            </div>
          </div>
        </div>

        {/* Right Side: Realistic iPhone Mockup Frame */}
        <div className="flex-1 flex items-center justify-center z-10 w-full">
          <motion.div 
            layout
            transition={{ type: 'spring', stiffness: 200, damping: 25 }}
            className={`relative transition-all duration-500 shadow-2xl ${
              effectiveOrientation === 'portrait' 
                ? 'w-[370px] h-[740px]' 
                : 'w-[740px] h-[370px]'
            }`}
          >
            {/* Realistic iPhone Outer Frame */}
            <div className="absolute inset-0 bg-[#1c1c1e] rounded-[48px] p-3 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] border-4 border-[#3a3a3c] flex flex-col">
              
              {/* Dynamic Island / Notch */}
              <div className={`absolute z-50 bg-black rounded-full flex items-center justify-center ${
                effectiveOrientation === 'portrait'
                  ? 'top-5 left-1/2 -translate-x-1/2 w-28 h-6'
                  : 'left-5 top-1/2 -translate-y-1/2 h-28 w-6'
              }`}>
                <div className="w-3 h-3 rounded-full bg-[#0a0a14] border border-white/10 mr-2" />
                <div className="w-2 h-2 rounded-full bg-[#121228]" />
              </div>

              {/* Screen Inner Display */}
              <div className="relative w-full h-full rounded-[38px] overflow-hidden bg-black border border-white/10">
                {renderScreenContent()}
              </div>

              {/* Home Bar Indicator */}
              <div className={`absolute z-50 bg-white/40 rounded-full ${
                effectiveOrientation === 'portrait'
                  ? 'bottom-4 left-1/2 -translate-x-1/2 w-32 h-1'
                  : 'right-4 top-1/2 -translate-y-1/2 h-32 w-1'
              }`} />
            </div>
          </motion.div>
        </div>
      </div>
      ) : (
        <div className="fixed inset-0 z-50 bg-black w-full h-full h-[100dvh] overflow-hidden">
          {renderScreenContent()}
        </div>
      )}

      {/* iOS Fullscreen & Browser Bar Guide Modal */}
      <AnimatePresence>
        {showIosFullscreenGuide && (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
            onClick={() => setShowIosFullscreenGuide(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              transition={{ duration: 0.22 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#181512] border border-earth-gold/40 rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-2xl text-earth-light space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-earth-gold/15 text-earth-gold border border-earth-gold/30">
                    <Maximize2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-serif font-bold text-white">Volledig Scherm op iPhone</h3>
                    <p className="text-[11px] text-earth-light/60">Chrome & Safari adresbalk verbergen</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIosFullscreenGuide(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-earth-light/60 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs text-earth-light/80 leading-relaxed">
                <p className="text-[11.5px] text-earth-light/75">
                  Apple staat webbrowsers op de iPhone niet toe om de adresbalk automatisch via code te verbergen. U krijgt het scherm zo 100% schermvullend:
                </p>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-earth-gold/25 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-earth-gold text-xs">
                    <Share2 className="w-4 h-4 shrink-0 text-earth-gold" />
                    <span>Optie 1: Zet op beginscherm (Aanbevolen)</span>
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px] text-earth-light/90">
                    <li>Tik op het <strong>Deel-icoon</strong> (of Chrome menu <strong className="text-white">•••</strong>)</li>
                    <li>Kies <strong className="text-earth-gold">"Zet op beginscherm"</strong> (Add to Home Screen)</li>
                    <li>Open de app vanaf uw beginscherm: <strong>100% fullscreen zonder enige browserbalk!</strong></li>
                  </ol>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                  <div className="flex items-center gap-2 font-bold text-white text-xs">
                    <RotateCw className="w-4 h-4 shrink-0 text-earth-gold" />
                    <span>Optie 2: Draai telefoon horizontaal (Landscape)</span>
                  </div>
                  <p className="text-[11px] text-earth-light/70">
                    Draai uw iPhone op zijn kant voor breedbeeld. Chrome verbergt de adresbalk dan grotendeels automatisch.
                  </p>
                </div>
              </div>

              <div className="pt-1 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => setShowIosFullscreenGuide(false)}
                  className="w-full py-2.5 px-4 rounded-xl bg-earth-gold text-black font-semibold text-xs hover:bg-earth-gold/90 transition-all shadow-md active:scale-98 cursor-pointer"
                >
                  Begrepen
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Format Buttons Visibility Test Modal */}
      <AnimatePresence>
        {showTestModal && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
            onClick={() => setShowTestModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-[#181614] border border-earth-gold/40 rounded-2xl shadow-2xl overflow-hidden p-5 space-y-4 text-white"
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <div className="p-2 rounded-lg bg-earth-gold/20 text-earth-gold">
                    <FlaskConical className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-earth-gold font-serif">Test Knoppen Zichtbaarheid</h3>
                    <p className="text-[11px] text-white/60">Zichtbaarheidsanalyse op telefoonscherm</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowTestModal(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-all cursor-pointer"
                  title="Sluiten"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Current Track Context */}
              <div className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/10 space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-white/60 font-medium">Geselecteerd nummer:</span>
                  <span className="font-serif font-bold text-earth-gold truncate max-w-[200px]">{currentTrack?.title || 'Geen'}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-white/50 pt-1 border-t border-white/10">
                  <span>Server map:</span>
                  <span className="font-mono text-amber-200/80 truncate max-w-[220px]">
                    www.paulvangeenen.nl/@music/{currentTrack?.folderName || '...'}
                  </span>
                </div>
              </div>

              {/* Status List */}
              <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1 custom-scrollbar">
                {/* Helper function to decode URL for display */}
                {(() => {
                  const cleanPath = (url?: string) => {
                    if (!url) return '';
                    const decoded = decodeURIComponent(url);
                    return `www.paulvangeenen.nl${decoded}`;
                  };
                  const folder = currentTrack?.folderName || '...';

                  return (
                    <>
                      {/* 1. Muziek (MP3) */}
                      <div className={`p-3 rounded-xl border ${currentTrack?.mp3 ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-xs sm:text-sm flex items-center gap-1.5 text-white">
                            <MusicIcon className="w-4 h-4 text-earth-gold" /> Muziek (MP3)
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${currentTrack?.mp3 ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                            {currentTrack?.mp3 ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                            {currentTrack?.mp3 ? 'Zichtbaar' : 'Niet zichtbaar'}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-white/70 leading-relaxed">
                          {currentTrack?.mp3 
                            ? `Gevonden: ${cleanPath(currentTrack.mp3)}`
                            : `Geen MP3 audiobestand gevonden in www.paulvangeenen.nl/@music/${folder}/`}
                        </p>
                      </div>

                      {/* 2. Audiobook */}
                      <div className={`p-3 rounded-xl border ${currentTrack?.audiobook ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-xs sm:text-sm flex items-center gap-1.5 text-white">
                            <BookOpen className="w-4 h-4 text-amber-400" /> Audiobook
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${currentTrack?.audiobook ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                            {currentTrack?.audiobook ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                            {currentTrack?.audiobook ? 'Zichtbaar' : 'Niet zichtbaar'}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-white/70 leading-relaxed">
                          {currentTrack?.audiobook 
                            ? `Gevonden: ${cleanPath(currentTrack.audiobook)}`
                            : `Gezochte filenaam: www.paulvangeenen.nl/@music/${folder}/...audiobook... (WAV/MP3)`}
                        </p>
                      </div>

                      {/* 3. Reflectie */}
                      <div className={`p-3 rounded-xl border ${currentTrack?.reflection ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-xs sm:text-sm flex items-center gap-1.5 text-white">
                            <MessageCircle className="w-4 h-4 text-purple-400" /> Reflectie
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${currentTrack?.reflection ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                            {currentTrack?.reflection ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                            {currentTrack?.reflection ? 'Zichtbaar' : 'Niet zichtbaar'}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-white/70 leading-relaxed">
                          {currentTrack?.reflection 
                            ? `Gevonden (bevat "reflectie" in naam): ${cleanPath(currentTrack.reflection)}`
                            : `Gezochte filenaam: www.paulvangeenen.nl/@music/${folder}/ met "reflectie" of "reflection" in de naam (MP3/M4A)`}
                        </p>
                      </div>

                      {/* 4. Video */}
                      <div className={`p-3 rounded-xl border ${currentTrack?.videoMov ? 'bg-green-500/10 border-green-500/30' : 'bg-red-500/10 border-red-500/30'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-semibold text-xs sm:text-sm flex items-center gap-1.5 text-white">
                            <Video className="w-4 h-4 text-blue-400" /> Video
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${currentTrack?.videoMov ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                            {currentTrack?.videoMov ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                            {currentTrack?.videoMov ? 'Zichtbaar' : 'Niet zichtbaar'}
                          </span>
                        </div>
                        <p className="text-[11px] sm:text-xs text-white/70 leading-relaxed">
                          {currentTrack?.videoMov 
                            ? `Gevonden: ${cleanPath(currentTrack.videoMov)}`
                            : `Gezochte filenaam: www.paulvangeenen.nl/@music/${folder}/... .mov`}
                        </p>
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Close button */}
              <div className="pt-3 border-t border-white/10 flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowTestModal(false)}
                  className="px-5 py-2.5 rounded-xl bg-earth-gold hover:bg-earth-gold/90 text-black font-bold text-xs transition-all cursor-pointer shadow-lg flex items-center gap-1.5"
                >
                  <span>Sluiten</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* Share Track Modal Overlay */}
        {showShareModal && currentTrack && (() => {
          const shareT = isChristmasAlbumTrack(currentTrack) ? musicTranslations[christmasGeoLang] : t;
          return (
          <div
            className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setShowShareModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-[#1a1714] border border-earth-gold/40 rounded-3xl p-5 sm:p-6 max-w-sm w-full text-white shadow-[0_0_50px_rgba(0,0,0,0.9)] relative space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-full bg-earth-gold/20 text-earth-gold">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-serif font-bold text-white leading-tight">{shareT.shareModal.title}</h3>
                    <p className="text-[11px] text-white/60">{shareT.shareModal.subtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShareModal(false)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Snelle wissel naar Heel Album delen zodat je nooit per ongeluk 1 nummer deelt */}
              {(() => {
                const parentAlb = albums.find(
                  a =>
                    (currentTrack.albumId && String(a.id) === String(currentTrack.albumId)) ||
                    a.title.toLowerCase() === (currentTrack.album || '').toLowerCase()
                );
                if (!parentAlb) return null;
                const isNlUi = (isChristmasAlbumTrack(currentTrack) ? christmasGeoLang : musicLang) === 'nl';
                return (
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/50 border border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setShowShareModal(false);
                        setSharingAlbum(parentAlb);
                      }}
                      className="py-2 px-2.5 rounded-lg text-xs font-bold text-earth-gold bg-earth-gold/10 hover:bg-earth-gold hover:text-black border border-earth-gold/30 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      <Disc3 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{isNlUi ? 'Heel album delen' : 'Share full album'}</span>
                    </button>
                    <button
                      type="button"
                      className="py-2 px-2.5 rounded-lg text-xs font-bold bg-white/15 text-white cursor-default flex items-center justify-center gap-1.5"
                    >
                      <MusicIcon className="w-3.5 h-3.5 shrink-0 text-earth-gold" />
                      <span className="truncate">{isNlUi ? 'Alleen dit nummer' : 'This track only'}</span>
                    </button>
                  </div>
                );
              })()}

              {/* Track Preview Card */}
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-black/50 border border-white/10">
                  <img
                    src={getTrackBgImage(currentTrack, 'portrait')}
                    alt={currentTrack.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold text-earth-gold uppercase tracking-wider truncate">
                    {currentTrack.album ? `${currentTrack.album} • Track ${currentTrack.order || currentTrack.id}` : `Track ${currentTrack.order || currentTrack.id}`}
                  </div>
                  <div className="text-sm font-semibold text-white truncate">
                    {currentTrack.title}
                  </div>
                  <div className="text-[11px] text-white/60 capitalize flex items-center gap-1 mt-0.5">
                    <span>{shareT.shareModal.version}:</span>
                    <span className="text-amber-300 font-medium">{selectedFormat === 'mp3' ? shareT.shareModal.musicMp3 : selectedFormat}</span>
                  </div>
                </div>
              </div>

              {/* Clean URL Box */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-white/70 uppercase tracking-wider block">
                  {shareT.shareModal.linkLabel}:
                </label>
                <div className="p-3 rounded-xl bg-black/70 border border-earth-gold/30 text-xs font-mono text-earth-gold break-all flex items-center justify-between gap-2">
                  <span className="truncate select-all">{getCleanShareUrl(currentTrack, selectedFormat)}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                {/* Primary Action: Copy link to clipboard */}
                <button
                  type="button"
                  onClick={() => {
                    const cleanUrl = getCleanShareUrl(currentTrack, selectedFormat);
                    copyToClipboard(cleanUrl);
                    setCopiedLinkState(true);
                    setTimeout(() => setCopiedLinkState(false), 2500);
                  }}
                  className="w-full py-3 px-4 bg-earth-gold hover:bg-amber-400 text-black font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg active:scale-95 cursor-pointer"
                >
                  {copiedLinkState ? (
                    <>
                      <Check className="w-4 h-4 text-black" />
                      <span>{shareT.shareModal.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-black" />
                      <span>{shareT.shareModal.copyLink}</span>
                    </>
                  )}
                </button>

                {/* Direct WhatsApp Share Button */}
                {(() => {
                  const isXmas = isChristmasAlbumTrack(currentTrack);
                  const shareUrl = getCleanShareUrl(currentTrack, selectedFormat);
                  const isNlShare = isXmas ? christmasGeoLang === 'nl' : musicLang === 'nl';
                  const waText = isNlShare
                    ? `Luister naar "${currentTrack.title}" (${currentTrack.album || 'SoundTrack'}):\n${shareUrl}`
                    : `Listen to "${currentTrack.title}" (${currentTrack.album || 'SoundTrack'}):\n${shareUrl}`;
                  return (
                    <a
                      href={`https://api.whatsapp.com/send?text=${encodeURIComponent(waText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-2.5 px-4 bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] border border-[#25D366]/40 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm active:scale-95"
                    >
                      <MessageCircle className="w-4 h-4 fill-current" />
                      <span>{shareT.shareModal.whatsappShare}</span>
                    </a>
                  );
                })()}

                {/* Native Share Sheet if available */}
                {navigator.share && (
                  <button
                    type="button"
                    onClick={() => {
                      const cleanUrl = getCleanShareUrl(currentTrack, selectedFormat);
                      const isXmas = isChristmasAlbumTrack(currentTrack);
                      const isNlShare = isXmas ? christmasGeoLang === 'nl' : musicLang === 'nl';
                      const shareData = {
                        title: `${currentTrack.title} — ${currentTrack.album || 'SoundTrack'}`,
                        text: isNlShare
                          ? `Luister naar "${currentTrack.title}" (${currentTrack.album || 'SoundTrack'})`
                          : `Listen to "${currentTrack.title}" (${currentTrack.album || 'SoundTrack'})`,
                        url: cleanUrl,
                      };
                      if (navigator.canShare && navigator.canShare(shareData)) {
                        navigator.share(shareData).catch((err) => {
                          if (err.name !== 'AbortError') {
                            copyToClipboard(cleanUrl);
                          }
                        });
                      } else {
                        copyToClipboard(cleanUrl);
                      }
                    }}
                    className="w-full py-2.5 px-4 bg-white/10 hover:bg-white/20 text-white font-medium text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer border border-white/15"
                  >
                    <Share2 className="w-4 h-4 text-earth-gold" />
                    <span>{shareT.shareModal.nativeShare}</span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>
          );
        })()}

        {/* Share Album Modal Overlay */}
        {sharingAlbum && (() => {
          const isXmasAlb = (sharingAlbum.title || '').toLowerCase().includes('echoes of christmas');
          const albLang = isXmasAlb ? christmasGeoLang : musicLang;
          const albT = musicTranslations[albLang];
          const albTracks = tracks.filter(tr => (tr.album || 'Muzikale Krabbels').toLowerCase() === sharingAlbum.title.toLowerCase());
          const albCover = getAlbumCover(sharingAlbum, albTracks);
          const albShareUrl = getAlbumShareUrl(sharingAlbum);
          const isNlAlb = albLang === 'nl';
          const waAlbText = isNlAlb
            ? `Luister naar het album "${sharingAlbum.title}":\n${albShareUrl}`
            : `Listen to the album "${sharingAlbum.title}":\n${albShareUrl}`;

          return (
          <div
            className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
            onClick={() => setSharingAlbum(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="bg-[#1a1714] border border-earth-gold/40 rounded-3xl p-5 sm:p-6 max-w-sm w-full text-white shadow-[0_0_50px_rgba(0,0,0,0.9)] relative space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-full bg-earth-gold/20 text-earth-gold">
                    <Share2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-serif font-bold text-white leading-tight">
                      {isNlAlb ? 'Deel Album' : 'Share Album'}
                    </h3>
                    <p className="text-[11px] text-white/60">{albT.shareModal.subtitle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSharingAlbum(null)}
                  className="p-1.5 rounded-full hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {currentTrack && (
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/50 border border-white/10">
                  <button
                    type="button"
                    className="py-2 px-2.5 rounded-lg text-xs font-bold bg-earth-gold text-black cursor-default flex items-center justify-center gap-1.5"
                  >
                    <Disc3 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isNlAlb ? 'Heel album delen' : 'Share full album'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSharingAlbum(null);
                      setCopiedLinkState(false);
                      setShowShareModal(true);
                    }}
                    className="py-2 px-2.5 rounded-lg text-xs font-bold text-white/80 hover:text-white hover:bg-white/10 transition-all cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <MusicIcon className="w-3.5 h-3.5 shrink-0 text-earth-gold" />
                    <span className="truncate">{isNlAlb ? 'Alleen huidig nummer' : 'Current track only'}</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3 p-3 rounded-2xl bg-white/5 border border-white/10">
                <div className="w-12 h-12 rounded-xl overflow-hidden shrink-0 bg-black/50 border border-white/10">
                  <img
                    src={albCover}
                    alt={sharingAlbum.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-bold text-earth-gold uppercase tracking-wider truncate">
                    {albTracks.length} {isNlAlb ? 'nummers' : 'tracks'}
                  </div>
                  <div className="text-sm font-semibold text-white truncate">
                    {sharingAlbum.title}
                  </div>
                  {!isXmasAlb && (
                    <div className="text-[11px] text-white/60 truncate mt-0.5">
                      {sharingAlbum.artist || 'Paul van Geenen'}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-white/70 uppercase tracking-wider block">
                  {albT.shareModal.linkLabel}:
                </label>
                <div className="p-3 rounded-xl bg-black/70 border border-earth-gold/30 text-xs font-mono text-earth-gold break-all flex items-center justify-between gap-2">
                  <span className="truncate select-all">{albShareUrl}</span>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    copyToClipboard(albShareUrl);
                    setCopiedLinkState(true);
                    setTimeout(() => setCopiedLinkState(false), 2500);
                  }}
                  className="w-full py-3 px-4 bg-earth-gold hover:bg-amber-400 text-black font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg active:scale-95 cursor-pointer"
                >
                  {copiedLinkState ? (
                    <>
                      <Check className="w-4 h-4 text-black" />
                      <span>{albT.shareModal.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-black" />
                      <span>{albT.shareModal.copyLink}</span>
                    </>
                  )}
                </button>

                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(waAlbText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] border border-[#25D366]/40 font-bold text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm active:scale-95"
                >
                  <MessageCircle className="w-4 h-4 fill-current" />
                  <span>{albT.shareModal.whatsappShare}</span>
                </a>

                {navigator.share && (
                  <button
                    type="button"
                    onClick={() => {
                      const shareData = {
                        title: sharingAlbum.title,
                        text: isNlAlb ? `Luister naar "${sharingAlbum.title}"` : `Listen to "${sharingAlbum.title}"`,
                        url: albShareUrl,
                      };
                      if (navigator.canShare && navigator.canShare(shareData)) {
                        navigator.share(shareData).catch((err) => {
                          if (err.name !== 'AbortError') copyToClipboard(albShareUrl);
                        });
                      } else {
                        copyToClipboard(albShareUrl);
                      }
                    }}
                    className="w-full py-2.5 px-4 bg-white/10 hover:bg-white/20 text-white font-medium text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer border border-white/15"
                  >
                    <Share2 className="w-4 h-4 text-earth-gold" />
                    <span>{albT.shareModal.nativeShare}</span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>
          );
        })()}
      </AnimatePresence>

      {/* Equalizer & Klankprofiel Modal (Met cookies & realtime Web Audio API spectrum) */}
      <EqualizerModal
        isOpen={showEqualizerModal}
        onClose={() => {
          setShowEqualizerModal(false);
          setEqualizerPrefs(getEqualizerPreferences());
        }}
        isPlaying={isPlaying}
        lang={musicLang}
      />

      {/* Boekcode / GUID Invoeren Modal (24-uurs of Onbeperkte Vrijgave & Toggle-to-Lock) */}
      <AnimatePresence>
        {showGuidModal && (
          <div
            className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-black/85 backdrop-blur-md"
            onClick={() => setShowGuidModal(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 15 }}
              transition={{ duration: 0.2 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#181512] border border-earth-gold/40 rounded-3xl p-5 sm:p-6 max-w-md w-full shadow-[0_25px_70px_rgba(0,0,0,0.95)] text-earth-light space-y-4"
            >
              {(() => {
                const targetAlbum =
                  albums.find(a => a.title.toLowerCase() === (selectedAlbum || '').toLowerCase()) ||
                  albums[0] ||
                  null;
                const is24hActive = isBook24hGuidActive(targetAlbum);
                const rem24hMs = getBook24hGuidRemainingMs(targetAlbum);
                const remHours = Math.floor(rem24hMs / (60 * 60 * 1000));
                const remMins = Math.floor((rem24hMs % (60 * 60 * 1000)) / (60 * 1000));
                const isUnlimActive = isBookUnlimitedGuidActive(targetAlbum);

                const handleSubmitGuid = (e: React.FormEvent) => {
                  e.preventDefault();
                  if (!guidCodeInput.trim()) return;

                  const candidateAlbums = targetAlbum ? [targetAlbum, ...albums.filter(a => a.id !== targetAlbum.id)] : albums;
                  const result = applyBookGuidCode(guidCodeInput, candidateAlbums);

                  if (result.action === 'unlocked_24h' || result.action === 'unlocked_unlimited') {
                    if (result.albumTitle) setSelectedAlbum(result.albumTitle);
                    setUnlockedRevision(r => r + 1);
                    setGuidFeedback({ status: 'success', message: result.message });
                    setGuidCodeInput('');
                  } else if (result.action === 'relocked') {
                    if (result.albumTitle) setSelectedAlbum(result.albumTitle);
                    setUnlockedRevision(r => r + 1);
                    setGuidFeedback({ status: 'relocked', message: result.message });
                    setGuidCodeInput('');
                  } else {
                    playLockRattleSound();
                    setGuidFeedback({ status: 'error', message: result.message });
                  }
                };

                return (
                  <>
                    <div className="flex items-center justify-between border-b border-white/10 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-earth-gold/15 text-earth-gold border border-earth-gold/30">
                          <KeyRound className="w-5 h-5" />
                        </div>
                        <div>
                          <h3 className="text-base font-serif font-bold text-white">
                            SoundTrack Vrijgavecode (GUID)
                          </h3>
                          <p className="text-[11px] text-earth-light/60">
                            Boek: <strong className="text-earth-gold">{targetAlbum?.title || selectedAlbum || 'Boek'}</strong>
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowGuidModal(false)}
                        className="p-1.5 rounded-full hover:bg-white/10 text-earth-light/60 hover:text-white transition-colors cursor-pointer"
                      >
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    {/* Current Status Indicator */}
                    {(isUnlimActive || is24hActive) && (
                      <div
                        className={`p-3 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
                          isUnlimActive
                            ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <LockOpen className="w-4 h-4 shrink-0" />
                          <span>
                            {isUnlimActive
                              ? 'Onbeperkte vrijgave is actief (voer dezelfde code nogmaals in om weer op slot te zetten).'
                              : `24-uurs vrijgave actief (nog ${remHours}u ${remMins}m geldig).`}
                          </span>
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleSubmitGuid} className="space-y-3">
                      <div>
                        <label className="text-[11px] font-bold uppercase tracking-wider text-earth-light/70 block mb-1.5">
                          Voer uw GUID / Vrijgavecode in:
                        </label>
                        <input
                          type="text"
                          value={guidCodeInput}
                          onChange={(e) => setGuidCodeInput(e.target.value.toUpperCase())}
                          placeholder="Bijv. A1B2C3D4-E5F6-4789-ABCD-1234567890AB"
                          className="w-full bg-black/60 border border-earth-gold/40 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-mono text-earth-gold placeholder:text-white/25 focus:outline-none focus:border-earth-gold uppercase"
                          autoFocus
                        />
                      </div>

                      {guidFeedback && (
                        <div
                          className={`p-3 rounded-xl border text-xs leading-relaxed ${
                            guidFeedback.status === 'success'
                              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              : guidFeedback.status === 'relocked'
                              ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                              : 'bg-red-500/15 border-red-500/35 text-red-300'
                          }`}
                        >
                          {guidFeedback.message}
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowGuidModal(false)}
                          className="flex-1 py-2.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-all cursor-pointer"
                        >
                          Sluiten
                        </button>
                        <button
                          type="submit"
                          className="flex-1 py-2.5 px-4 rounded-xl bg-earth-gold hover:bg-amber-400 text-black text-xs font-bold transition-all shadow-lg cursor-pointer"
                        >
                          Code Toepassen
                        </button>
                      </div>
                    </form>
                  </>
                );
              })()}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {visitorPreviewBannerOpen && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[260] pointer-events-auto max-w-[94vw]">
          <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-amber-500/95 text-black text-xs font-bold shadow-[0_8px_28px_rgba(0,0,0,0.75)] border border-white/40">
            <span>👁️ Bezoekersweergave — zo ziet &amp; hoort een nieuwe bezoeker jouw link</span>
            <button
              type="button"
              onClick={() => setVisitorPreviewBannerOpen(false)}
              className="p-0.5 rounded-full hover:bg-black/15 transition-colors cursor-pointer"
              title="Melding verbergen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
