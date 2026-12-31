import React, { useState, useEffect, useMemo } from 'react';
import {
  Share2,
  Disc3,
  Music,
  Play,
  Film,
  Images,
  Lock,
  LockOpen,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Copy,
  Check,
  ExternalLink,
  RefreshCw,
  KeyRound,
  Subtitles,
  Repeat,
  BookOpen,
  MessageCircle,
  Sparkles,
  Volume2,
  Download,
  Image as ImageIcon,
  Wand2
} from 'lucide-react';
import { GoogleGenAI } from '@google/genai';
import { fetchLogboekWithCover } from '../lib/logboek';
import { getSavedGeminiTtsKey, saveGeminiTtsKey } from '../lib/logboekTts';
import { cn } from '../lib/utils';
import {
  isAlbumLocksEnabled,
  isTrackAlwaysUnlocked,
  generateBookGuid,
  playLockUnlockSound
} from '../lib/trackLocks';

interface DetectedMedia {
  actualFolder?: string;
  mp3?: string | null;
  mp3Exists?: boolean;
  coverExists?: boolean;
  hasSlideshow?: boolean;
  introWav?: string | null;
  outroWav?: string | null;
  audiobook?: string | null;
  reflection?: string | null;
  videoMov?: string | null;
  videoPortrait?: string | null;
  videoLandscape?: string | null;
  coverJpg?: string | null;
  portraitJpg?: string | null;
  landscapeJpg?: string | null;
  thumbnailJpg?: string | null;
  subtitles?: Record<string, string>;
}

interface StudioAlbum {
  id: number;
  title: string;
  artist?: string;
  description?: string;
  order_num?: number;
  cover?: string;
  resolved_cover?: string;
  cover_exists?: boolean;
  locks_enabled?: number | boolean;
  admin_locks_enabled?: number | boolean;
  is_hidden?: number | boolean;
  guid_24h?: string | null;
  guid_unlimited?: string | null;
  free_track_1?: string | null;
  free_track_2?: string | null;
}

interface StudioTrack {
  id: number;
  album_id: number;
  track_order: number;
  title: string;
  foldername: string;
  always_unlocked?: number | boolean;
  is_hidden?: number | boolean;
  media_detected?: DetectedMedia;
}

type ShareScope = 'full_album' | 'album_from_track' | 'single_track';
type AfterPlayMode = 'album_loop' | 'album_once' | 'single_once' | 'single_repeat';
type MediaPreference = 'video_preferred' | 'audio_only' | 'audiobook' | 'reflection';
type SubtitlePreference = 'auto' | 'nl' | 'en' | 'off';
type AccessPassMode = 'none' | 'guid_24h' | 'guid_unlimited';

interface ValidationAction {
  id: string;
  label: string;
  variant: 'primary' | 'secondary';
  onClick: () => Promise<void> | void;
}

interface ValidationFinding {
  id: string;
  severity: 'blocker' | 'warning' | 'ok';
  title: string;
  explanation: string;
  actions?: ValidationAction[];
}

// Identical YouTube-style share code encoder as Music.tsx & og_render.php
const SHARE_SALT = 0x7a3c9b14;
const formatToCode: Record<string, number> = { mp3: 0, audiobook: 1, reflection: 2, video: 3 };

function encodeTrackShareCode(trackId: string, format: 'mp3' | 'audiobook' | 'reflection' | 'video'): string {
  const fmtCode = formatToCode[format] ?? 0;
  const raw = `${trackId}~${fmtCode}`;
  let encoded = '';
  for (let i = 0; i < raw.length; i++) {
    const charCode = raw.charCodeAt(i);
    const mask = ((i + 1) * 37 + (SHARE_SALT >> (i % 8))) & 0xff;
    encoded += String.fromCharCode(charCode ^ mask);
  }
  return btoa(encoded).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const isRowHidden = (val?: number | boolean | string | null): boolean =>
  val === true || val === 1 || val === '1';

const trackHasVideo = (t?: StudioTrack | null): boolean => {
  const m = t?.media_detected;
  return Boolean(m?.videoMov || m?.videoPortrait || m?.videoLandscape);
};

const trackHasSubtitles = (t?: StudioTrack | null): boolean => {
  const subs = t?.media_detected?.subtitles;
  return Boolean(subs && Object.keys(subs).length > 0);
};

export function ShareLinkStudio() {
  const [apiUrl] = useState<string>(() => localStorage.getItem('transip_music_api_url') || '/api/music_database.php');
  const [apiKey] = useState<string>(() => localStorage.getItem('transip_music_api_key') || 'music-secret-key-paul-2026');

  const [loading, setLoading] = useState<boolean>(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [albums, setAlbums] = useState<StudioAlbum[]>([]);
  const [tracks, setTracks] = useState<StudioTrack[]>([]);

  // Configurator form state
  const [selectedAlbumId, setSelectedAlbumId] = useState<number | null>(null);
  const [scope, setScope] = useState<ShareScope>('full_album');
  const [selectedTrackId, setSelectedTrackId] = useState<number | null>(null);
  const [afterPlay, setAfterPlay] = useState<AfterPlayMode>('album_loop');
  const [mediaPref, setMediaPref] = useState<MediaPreference>('video_preferred');
  const [subtitlePref, setSubtitlePref] = useState<SubtitlePreference>('auto');
  const [accessPass, setAccessPass] = useState<AccessPassMode>('none');
  const [ogCardMode, setOgCardMode] = useState<'album' | 'track'>('album');

  // Whether the user has clicked "Controleer & maak deellink" for the current selection
  const [hasSubmitted, setHasSubmitted] = useState<boolean>(false);
  const [acknowledgedNoVideoWarning, setAcknowledgedNoVideoWarning] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [copiedCover, setCopiedCover] = useState<boolean>(false);
  const [coverCopyError, setCoverCopyError] = useState<string | null>(null);
  const [fbTextVariant, setFbTextVariant] = useState<number>(0);
  const [fbPostText, setFbPostText] = useState<string>('');
  const [copiedFbText, setCopiedFbText] = useState<boolean>(false);
  const [generatingAiFbText, setGeneratingAiFbText] = useState<boolean>(false);
  const [geminiKey, setGeminiKey] = useState<string>(() => getSavedGeminiTtsKey());

  const fetchBridge = async (action: string, method: string = 'GET', body?: any): Promise<any> => {
    const urlsToTry = [apiUrl, '/api/music_database.php', 'https://paulvangeenen.nl/api/music_database.php'];
    let lastError: Error | null = null;

    for (const candidate of urlsToTry) {
      try {
        const cleanUrl = candidate.startsWith('http') ? candidate : `${window.location.origin}${candidate}`;
        const urlObj = new URL(cleanUrl);
        urlObj.searchParams.set('action', action);

        const options: RequestInit = {
          method,
          headers: {
            'Content-Type': 'application/json',
            'X-API-Key': apiKey
          }
        };
        if (body && (method === 'POST' || method === 'PUT')) {
          options.body = JSON.stringify(body);
        }

        const res = await fetch(urlObj.toString(), options);
        const text = await res.text();
        let data: any = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {}

        if (data && (data.success !== undefined || data.albums !== undefined)) {
          return data;
        }
      } catch (err: any) {
        lastError = err;
      }
    }
    throw lastError || new Error('Kon geen verbinding maken met de muziek-database op TransIP.');
  };

  const loadStudioData = async (preserveSelection = true) => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetchBridge('get_admin_data');
      if (res && res.success) {
        const loadedAlbums: StudioAlbum[] = Array.isArray(res.albums) ? res.albums : [];
        const loadedTracks: StudioTrack[] = Array.isArray(res.tracks) ? res.tracks : [];
        setAlbums(loadedAlbums);
        setTracks(loadedTracks);

        if (loadedAlbums.length > 0) {
          const defaultAlb =
            preserveSelection && selectedAlbumId && loadedAlbums.some(a => Number(a.id) === Number(selectedAlbumId))
              ? loadedAlbums.find(a => Number(a.id) === Number(selectedAlbumId))!
              : loadedAlbums[loadedAlbums.length - 1]; // Standaard het nieuwste album selecteren
          setSelectedAlbumId(Number(defaultAlb.id));

          const albTracks = loadedTracks
            .filter(t => Number(t.album_id) === Number(defaultAlb.id))
            .sort((a, b) => Number(a.track_order) - Number(b.track_order) || Number(a.id) - Number(b.id));

          if (albTracks.length > 0) {
            const keepTrack =
              preserveSelection && selectedTrackId && albTracks.some(t => Number(t.id) === Number(selectedTrackId));
            if (!keepTrack) {
              setSelectedTrackId(Number(albTracks[0].id));
            }
          } else {
            setSelectedTrackId(null);
          }
        }
      } else {
        setErrorMessage(res?.error || 'Kon albums en nummers niet laden.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Netwerkfout bij ophalen van muziekcatalogus.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudioData(false);
  }, []);

  const selectedAlbum = useMemo(
    () => albums.find(a => Number(a.id) === Number(selectedAlbumId)) || albums[0] || null,
    [albums, selectedAlbumId]
  );

  const albumTracks = useMemo(() => {
    if (!selectedAlbum) return [];
    return tracks
      .filter(t => Number(t.album_id) === Number(selectedAlbum.id))
      .sort((a, b) => Number(a.track_order) - Number(b.track_order) || Number(a.id) - Number(b.id));
  }, [tracks, selectedAlbum]);

  useEffect(() => {
    if (albumTracks.length > 0 && !albumTracks.some(t => Number(t.id) === Number(selectedTrackId))) {
      setSelectedTrackId(Number(albumTracks[0].id));
    }
  }, [albumTracks, selectedTrackId]);

  const selectedTrack = useMemo(
    () => albumTracks.find(t => Number(t.id) === Number(selectedTrackId)) || albumTracks[0] || null,
    [albumTracks, selectedTrackId]
  );

  // Keep afterPlay & mediaPref coherent when switching between album mode and single track mode
  const handleSelectScope = (nextScope: ShareScope) => {
    setScope(nextScope);
    setAcknowledgedNoVideoWarning(false);
    if (nextScope === 'single_track') {
      if (afterPlay === 'album_loop' || afterPlay === 'album_once') {
        setAfterPlay('single_once');
      }
      setOgCardMode('track');
    } else {
      if (afterPlay === 'single_once' || afterPlay === 'single_repeat') {
        setAfterPlay('album_loop');
      }
      if (mediaPref === 'audiobook' || mediaPref === 'reflection') {
        setMediaPref('video_preferred');
      }
      if (nextScope === 'full_album') {
        setOgCardMode('album');
      }
    }
  };

  const showTempBanner = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      setStatusBanner(prev => (prev === msg ? null : prev));
    }, 5000);
  };

  // ============================================================================
  // 1-CLICK DATABASE RESOLVERS
  // ============================================================================
  const handleUnlockWholeAlbum = async () => {
    if (!selectedAlbum) return;
    setBusyAction('unlock_album');
    try {
      const res = await fetchBridge('save_book_lock_settings', 'POST', {
        album_id: selectedAlbum.id,
        locks_enabled: 0
      });
      if (res?.success) {
        playLockUnlockSound();
        setAccessPass('none');
        showTempBanner(`✓ Album "${selectedAlbum.title}" is van het slot gehaald voor alle bezoekers!`);
        await loadStudioData(true);
      } else {
        setErrorMessage(res?.error || 'Kon het album niet ontgrendelen.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Fout bij ontgrendelen van album.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleUnlockSingleTrack = async (track: StudioTrack) => {
    setBusyAction(`unlock_track_${track.id}`);
    try {
      const res = await fetchBridge('toggle_track_always_unlocked', 'POST', {
        track_id: track.id,
        always_unlocked: 1
      });
      if (res?.success) {
        playLockUnlockSound();
        showTempBanner(`✓ Nummer "${track.title}" staat nu op 'Nooit op slot' voor alle bezoekers!`);
        await loadStudioData(true);
      } else {
        setErrorMessage(res?.error || 'Kon nummer niet vrijgeven.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Fout bij vrijgeven van nummer.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAttachAccessPass = async (passType: 'guid_24h' | 'guid_unlimited') => {
    if (!selectedAlbum) return;
    setBusyAction(passType);
    try {
      let existingGuid =
        passType === 'guid_24h'
          ? (selectedAlbum.guid_24h || '').trim()
          : (selectedAlbum.guid_unlimited || '').trim();

      if (!existingGuid) {
        existingGuid = generateBookGuid();
        const payload: Record<string, any> = { album_id: selectedAlbum.id };
        payload[passType] = existingGuid;
        const res = await fetchBridge('save_book_lock_settings', 'POST', payload);
        if (!res?.success) {
          setErrorMessage(res?.error || 'Kon luisterpas-code niet opslaan in de database.');
          setBusyAction(null);
          return;
        }
        await loadStudioData(true);
      }
      playLockUnlockSound();
      setAccessPass(passType);
      showTempBanner(
        passType === 'guid_24h'
          ? '✓ 24-uurs luisterpas is aangemaakt en aan deze deellink gekoppeld (het boek blijft voor anderen op slot).'
          : '✓ Onbeperkte luisterpas is aangemaakt en aan deze deellink gekoppeld (het boek blijft voor anderen op slot).'
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Fout bij aanmaken van luisterpas.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleMakeVisible = async (unhideAlbum: boolean, hiddenTrackIds: number[]) => {
    if (!selectedAlbum) return;
    setBusyAction('make_visible');
    try {
      const res = await fetchBridge('batch_make_visible', 'POST', {
        album_id: selectedAlbum.id,
        unhide_album: unhideAlbum,
        track_ids: hiddenTrackIds
      });
      if (res?.success) {
        showTempBanner('✓ Zichtbaarheid direct bijgewerkt: bezoekers kunnen alles nu zien en afspelen!');
        await loadStudioData(true);
      } else {
        setErrorMessage(res?.error || 'Kon zichtbaarheid niet bijwerken.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Fout bij zichtbaar maken.');
    } finally {
      setBusyAction(null);
    }
  };

  // ============================================================================
  // LIVE VALIDATION & CONFLICT ENGINE
  // ============================================================================
  const analysis = useMemo(() => {
    if (!selectedAlbum) {
      return {
        findings: [] as ValidationFinding[],
        hasBlockers: true,
        shareUrl: '',
        visitorPreviewUrl: '',
        ogTitle: '',
        ogDescription: '',
        ogCover: '',
        experienceBullets: [] as string[],
        albumVideoCount: 0,
        unlockedCountForVisitor: 0,
        visibleTracksForVisitor: [] as StudioTrack[]
      };
    }

    const findings: ValidationFinding[] = [];
    const albumIsHidden = isRowHidden(selectedAlbum.is_hidden);
    const albumLocksOn = isAlbumLocksEnabled(selectedAlbum);

    const visibleAlbumTracks = albumTracks.filter(t => !isRowHidden(t.is_hidden));
    const hiddenAlbumTracks = albumTracks.filter(t => isRowHidden(t.is_hidden));

    const isTrackFreeForStranger = (t: StudioTrack) => {
      if (!albumLocksOn) return true;
      if (accessPass === 'guid_24h' && (selectedAlbum.guid_24h || '').trim() !== '') return true;
      if (accessPass === 'guid_unlimited' && (selectedAlbum.guid_unlimited || '').trim() !== '') return true;
      return isTrackAlwaysUnlocked(
        {
          id: String(t.id),
          title: t.title,
          folderName: t.foldername,
          always_unlocked: t.always_unlocked
        },
        selectedAlbum
      );
    };

    const unlockedVisibleTracks = visibleAlbumTracks.filter(isTrackFreeForStranger);
    const lockedVisibleTracks = visibleAlbumTracks.filter(t => !isTrackFreeForStranger(t));
    const albumVideoTracks = visibleAlbumTracks.filter(trackHasVideo);

    // 0. Check if album has tracks at all
    if (albumTracks.length === 0) {
      findings.push({
        id: 'empty_album',
        severity: 'blocker',
        title: 'Dit album bevat nog geen nummers',
        explanation: `Er zijn in de Muziek Database nog geen nummers gekoppeld aan "${selectedAlbum.title}". Voeg eerst nummers toe voordat je een link maakt.`
      });
    }

    // 1. VISIBILITY CHECK (Album or Track hidden)
    if (scope === 'single_track' && selectedTrack) {
      const isChristmas = selectedAlbum.title.toLowerCase().includes('echoes of christmas');
      const trackHidden = isRowHidden(selectedTrack.is_hidden);
      if (trackHidden || (albumIsHidden && !isChristmas)) {
        findings.push({
          id: 'hidden_single',
          severity: 'blocker',
          title: trackHidden
            ? `Het gekozen nummer "${selectedTrack.title}" staat op Verborgen`
            : `Het album "${selectedAlbum.title}" staat op Verborgen`,
          explanation:
            'Jij ziet verborgen albums en nummers wel omdat je ingelogd bent als beheerder, maar voor een gewone bezoeker bestaat dit nummer niet en speelt er niets af.',
          actions: [
            {
              id: 'fix_hidden_single',
              label: trackHidden && albumIsHidden
                ? 'Maak album én dit nummer zichtbaar voor bezoekers'
                : trackHidden
                  ? `Maak "${selectedTrack.title}" zichtbaar voor bezoekers`
                  : `Maak album "${selectedAlbum.title}" zichtbaar voor bezoekers`,
              variant: 'primary',
              onClick: () => handleMakeVisible(albumIsHidden, trackHidden ? [selectedTrack.id] : [])
            }
          ]
        });
      }
    } else {
      // Full album or album_from_track
      const startTrackHidden = scope === 'album_from_track' && selectedTrack && isRowHidden(selectedTrack.is_hidden);
      if (albumIsHidden || visibleAlbumTracks.length === 0 || startTrackHidden) {
        findings.push({
          id: 'hidden_album',
          severity: 'blocker',
          title: albumIsHidden
            ? `Het album "${selectedAlbum.title}" staat op Verborgen voor bezoekers`
            : startTrackHidden
              ? `Je gekozen startnummer "${selectedTrack?.title}" staat op Verborgen`
              : 'Alle nummers in dit album staan op Verborgen',
          explanation:
            'Als beheerder zie jij dit album gewoon staan, maar bezoekers op Facebook of WhatsApp krijgen een leeg resultaat te zien.',
          actions: [
            {
              id: 'fix_hidden_album',
              label:
                hiddenAlbumTracks.length > 0
                  ? `Maak album & alle ${hiddenAlbumTracks.length} verborgen nummers zichtbaar`
                  : `Maak album "${selectedAlbum.title}" direct zichtbaar`,
              variant: 'primary',
              onClick: () => handleMakeVisible(albumIsHidden, hiddenAlbumTracks.map(t => t.id))
            }
          ]
        });
      } else if (hiddenAlbumTracks.length > 0) {
        findings.push({
          id: 'some_tracks_hidden',
          severity: 'warning',
          title: `${hiddenAlbumTracks.length} van de ${albumTracks.length} nummers staan op Verborgen`,
          explanation: `Verborgen nummers (${hiddenAlbumTracks.map(t => `"${t.title}"`).join(', ')}) worden voor bezoekers overgeslagen. Alleen de ${visibleAlbumTracks.length} zichtbare nummers worden afgespeeld.`,
          actions: [
            {
              id: 'unhide_remaining_tracks',
              label: `Maak ook deze ${hiddenAlbumTracks.length} nummers zichtbaar`,
              variant: 'secondary',
              onClick: () => handleMakeVisible(false, hiddenAlbumTracks.map(t => t.id))
            }
          ]
        });
      }
    }

    // 2. LOCKS CHECK
    if (scope === 'full_album' || scope === 'album_from_track') {
      if (lockedVisibleTracks.length > 0) {
        const freeCount = unlockedVisibleTracks.length;
        const totalVis = visibleAlbumTracks.length;
        const startTrackLocked =
          scope === 'album_from_track' && selectedTrack ? !isTrackFreeForStranger(selectedTrack) : false;

        findings.push({
          id: 'album_locked',
          severity: 'blocker',
          title: `Niet mogelijk zoals gevraagd: dit album staat op slot (${lockedVisibleTracks.length} van de ${totalVis} nummers vergrendeld)`,
          explanation:
            freeCount === 0
              ? `Alle ${totalVis} nummers van "${selectedAlbum.title}" zitten op slot voor bezoekers. Wie op de link klikt kan geen enkel nummer afspelen.`
              : startTrackLocked
                ? `Je wilt starten bij "${selectedTrack?.title}" en daarna het album afspelen, maar dat startnummer én ${lockedVisibleTracks.length - 1} andere nummers zitten op slot. Bezoekers horen nu maar ${freeCount} van de ${totalVis} nummers.`
                : `Je wilt het hele album delen, maar bezoekers horen nu maar ${freeCount} vrije nummers (${unlockedVisibleTracks.map(t => `"${t.title}"`).join(' & ')}) — de overige ${lockedVisibleTracks.length} nummers zitten achter een dicht slotje!`,
          actions: [
            {
              id: 'unlock_album_all',
              label: '🔓 Haal hele album van het slot (vrij voor iedereen)',
              variant: 'primary',
              onClick: handleUnlockWholeAlbum
            },
            {
              id: 'pass_24h',
              label: '🔑 Houd boek op slot, maar geef déze link 24 uur toegang',
              variant: 'secondary',
              onClick: () => handleAttachAccessPass('guid_24h')
            },
            {
              id: 'pass_unlimited',
              label: '♾️ Houd boek op slot, maar geef déze link onbeperkt toegang',
              variant: 'secondary',
              onClick: () => handleAttachAccessPass('guid_unlimited')
            }
          ]
        });
      }
    } else if (scope === 'single_track' && selectedTrack) {
      // Note: direct ?v=... single-track share links automatically unlock that 1 track on click in Music.tsx,
      // EXCEPT when the album has locks enabled, visitors trigger the 7.5s padlock ceremony unless track is marked always_unlocked!
      const isFree = isTrackFreeForStranger(selectedTrack);
      if (albumLocksOn && !isFree) {
        findings.push({
          id: 'single_track_locked_notice',
          severity: 'warning',
          title: `"${selectedTrack.title}" hoort bij een vergrendeld boek-album`,
          explanation:
            'Omdat dit album op slot staat, krijgt een bezoeker eerst de 7 seconden slot-open-animatie te zien en blijft de rest van het album op slot. Wil je dat dit nummer altijd direct en zonder slot-ceremonie vrij afspeelt?',
          actions: [
            {
              id: 'unlock_just_this_track',
              label: `🔓 Zet "${selectedTrack.title}" op 'Nooit op slot'`,
              variant: 'primary',
              onClick: () => handleUnlockSingleTrack(selectedTrack)
            },
            {
              id: 'unlock_entire_album_from_single',
              label: 'Haal het hele album van het slot',
              variant: 'secondary',
              onClick: handleUnlockWholeAlbum
            }
          ]
        });
      }
    }

    // 3. MEDIA / VIDEO / AUDIOBOOK / REFLECTION CHECK
    if (scope === 'single_track' && selectedTrack) {
      const m = selectedTrack.media_detected;
      if (mediaPref === 'audiobook' && !m?.audiobook) {
        findings.push({
          id: 'missing_audiobook',
          severity: 'blocker',
          title: `Geen luisterboek-bestand gevonden voor "${selectedTrack.title}"`,
          explanation: `In de map "/@music/${m?.actualFolder || selectedTrack.foldername}" staat geen bestand met "audiobook" of "audioboek" in de naam.`,
          actions: [
            {
              id: 'switch_to_music',
              label: 'Schakel naar Muziek / Video',
              variant: 'primary',
              onClick: () => setMediaPref('video_preferred')
            }
          ]
        });
      } else if (mediaPref === 'reflection' && !m?.reflection) {
        findings.push({
          id: 'missing_reflection',
          severity: 'blocker',
          title: `Geen reflectie-bestand gevonden voor "${selectedTrack.title}"`,
          explanation: `In de map "/@music/${m?.actualFolder || selectedTrack.foldername}" staat geen audiobestand met "reflectie" of "reflection" in de naam.`,
          actions: [
            {
              id: 'switch_to_music_from_refl',
              label: 'Schakel naar Muziek / Video',
              variant: 'primary',
              onClick: () => setMediaPref('video_preferred')
            }
          ]
        });
      } else if (mediaPref === 'video_preferred' && !trackHasVideo(selectedTrack) && !acknowledgedNoVideoWarning) {
        findings.push({
          id: 'single_no_video',
          severity: 'warning',
          title: `Geen video gevonden bij "${selectedTrack.title}"`,
          explanation: `Je hebt "Video tonen zodra aanwezig" gekozen, maar in de map "${m?.actualFolder || selectedTrack.foldername}" staat nog geen .mp4 of .mov video. De speler toont daarom automatisch de illustratie${m?.hasSlideshow ? ' & slideshow' : ''} met de muziek.`,
          actions: [
            {
              id: 'switch_single_audio_only',
              label: "Zet keuze op 'Alleen muziek + illustraties'",
              variant: 'primary',
              onClick: () => setMediaPref('audio_only')
            },
            {
              id: 'ack_single_no_video',
              label: 'Prima, gebruik illustratie als fallback',
              variant: 'secondary',
              onClick: () => setAcknowledgedNoVideoWarning(true)
            }
          ]
        });
      }
    } else {
      // Full album or album_from_track video check
      if (mediaPref === 'video_preferred' && visibleAlbumTracks.length > 0) {
        if (albumVideoTracks.length === 0 && !acknowledgedNoVideoWarning) {
          findings.push({
            id: 'album_zero_videos',
            severity: 'warning',
            title: `Geen video's aanwezig in "${selectedAlbum.title}" (0 van ${visibleAlbumTracks.length} nummers)`,
            explanation:
              'Je hebt "Video\'s tonen zodra aanwezig" aan staan, maar dit album bevat op de server alleen MP3/WAV-muziek en illustraties (geen .mp4 of .mov bestanden). Heb je wél filmpjes gemaakt, upload ze dan eerst naar de trackmappen — anders toont de speler netjes je illustraties.',
            actions: [
              {
                id: 'switch_album_audio_only',
                label: "Zet keuze op 'Alleen muziek + illustraties'",
                variant: 'primary',
                onClick: () => setMediaPref('audio_only')
              },
              {
                id: 'ack_album_no_video',
                label: 'Ik heb geen video\'s voor dit album (laat zo staan)',
                variant: 'secondary',
                onClick: () => setAcknowledgedNoVideoWarning(true)
              }
            ]
          });
        } else if (albumVideoTracks.length > 0 && albumVideoTracks.length < visibleAlbumTracks.length) {
          const withoutVid = visibleAlbumTracks.filter(t => !trackHasVideo(t));
          findings.push({
            id: 'album_partial_videos',
            severity: 'warning',
            title: `${albumVideoTracks.length} van de ${visibleAlbumTracks.length} nummers hebben een video`,
            explanation: `Bij ${albumVideoTracks.map(t => `"${t.title}"`).join(', ')} speelt automatisch de video. Bij ${withoutVid.map(t => `"${t.title}"`).join(', ')} schakelt de speler automatisch over op muziek + illustratie.`
          });
        }
      }
    }

    // 4. SUBTITLES CHECK
    if (subtitlePref === 'nl' || subtitlePref === 'en') {
      const targetTracks = scope === 'single_track' && selectedTrack ? [selectedTrack] : visibleAlbumTracks;
      const tracksWithSubs = targetTracks.filter(trackHasSubtitles);
      if (targetTracks.length > 0 && tracksWithSubs.length === 0) {
        findings.push({
          id: 'missing_subtitles',
          severity: 'warning',
          title: 'Geen ondertitelbestanden (.srt) gevonden',
          explanation: `Je hebt ondertiteling ingesteld op "${subtitlePref === 'nl' ? 'Altijd Nederlands' : 'Altijd Engels'}", maar er staan geen .srt-bestanden in de mappen van deze selectie.`,
          actions: [
            {
              id: 'reset_subs_auto',
              label: 'Zet ondertiteling op Automatisch',
              variant: 'secondary',
              onClick: () => setSubtitlePref('auto')
            }
          ]
        });
      }
    }

    // 5. PHYSICAL MP3 & SOCIAL COVER CHECK
    const targetCheckTracks = scope === 'single_track' && selectedTrack ? [selectedTrack] : visibleAlbumTracks;
    const missingMp3Tracks = targetCheckTracks.filter(
      t => t.media_detected && t.media_detected.mp3Exists === false && !trackHasVideo(t)
    );
    if (missingMp3Tracks.length > 0) {
      findings.push({
        id: 'missing_mp3_files',
        severity: 'blocker',
        title: `Audiobestand (.mp3) ontbreekt op de server bij ${missingMp3Tracks.length} nummer(s)`,
        explanation: `Controleer in Bestandsbeheer de mapnaam/bestandsnaam van: ${missingMp3Tracks.map(t => `"${t.title}" (map: ${t.foldername})`).join(', ')}.`
      });
    }

    if (selectedAlbum.cover_exists === false) {
      findings.push({
        id: 'missing_album_cover',
        severity: 'warning',
        title: 'Albumcover-afbeelding niet gevonden op de server',
        explanation: `Het pad "${selectedAlbum.resolved_cover || selectedAlbum.cover || '(leeg)'}" bestaat niet op de server. Stel in Muziek Database een geldige cover in zodat WhatsApp en Facebook een mooie afbeelding tonen.`
      });
    }

    const hasBlockers = findings.some(f => f.severity === 'blocker');

    // ==========================================================================
    // BUILD CLEAN, CANONICAL SHARE URL + VISITOR PREVIEW URL
    // ==========================================================================
    const baseOrigin = 'https://lionbooks.nl';
    const params = new URLSearchParams();

    let baseUrl = `${baseOrigin}/music`;
    if (scope === 'single_track' && selectedTrack) {
      const fmtForCode: 'mp3' | 'audiobook' | 'reflection' | 'video' =
        mediaPref === 'audiobook'
          ? 'audiobook'
          : mediaPref === 'reflection'
            ? 'reflection'
            : mediaPref === 'video_preferred' && trackHasVideo(selectedTrack)
              ? 'video'
              : 'mp3';
      const vCode = encodeTrackShareCode(String(selectedTrack.id), fmtForCode);
      params.set('v', vCode);
      if (mediaPref === 'audio_only' && trackHasVideo(selectedTrack)) {
        params.set('media', 'audio');
      }
      if (afterPlay === 'single_repeat') {
        params.set('play', 'repeat');
      }
    } else {
      // full_album or album_from_track -> schone URL zonder '?', '%20' of '&' zodat Facebook & socials hem altijd klikbaar maken
      const albumSlug = selectedAlbum.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || String(selectedAlbum.id);

      const pathSegs: string[] = ['album', albumSlug];
      if (scope === 'album_from_track' && selectedTrack) {
        pathSegs.push(`start-${selectedTrack.id}`);
      }
      if (afterPlay === 'album_once') {
        pathSegs.push('once');
      }
      if (mediaPref === 'audio_only') {
        pathSegs.push('audio');
      }
      if (subtitlePref !== 'auto') {
        pathSegs.push(`sub-${subtitlePref}`);
      }
      if (accessPass === 'guid_24h' && selectedAlbum.guid_24h) {
        pathSegs.push(`pass-${selectedAlbum.guid_24h.trim()}`);
      } else if (accessPass === 'guid_unlimited' && selectedAlbum.guid_unlimited) {
        pathSegs.push(`pass-${selectedAlbum.guid_unlimited.trim()}`);
      }

      const querySuffix =
        scope === 'album_from_track' && selectedTrack && ogCardMode === 'track' ? '?og=track' : '';
      const cleanPath = `/${pathSegs.join('/')}${querySuffix}`;
      const shareUrlBuilt = `${baseOrigin}${cleanPath}`;
      const localPreviewOrigin = typeof window !== 'undefined' ? window.location.origin : baseOrigin;
      const visitorPreviewBuilt = `${localPreviewOrigin}/${pathSegs.join('/')}${
        querySuffix ? `${querySuffix}&as_visitor=1` : '?as_visitor=1'
      }`;

      // Compute Social OG Card Preview (matches og_render.php logic)
      const showTrackOg = scope === 'album_from_track' && ogCardMode === 'track' && selectedTrack;
      const lowerAlb = selectedAlbum.title.toLowerCase();
      const lowerDesc = (selectedAlbum.description || '').toLowerCase();
      const isBookAlbum =
        lowerAlb.includes('echo') ||
        lowerAlb.includes('leeuw') ||
        lowerAlb.includes('geboorte') ||
        lowerAlb.includes('bestemming') ||
        lowerDesc.includes('boek') ||
        lowerDesc.includes('book');
      const artistName = (selectedAlbum.artist || '').trim() || (isBookAlbum ? 'Paul van Geenen' : 'ROAR');

      const ogTitle = showTrackOg
        ? `${selectedTrack!.title} — ${selectedAlbum.title}`
        : isBookAlbum
          ? `${selectedAlbum.title} — Album`
          : `${selectedAlbum.title} — ${artistName}`;
      const ogDescription = showTrackOg
        ? `Luister naar "${selectedTrack!.title}" uit ${selectedAlbum.title}`
        : (selectedAlbum.description || '').trim()
          ? (selectedAlbum.description || '').trim().slice(0, 180)
          : isBookAlbum
            ? `Luister naar het album "${selectedAlbum.title}"`
            : `Luister naar het album "${selectedAlbum.title}" van ${artistName}`;
      const ogCover = showTrackOg
        ? selectedTrack?.media_detected?.coverJpg ||
          selectedTrack?.media_detected?.portraitJpg ||
          selectedAlbum.resolved_cover ||
          selectedAlbum.cover ||
          '/images/lion-books-og.jpg'
        : selectedAlbum.resolved_cover || selectedAlbum.cover || '/images/lion-books-og.jpg';

      // Visitor experience summary bullets
      const bullets: string[] = [];
      bullets.push('Opent stil (zonder intro-tune) op de grote vierkante hoes met duidelijke startknop.');
      if (scope === 'album_from_track' && selectedTrack) {
        bullets.push(
          `Start direct bij nummer ${selectedTrack.track_order}: "${selectedTrack.title}" en speelt daarna de overige ${Math.max(0, unlockedVisibleTracks.length - 1)} vrije nummers van het album af.`
        );
      } else {
        bullets.push(
          `Speelt alle ${unlockedVisibleTracks.length} vrije nummers van "${selectedAlbum.title}" op volgorde achter elkaar af.`
        );
      }
      bullets.push(
        afterPlay === 'album_once'
          ? 'Stopt rustig op de hoes nadat het laatste nummer van het album is afgelopen.'
          : 'Herhaalt het album na het laatste nummer automatisch vanaf het begin.'
      );
      if (mediaPref === 'audio_only') {
        bullets.push('Toont uitsluitend de illustraties/slideshow bij de muziek (video\'s zijn uitgeschakeld).');
      } else if (albumVideoTracks.length > 0) {
        bullets.push(
          `Toont automatisch de video (staand op telefoon, liggend op laptop/tablet) bij de ${albumVideoTracks.length} nummers met video.`
        );
      } else {
        bullets.push('Toont de bijbehorende illustraties (en eventuele intro-/outro-WAVs) bij elk nummer.');
      }
      if (accessPass === 'guid_24h') {
        bullets.push('Ontgrendelt via de ingebakken pas automatisch voor 24 uur alle nummers voor ontvangers van deze link.');
      } else if (accessPass === 'guid_unlimited') {
        bullets.push('Ontgrendelt via de ingebakken pas onbeperkt alle nummers voor ontvangers van deze link.');
      }
      bullets.push('De adresbalk blijft op de albumlink staan (verandert nooit per ongeluk in een 1-nummer-link).');

      return {
        findings,
        hasBlockers,
        shareUrl: shareUrlBuilt,
        visitorPreviewUrl: visitorPreviewBuilt,
        ogTitle,
        ogDescription,
        ogCover,
        experienceBullets: bullets,
        albumVideoCount: albumVideoTracks.length,
        unlockedCountForVisitor: unlockedVisibleTracks.length,
        visibleTracksForVisitor: visibleAlbumTracks
      };
    }

    // Single-track branch URL finalization
    if (subtitlePref !== 'auto') {
      params.set('sub', subtitlePref);
    }
    if (accessPass === 'guid_24h' && selectedAlbum.guid_24h) {
      params.set('guid', selectedAlbum.guid_24h.trim());
    } else if (accessPass === 'guid_unlimited' && selectedAlbum.guid_unlimited) {
      params.set('guid', selectedAlbum.guid_unlimited.trim());
    }

    const qs = params.toString();
    const singleShareUrl = `${baseUrl}?${qs}`;
    const localPreviewOrigin = typeof window !== 'undefined' ? window.location.origin : baseOrigin;
    const previewParams = new URLSearchParams(params);
    previewParams.set('as_visitor', '1');
    const singleVisitorPreviewUrl = `${localPreviewOrigin}/music?${previewParams.toString()}`;

    const ogTitle = selectedTrack ? `${selectedTrack.title} — ${selectedAlbum.title}` : selectedAlbum.title;
    const ogDescription = selectedTrack
      ? `Luister naar "${selectedTrack.title}" uit ${selectedAlbum.title}`
      : `Luister naar "${selectedAlbum.title}"`;
    const ogCover =
      selectedTrack?.media_detected?.coverJpg ||
      selectedTrack?.media_detected?.portraitJpg ||
      selectedAlbum.resolved_cover ||
      selectedAlbum.cover ||
      '/images/lion-books-og.jpg';

    const bullets: string[] = [];
    if (selectedTrack) {
      bullets.push(`Opent direct op de cover van "${selectedTrack.title}" met 'Tik om te luisteren'.`);
      if (mediaPref === 'audiobook') {
        bullets.push('Speelt de Luisterboek-versie van dit nummer af.');
      } else if (mediaPref === 'reflection') {
        bullets.push('Speelt de Reflectie-versie van dit nummer af.');
      } else if (mediaPref === 'video_preferred' && trackHasVideo(selectedTrack)) {
        bullets.push('Speelt direct de video van dit nummer af (automatisch staand of liggend).');
      } else {
        bullets.push('Speelt het muzieknummer met bijbehorende illustratie/slideshow af.');
      }
      bullets.push(
        afterPlay === 'single_repeat'
          ? 'Blijft dit ene nummer herhalen.'
          : 'Speelt alléén dit ene nummer 1x af en stopt daarna rustig op de cover.'
      );
    }

    return {
      findings,
      hasBlockers,
      shareUrl: singleShareUrl,
      visitorPreviewUrl: singleVisitorPreviewUrl,
      ogTitle,
      ogDescription,
      ogCover,
      experienceBullets: bullets,
      albumVideoCount: albumVideoTracks.length,
      unlockedCountForVisitor: unlockedVisibleTracks.length,
      visibleTracksForVisitor: visibleAlbumTracks
    };
  }, [
    selectedAlbum,
    albumTracks,
    scope,
    selectedTrack,
    afterPlay,
    mediaPref,
    subtitlePref,
    accessPass,
    ogCardMode,
    acknowledgedNoVideoWarning
  ]);

  const handleCopyShareUrl = () => {
    if (!analysis.shareUrl) return;
    navigator.clipboard.writeText(analysis.shareUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2600);
  };

  useEffect(() => {
    if (geminiKey) return;
    fetchLogboekWithCover()
      .then((data) => {
        if (data?.geminiApiKey) {
          setGeminiKey(data.geminiApiKey);
          saveGeminiTtsKey(data.geminiApiKey);
        }
      })
      .catch(() => {});
  }, [geminiKey]);

  const buildCatchyFacebookVariants = (
    albumTitle: string,
    trackTitle: string | null,
    currentScope: ShareScope,
    currentMediaPref: MediaPreference
  ): string[] => {
    const isSingle = currentScope === 'single_track' && trackTitle;
    const isFromTrack = currentScope === 'album_from_track' && trackTitle;
    const subject = isSingle ? `"${trackTitle}"` : isFromTrack ? `"${trackTitle}" (${albumTitle})` : `"${albumTitle}"`;
    const isVideo = currentMediaPref === 'video_preferred';
    const isAudioBook = currentMediaPref === 'audiobook';
    const isReflection = currentMediaPref === 'reflection';

    if (isAudioBook && trackTitle) {
      return [
        `Soms zegt een verhaal meer als je het niet alleen leest, maar hoort. 🎧\n\nEen fragment uit ${subject} — luister even in stilte.\n\n👇 De directe luisterlink staat in de eerste reactie hieronder.`,
        `Even helemaal weg uit de drukte van de dag. ✨\n\nZet je koptelefoon op voor ${subject} en laat de woorden binnenkomen.\n\n💬 Link om direct te luisteren vind je in de comments!`
      ];
    }

    if (isReflection && trackTitle) {
      return [
        `Wat er écht achter ${subject} zit... 🎙️\n\nIk deelde een korte persoonlijke reflectie bij dit stuk. Benieuwd wat het bij jou oproept.\n\n👇 De link staat in de eerste reactie hieronder.`,
        `Achter elke noot zit een gedachte die je niet zomaar op papier zet. 💭\n\nLuister naar mijn reflectie bij ${subject}.\n\n💬 Directe link in de comments!`
      ];
    }

    if (isSingle && trackTitle) {
      return [
        `Sommige nummers schrijf je niet met je hoofd, maar met alles wat je ooit hebt gevoeld. 🎶🔥\n\nDit is "${trackTitle}" — van het album ${albumTitle}.${isVideo ? ' (Met bijbehorende video.)' : ''}\n\n👇 De directe link om te luisteren staat in de eerste reactie hieronder.`,
        `Zet het geluid even iets harder en neem drie minuten voor jezelf. 🎧✨\n\n"${trackTitle}" uit ${albumTitle} raakt een snaar die je niet zomaar uitlegt — je moet 'm horen.\n\n💬 Link naar het nummer staat in de comments!`,
        `Als één nummer vandaag bij je mag blijven hangen, laat het dan deze zijn. 🦁🎵\n\n"${trackTitle}" — ${albumTitle}.\nWat hoor jij erin?\n\n👇 Klikbare link in de eerste reactie hieronder.`,
        `Geen grote woorden vooraf. Gewoon luisteren en voelen wat "${trackTitle}" met je doet. 🖤🎶\n\n(Uit het album ${albumTitle})\n\n💬 De luisterlink staat hieronder in de reacties.`
      ];
    }

    return [
      `Een compleet verhaal in muziek — van het eerste akkoord tot de laatste stilte. 🎶✨\n\nLuister naar ${subject}${isVideo ? ' (inclusief video’s)' : ''}.\n\n👇 De directe luisterlink staat in de eerste reactie hieronder.`,
      `Sommige albums zet je niet op als achtergrondmuziek, maar omdat je even ergens anders wilt zijn. 🎧🔥\n\nOntdek ${subject}.\n\n💬 De link om direct te luisteren vind je in de comments!`
    ];
  };

  const facebookVariants = useMemo(() => {
    if (!selectedAlbum) return [];
    return buildCatchyFacebookVariants(
      selectedAlbum.title,
      selectedTrack?.title || null,
      scope,
      mediaPref
    );
  }, [selectedAlbum, selectedTrack, scope, mediaPref]);

  useEffect(() => {
    if (facebookVariants.length === 0) return;
    const idx = fbTextVariant % facebookVariants.length;
    setFbPostText(facebookVariants[idx]);
  }, [facebookVariants, fbTextVariant]);

  const handleNextFbVariant = () => {
    if (facebookVariants.length === 0) return;
    setFbTextVariant((prev) => (prev + 1) % facebookVariants.length);
  };

  const handleGenerateAiFbText = async () => {
    const key = geminiKey.trim();
    if (!key || !selectedAlbum) return;
    setGeneratingAiFbText(true);
    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const targetName =
        scope === 'single_track' && selectedTrack
          ? `het nummer "${selectedTrack.title}" van het album "${selectedAlbum.title}"`
          : scope === 'album_from_track' && selectedTrack
            ? `het album "${selectedAlbum.title}" (startend bij "${selectedTrack.title}")`
            : `het album "${selectedAlbum.title}"`;
      const prompt = `Schrijf 1 pakkende, prikkelende en authentieke Nederlandstalige Facebook-post voor Paul van Geenen over ${targetName}.
Regels:
- Maximaal 4 korte alinea's / regels, vlot leesbaar op Facebook, met hooguit 2-3 passende emoji's.
- Maak de lezer nieuwsgierig om te gaan luisteren zonder schreeuwerige clickbait.
- Zet géén URL in de tekst, maar sluit af met een korte verwijzing dat de luisterlink in de eerste reactie (comments) hieronder staat.
- Geef alleen de tekst zelf terug, zonder aanhalingstekens of uitleg.`;
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [{ role: 'user', parts: [{ text: prompt }] }]
      });
      const text = (response.text || '').trim();
      if (text) {
        setFbPostText(text);
      }
    } catch {
      // Fall back to cycling built-in variant if AI call fails
      handleNextFbVariant();
    } finally {
      setGeneratingAiFbText(false);
    }
  };

  const handleCopyFbText = () => {
    if (!fbPostText.trim()) return;
    navigator.clipboard.writeText(fbPostText).catch(() => {});
    setCopiedFbText(true);
    setTimeout(() => setCopiedFbText(false), 2600);
  };

  const handleCopyCoverImage = async () => {
    if (!analysis.ogCover) return;
    setCoverCopyError(null);
    try {
      const response = await fetch(analysis.ogCover, { mode: 'cors' });
      if (!response.ok) throw new Error('Afbeelding kon niet worden opgehaald.');
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas niet beschikbaar.');
      ctx.drawImage(bitmap, 0, 0);
      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) throw new Error('PNG-conversie mislukt.');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      setCopiedCover(true);
      setTimeout(() => setCopiedCover(false), 2800);
    } catch {
      setCoverCopyError('Kopiëren naar klembord werd geblokkeerd door de browser — gebruik de downloadknop hiernaast.');
      setTimeout(() => setCoverCopyError(null), 4500);
    }
  };

  if (loading && albums.length === 0) {
    return (
      <div className="bg-[#181818] border border-white/10 rounded-2xl p-10 flex items-center justify-center gap-3 text-earth-light/70">
        <RefreshCw className="w-5 h-5 animate-spin text-earth-gold" />
        <span>Albums, slotjes en mediabestanden op de server controleren...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#1d1915] to-[#141210] border border-earth-gold/30 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-earth-gold/15 border border-earth-gold/30 text-earth-gold">
              <Share2 className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-serif text-white font-bold">
              Deellink Configurator &amp; Bezoekerscheck
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-earth-light/65 max-w-3xl leading-relaxed">
            Stel stap voor stap samen wat jouw link op WhatsApp, Facebook of elders precies moet doen. Het systeem controleert live op de server of er slotjes, verborgen nummers of ontbrekende video&apos;s in de weg zitten en laat je de link testen zoals een nieuwe bezoeker hem ziet.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadStudioData(true)}
          disabled={loading}
          className="self-start md:self-center inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-bold text-white transition-all cursor-pointer"
        >
          <RefreshCw className={cn('w-3.5 h-3.5 text-earth-gold', loading && 'animate-spin')} />
          <span>Ververs serverstatus</span>
        </button>
      </div>

      {errorMessage && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-300 p-4 rounded-xl text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button type="button" onClick={() => setErrorMessage(null)} className="text-xs underline cursor-pointer">
            Sluiten
          </button>
        </div>
      )}

      {statusBanner && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 p-4 rounded-xl text-sm font-medium flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{statusBanner}</span>
        </div>
      )}

      {/* STAP 1 & STAP 2 CONFIGURATIE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* 1. KIES ALBUM */}
          <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 space-y-4 shadow-lg">
            <div className="flex items-center gap-2 text-earth-gold text-xs font-bold uppercase tracking-wider">
              <span className="w-5 h-5 rounded-full bg-earth-gold text-black flex items-center justify-center text-[11px] font-black">
                1
              </span>
              <span>Kies het album</span>
            </div>

            <select
              value={selectedAlbum?.id ?? ''}
              onChange={(e) => {
                setSelectedAlbumId(Number(e.target.value));
                setAccessPass('none');
                setAcknowledgedNoVideoWarning(false);
              }}
              className="w-full bg-[#101010] border border-white/15 rounded-xl px-4 py-3.5 text-white font-serif text-base focus:outline-none focus:border-earth-gold cursor-pointer"
            >
              {albums.map((alb) => {
                const albTrks = tracks.filter(t => Number(t.album_id) === Number(alb.id));
                const locked = isAlbumLocksEnabled(alb);
                const hidden = isRowHidden(alb.is_hidden);
                return (
                  <option key={alb.id} value={alb.id} className="bg-[#141414]">
                    {alb.title} — {alb.artist || 'Paul van Geenen'} ({albTrks.length} nummers
                    {locked ? ' • 🔒 Op slot' : ' • 🔓 Open'}
                    {hidden ? ' • 🚫 Verborgen' : ''})
                  </option>
                );
              })}
            </select>

            {selectedAlbum && (
              <div className="flex items-center gap-4 p-3.5 rounded-xl bg-black/40 border border-white/10">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-black/60 border border-white/15 shrink-0">
                  <img
                    src={selectedAlbum.resolved_cover || selectedAlbum.cover || '/images/lion-books-og.jpg'}
                    alt={selectedAlbum.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="font-serif font-bold text-white text-base truncate">
                    {selectedAlbum.title}{' '}
                    <span className="text-xs font-sans font-normal text-earth-light/50">
                      ({selectedAlbum.artist || 'Paul van Geenen'})
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/85">
                      {albumTracks.length} nummers
                    </span>
                    {isAlbumLocksEnabled(selectedAlbum) ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Op slot voor bezoekers
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 inline-flex items-center gap-1">
                        <LockOpen className="w-3 h-3" /> Vrij voor iedereen
                      </span>
                    )}
                    {isRowHidden(selectedAlbum.is_hidden) ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 inline-flex items-center gap-1">
                        <EyeOff className="w-3 h-3" /> Verborgen
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-white/5 border border-white/15 text-earth-light/70 inline-flex items-center gap-1">
                        <Eye className="w-3 h-3" /> Zichtbaar
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 inline-flex items-center gap-1">
                      <Film className="w-3 h-3" /> {albumTracks.filter(trackHasVideo).length} met video
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 2. WAT WIL JE BEREIKEN? */}
          <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 space-y-4 shadow-lg">
            <div className="flex items-center gap-2 text-earth-gold text-xs font-bold uppercase tracking-wider">
              <span className="w-5 h-5 rounded-full bg-earth-gold text-black flex items-center justify-center text-[11px] font-black">
                2
              </span>
              <span>Wat wil je delen?</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={() => handleSelectScope('full_album')}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all cursor-pointer space-y-1',
                  scope === 'full_album'
                    ? 'bg-earth-gold/15 border-earth-gold text-white shadow-md'
                    : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                )}
              >
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                  <Disc3 className={cn('w-4 h-4 shrink-0', scope === 'full_album' ? 'text-earth-gold' : 'text-white/50')} />
                  <span>Heel album</span>
                </div>
                <p className="text-[11px] text-earth-light/55 leading-snug">
                  Start bij nummer 1 en speelt het volledige album achter elkaar af.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectScope('album_from_track')}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all cursor-pointer space-y-1',
                  scope === 'album_from_track'
                    ? 'bg-earth-gold/15 border-earth-gold text-white shadow-md'
                    : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                )}
              >
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                  <Play className={cn('w-4 h-4 shrink-0', scope === 'album_from_track' ? 'text-earth-gold' : 'text-white/50')} />
                  <span>Start bij nummer + album</span>
                </div>
                <p className="text-[11px] text-earth-light/55 leading-snug">
                  Begint bij jouw gekozen nummer en speelt daarna de rest van het album af.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleSelectScope('single_track')}
                className={cn(
                  'p-3.5 rounded-xl border text-left transition-all cursor-pointer space-y-1',
                  scope === 'single_track'
                    ? 'bg-earth-gold/15 border-earth-gold text-white shadow-md'
                    : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                )}
              >
                <div className="flex items-center gap-2 font-bold text-xs sm:text-sm">
                  <Music className={cn('w-4 h-4 shrink-0', scope === 'single_track' ? 'text-earth-gold' : 'text-white/50')} />
                  <span>Alleen 1 nummer</span>
                </div>
                <p className="text-[11px] text-earth-light/55 leading-snug">
                  Deelt uitsluitend één specifiek nummer (stopt na dat nummer of herhaalt 1 nummer).
                </p>
              </button>
            </div>

            {(scope === 'album_from_track' || scope === 'single_track') && albumTracks.length > 0 && (
              <div className="pt-2 space-y-2">
                <label className="block text-xs font-bold text-white/80">
                  {scope === 'album_from_track'
                    ? 'Kies met welk nummer het album moet beginnen:'
                    : 'Kies welk los nummer je wilt delen:'}
                </label>
                <select
                  value={selectedTrack?.id ?? ''}
                  onChange={(e) => {
                    setSelectedTrackId(Number(e.target.value));
                    setAcknowledgedNoVideoWarning(false);
                  }}
                  className="w-full bg-[#101010] border border-white/15 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-earth-gold cursor-pointer"
                >
                  {albumTracks.map((trk) => {
                    const hasVid = trackHasVideo(trk);
                    const hasWav = Boolean(trk.media_detected?.introWav || trk.media_detected?.outroWav);
                    const hidden = isRowHidden(trk.is_hidden);
                    const lockedForStranger =
                      selectedAlbum &&
                      isAlbumLocksEnabled(selectedAlbum) &&
                      !isTrackAlwaysUnlocked(
                        {
                          id: String(trk.id),
                          title: trk.title,
                          folderName: trk.foldername,
                          always_unlocked: trk.always_unlocked
                        },
                        selectedAlbum
                      );
                    return (
                      <option key={trk.id} value={trk.id} className="bg-[#141414]">
                        {String(trk.track_order).padStart(2, '0')}. {trk.title}
                        {hasVid ? ' • 🎬 Video' : ' • 🖼️ Illustratie'}
                        {hasWav ? ' • 🎙️ Intro/Outro WAV' : ''}
                        {lockedForStranger ? ' • 🔒 Op slot' : ''}
                        {hidden ? ' • 🚫 Verborgen' : ''}
                      </option>
                    );
                  })}
                </select>

                {scope === 'album_from_track' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-earth-light/60">Kaartje op WhatsApp/Facebook:</span>
                    <button
                      type="button"
                      onClick={() => setOgCardMode('album')}
                      className={cn(
                        'px-3 py-1 rounded-lg border font-semibold cursor-pointer transition-all',
                        ogCardMode === 'album'
                          ? 'bg-earth-gold text-black border-earth-gold'
                          : 'bg-white/5 text-white/75 border-white/10 hover:border-white/25'
                      )}
                    >
                      Albumhoes &amp; albumtitel
                    </button>
                    <button
                      type="button"
                      onClick={() => setOgCardMode('track')}
                      className={cn(
                        'px-3 py-1 rounded-lg border font-semibold cursor-pointer transition-all',
                        ogCardMode === 'track'
                          ? 'bg-earth-gold text-black border-earth-gold'
                          : 'bg-white/5 text-white/75 border-white/10 hover:border-white/25'
                      )}
                    >
                      Illustratie &amp; titel van startnummer
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 3. OPTIES AAN / UIT */}
          <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 space-y-5 shadow-lg">
            <div className="flex items-center gap-2 text-earth-gold text-xs font-bold uppercase tracking-wider">
              <span className="w-5 h-5 rounded-full bg-earth-gold text-black flex items-center justify-center text-[11px] font-black">
                3
              </span>
              <span>Afspeel- &amp; Beeldopties</span>
            </div>

            {/* Beeld & Media */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-white/85 block">Beeld &amp; Media</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setMediaPref('video_preferred');
                    setAcknowledgedNoVideoWarning(false);
                  }}
                  className={cn(
                    'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5',
                    mediaPref === 'video_preferred'
                      ? 'bg-earth-gold/15 border-earth-gold text-white'
                      : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                  )}
                >
                  <Film className={cn('w-4 h-4 mt-0.5 shrink-0', mediaPref === 'video_preferred' ? 'text-earth-gold' : 'text-white/45')} />
                  <div>
                    <div className="text-xs font-bold">Video&apos;s tonen zodra aanwezig</div>
                    <div className="text-[11px] text-earth-light/55">
                      Speelt automatisch de video af als die er is; anders illustratie/slideshow.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMediaPref('audio_only')}
                  className={cn(
                    'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5',
                    mediaPref === 'audio_only'
                      ? 'bg-earth-gold/15 border-earth-gold text-white'
                      : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                  )}
                >
                  <Images className={cn('w-4 h-4 mt-0.5 shrink-0', mediaPref === 'audio_only' ? 'text-earth-gold' : 'text-white/45')} />
                  <div>
                    <div className="text-xs font-bold">Alleen muziek + illustraties</div>
                    <div className="text-[11px] text-earth-light/55">
                      Toont geen video&apos;s, ook niet als er een videobestand in de map staat.
                    </div>
                  </div>
                </button>

                {scope === 'single_track' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setMediaPref('audiobook')}
                      className={cn(
                        'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5',
                        mediaPref === 'audiobook'
                          ? 'bg-earth-gold/15 border-earth-gold text-white'
                          : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                      )}
                    >
                      <BookOpen className={cn('w-4 h-4 mt-0.5 shrink-0', mediaPref === 'audiobook' ? 'text-earth-gold' : 'text-white/45')} />
                      <div>
                        <div className="text-xs font-bold">
                          Luisterboek-versie{' '}
                          <span className="text-[10px] font-normal text-earth-light/50">
                            ({selectedTrack?.media_detected?.audiobook ? '✓ aanwezig' : 'niet aanwezig'})
                          </span>
                        </div>
                        <div className="text-[11px] text-earth-light/55">Deelt het voorgelezen hoofdstukfragment.</div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setMediaPref('reflection')}
                      className={cn(
                        'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5',
                        mediaPref === 'reflection'
                          ? 'bg-earth-gold/15 border-earth-gold text-white'
                          : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                      )}
                    >
                      <MessageCircle className={cn('w-4 h-4 mt-0.5 shrink-0', mediaPref === 'reflection' ? 'text-earth-gold' : 'text-white/45')} />
                      <div>
                        <div className="text-xs font-bold">
                          Reflectie-versie{' '}
                          <span className="text-[10px] font-normal text-earth-light/50">
                            ({selectedTrack?.media_detected?.reflection ? '✓ aanwezig' : 'niet aanwezig'})
                          </span>
                        </div>
                        <div className="text-[11px] text-earth-light/55">Deelt jouw gesproken reflectie bij dit nummer.</div>
                      </div>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Wat gebeurt er na afloop? */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-white/85 block">Wat gebeurt er na het afspelen?</label>
              {scope === 'single_track' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAfterPlay('single_once')}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5',
                      afterPlay === 'single_once'
                        ? 'bg-earth-gold/15 border-earth-gold text-white font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                    )}
                  >
                    <Volume2 className="w-4 h-4 text-earth-gold shrink-0" />
                    <span className="text-xs">1x afspelen en daarna stoppen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAfterPlay('single_repeat')}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5',
                      afterPlay === 'single_repeat'
                        ? 'bg-earth-gold/15 border-earth-gold text-white font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                    )}
                  >
                    <Repeat className="w-4 h-4 text-earth-gold shrink-0" />
                    <span className="text-xs">Dit nummer blijven herhalen</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAfterPlay('album_loop')}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5',
                      afterPlay === 'album_loop'
                        ? 'bg-earth-gold/15 border-earth-gold text-white font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                    )}
                  >
                    <Repeat className="w-4 h-4 text-earth-gold shrink-0" />
                    <span className="text-xs">Heel album afspelen &amp; lijst herhalen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAfterPlay('album_once')}
                    className={cn(
                      'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2.5',
                      afterPlay === 'album_once'
                        ? 'bg-earth-gold/15 border-earth-gold text-white font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                    )}
                  >
                    <Play className="w-4 h-4 text-earth-gold shrink-0" />
                    <span className="text-xs">Album 1x afspelen &amp; stoppen na laatste nummer</span>
                  </button>
                </div>
              )}
            </div>

            {/* Ondertiteling */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-white/85 flex items-center gap-1.5">
                <Subtitles className="w-3.5 h-3.5 text-earth-gold" />
                <span>Ondertiteling (indien .srt aanwezig)</span>
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: 'auto', label: 'Automatisch' },
                    { id: 'nl', label: 'Altijd NL aan' },
                    { id: 'en', label: 'Altijd EN aan' },
                    { id: 'off', label: 'Altijd uit' }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSubtitlePref(opt.id)}
                    className={cn(
                      'py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                      subtitlePref === opt.id
                        ? 'bg-earth-gold text-black border-earth-gold font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/70 hover:border-white/25'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Actieve luisterpas-indicator (indien aangezet via conflict-oplosser of handmatig) */}
            {selectedAlbum && isAlbumLocksEnabled(selectedAlbum) && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                <label className="text-xs font-bold text-white/85 flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-earth-gold" />
                  <span>Luisterpas meesturen in deze link (voor gesloten boeken)</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccessPass('none')}
                    className={cn(
                      'py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                      accessPass === 'none'
                        ? 'bg-white/15 text-white border-white/30'
                        : 'bg-black/30 border-white/10 text-earth-light/60 hover:border-white/25'
                    )}
                  >
                    Geen pas meesturen
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttachAccessPass('guid_24h')}
                    disabled={busyAction !== null}
                    className={cn(
                      'py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                      accessPass === 'guid_24h'
                        ? 'bg-earth-gold text-black border-earth-gold font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/75 hover:border-earth-gold/40'
                    )}
                  >
                    🔑 24-uurs pas in link
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAttachAccessPass('guid_unlimited')}
                    disabled={busyAction !== null}
                    className={cn(
                      'py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer',
                      accessPass === 'guid_unlimited'
                        ? 'bg-earth-gold text-black border-earth-gold font-bold'
                        : 'bg-black/30 border-white/10 text-earth-light/75 hover:border-earth-gold/40'
                    )}
                  >
                    ♾️ Onbeperkte pas in link
                  </button>
                </div>
              </div>
            )}

            {/* SUBMIT BUTTON */}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setHasSubmitted(true)}
                className="w-full py-3.5 px-6 rounded-xl bg-earth-gold hover:bg-amber-400 text-black font-bold text-sm shadow-lg shadow-earth-gold/20 flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Controleer keuzes &amp; maak deellink</span>
              </button>
            </div>
          </div>
        </div>

        {/* RECHTER KOLOM: CONTROLE-RAPPORT, SOCIAL PREVIEW & BEZOEKERSWEERGAVE */}
        <div className="lg:col-span-5 space-y-6">
          {!hasSubmitted ? (
            <div className="bg-[#181818] border border-dashed border-white/15 rounded-2xl p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-earth-gold/10 border border-earth-gold/25 text-earth-gold flex items-center justify-center mx-auto">
                <Share2 className="w-6 h-6" />
              </div>
              <h3 className="font-serif text-lg text-white font-bold">Klaar om te controleren</h3>
              <p className="text-xs text-earth-light/60 leading-relaxed max-w-sm mx-auto">
                Kies links je gewenste instellingen en klik op{' '}
                <strong className="text-earth-gold">Controleer keuzes &amp; maak deellink</strong>. Eventuele slotjes, verborgen nummers of ontbrekende video&apos;s worden dan direct gecontroleerd.
              </p>
            </div>
          ) : (
            <>
              {/* CONTROLE-RAPPORT & 1-KLIK OPLOSSERS */}
              <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 space-y-4 shadow-lg">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <h3 className="font-serif text-lg text-white font-bold">Controle-resultaat</h3>
                  {analysis.hasBlockers ? (
                    <span className="px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-bold inline-flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> Actie nodig
                    </span>
                  ) : analysis.findings.length > 0 ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-bold inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Let op ({analysis.findings.length})
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> 100% Gereed
                    </span>
                  )}
                </div>

                {analysis.findings.length === 0 ? (
                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200 text-xs leading-relaxed flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      Alles klopt! Er staan geen onbedoelde slotjes of verborgen instellingen in de weg en alle benodigde bestanden staan klaar op de server.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {analysis.findings.map((f) => (
                      <div
                        key={f.id}
                        className={cn(
                          'p-4 rounded-xl border space-y-3',
                          f.severity === 'blocker'
                            ? 'bg-rose-500/10 border-rose-500/35'
                            : 'bg-amber-500/10 border-amber-500/35'
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          {f.severity === 'blocker' ? (
                            <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div className="space-y-1">
                            <div
                              className={cn(
                                'text-xs sm:text-sm font-bold',
                                f.severity === 'blocker' ? 'text-rose-200' : 'text-amber-200'
                              )}
                            >
                              {f.title}
                            </div>
                            <p className="text-xs text-white/80 leading-relaxed">{f.explanation}</p>
                          </div>
                        </div>

                        {f.actions && f.actions.length > 0 && (
                          <div className="flex flex-col gap-2 pt-1">
                            {f.actions.map((act) => (
                              <button
                                key={act.id}
                                type="button"
                                disabled={busyAction !== null}
                                onClick={() => act.onClick()}
                                className={cn(
                                  'w-full py-2.5 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2',
                                  act.variant === 'primary'
                                    ? 'bg-earth-gold hover:bg-amber-400 text-black shadow-md'
                                    : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                                )}
                              >
                                {busyAction !== null && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                                <span>{act.label}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* BEZOEKERSWEERGAVE KNOP (ALTIJD BESCHIKBAAR, OOK BIJ BLOKKADES OM HET ZELF TE ZIEN) */}
                {analysis.visitorPreviewUrl && (
                  <div className="pt-2">
                    <a
                      href={analysis.visitorPreviewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-earth-gold/40 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                    >
                      <Eye className="w-4 h-4 text-earth-gold" />
                      <span>Bekijk &amp; luister als nieuwe bezoeker</span>
                      <ExternalLink className="w-3.5 h-3.5 text-earth-gold/80" />
                    </a>
                    <p className="text-[11px] text-earth-light/45 text-center mt-1.5">
                      Opent in een nieuw tabblad zonder jouw admin-rechten (zonder iets op je laptop te wissen).
                    </p>
                  </div>
                )}
              </div>

              {/* DE GEGENEREERDE DEELLINK (ALLEEN KOPIEERBAAR ZODRA GEEN HARDE BLOKKADES MEER OPENSTAAN) */}
              {!analysis.hasBlockers && analysis.shareUrl && (
                <div className="bg-[#181818] border border-earth-gold/35 rounded-2xl p-6 space-y-4 shadow-xl">
                  <div className="space-y-1">
                    <div className="text-xs font-bold uppercase tracking-wider text-earth-gold">
                      Jouw gecontroleerde deellink
                    </div>
                    <div className="p-3 rounded-xl bg-black/70 border border-earth-gold/30 text-xs font-mono text-earth-gold break-all select-all">
                      {analysis.shareUrl}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={handleCopyShareUrl}
                      className="py-3 px-4 rounded-xl bg-earth-gold hover:bg-amber-400 text-black font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                    >
                      {copiedUrl ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Link gekopieerd!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Kopieer deellink</span>
                        </>
                      )}
                    </button>

                    <a
                      href={`https://api.whatsapp.com/send?text=${encodeURIComponent(analysis.shareUrl)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-3 px-4 rounded-xl bg-[#25D366]/20 hover:bg-[#25D366]/30 border border-[#25D366]/40 text-[#25D366] font-bold text-xs sm:text-sm flex items-center justify-center gap-2 transition-all"
                    >
                      <MessageCircle className="w-4 h-4 fill-current" />
                      <span>Deel op WhatsApp</span>
                    </a>
                  </div>

                  {/* WHATSAPP / FACEBOOK KAARTJE PREVIEW */}
                  <div className="pt-2 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-earth-light/55">
                      Voorbeeld op WhatsApp &amp; Facebook
                    </div>
                    <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#1f2c34] shadow-lg">
                      <div className="aspect-square max-h-56 w-full bg-black/60 overflow-hidden">
                        <img
                          src={analysis.ogCover}
                          alt={analysis.ogTitle}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>
                      <div className="p-3.5 space-y-1">
                        <div className="text-sm font-bold text-white leading-snug">{analysis.ogTitle}</div>
                        <div className="text-xs text-white/70 line-clamp-2">{analysis.ogDescription}</div>
                        <div className="text-[11px] text-white/45 pt-0.5">lionbooks.nl</div>
                      </div>
                    </div>
                  </div>

                  {/* FACEBOOK POST-KIT: VIERKANTE COVER + PAKKENDE TEKST */}
                  <div className="pt-3 border-t border-white/10 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-earth-gold flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5" />
                        <span>Facebook Post-kit (cover + tekst)</span>
                      </div>
                      <span className="text-[11px] text-earth-light/50">Link in comments</span>
                    </div>

                    {/* Volledige vierkante cover zonder bijsnijden */}
                    <div className="space-y-2.5">
                      <div className="aspect-square w-full max-w-[260px] mx-auto rounded-xl overflow-hidden border border-earth-gold/30 bg-black/70 shadow-lg">
                        <img
                          src={analysis.ogCover}
                          alt={analysis.ogTitle}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleCopyCoverImage}
                          className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-earth-gold/40 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer"
                        >
                          {copiedCover ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-400" />
                              <span className="text-emerald-300">Cover gekopieerd! Plak op FB (Ctrl+V)</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4 text-earth-gold" />
                              <span>Kopieer vierkante cover</span>
                            </>
                          )}
                        </button>

                        <a
                          href={analysis.ogCover}
                          download
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Download vierkante cover"
                          className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-earth-light/80 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                      </div>

                      {coverCopyError && (
                        <p className="text-[11px] text-amber-300 text-center">{coverCopyError}</p>
                      )}
                    </div>

                    {/* Pakkende Facebook-tekst */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-earth-light/60">
                          Pakkende Facebook-tekst
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleNextFbVariant}
                            className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] text-earth-light/80 hover:text-white flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3" />
                            <span>Andere tekst</span>
                          </button>
                          {geminiKey.trim() && (
                            <button
                              type="button"
                              onClick={handleGenerateAiFbText}
                              disabled={generatingAiFbText}
                              className="px-2.5 py-1 rounded-lg bg-earth-gold/15 hover:bg-earth-gold/25 border border-earth-gold/35 text-[11px] text-earth-gold flex items-center gap-1 transition-all cursor-pointer disabled:opacity-50"
                            >
                              <Wand2 className={cn('w-3 h-3', generatingAiFbText && 'animate-spin')} />
                              <span>{generatingAiFbText ? 'Schrijven...' : 'AI-tekst'}</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <textarea
                        value={fbPostText}
                        onChange={(e) => setFbPostText(e.target.value)}
                        rows={6}
                        className="w-full rounded-xl bg-black/70 border border-white/15 focus:border-earth-gold/60 focus:outline-none p-3 text-xs text-earth-light/95 leading-relaxed resize-y"
                      />

                      <button
                        type="button"
                        onClick={handleCopyFbText}
                        className="w-full py-2.5 px-4 rounded-xl bg-earth-gold hover:bg-amber-400 text-black font-bold text-xs flex items-center justify-center gap-2 shadow-lg transition-all cursor-pointer"
                      >
                        {copiedFbText ? (
                          <>
                            <Check className="w-4 h-4" />
                            <span>Facebook-tekst gekopieerd!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            <span>Kopieer Facebook-tekst</span>
                          </>
                        )}
                      </button>

                      <p className="text-[11px] text-earth-light/50 leading-relaxed">
                        Tip: plak deze tekst + de gekopieerde vierkante cover in je Facebook-bericht, en plak daarna de deellink hierboven in de eerste reactie.
                      </p>
                    </div>
                  </div>

                  {/* WAT ERVAART DE BEZOEKER SAMENVATTING */}
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-earth-light/55">
                      Wat jouw bezoeker precies ervaart
                    </div>
                    <ul className="space-y-1.5">
                      {analysis.experienceBullets.map((b, idx) => (
                        <li key={idx} className="text-xs text-earth-light/80 flex items-start gap-2 leading-relaxed">
                          <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
