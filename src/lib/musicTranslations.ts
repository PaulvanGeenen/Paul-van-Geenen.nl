export type MusicLanguage = 'nl' | 'en';

export const isCountryNlOrBe = (country?: string): boolean => {
  if (!country) return false;
  const c = country.trim().toLowerCase();
  return (
    c === 'nederland' ||
    c === 'the netherlands' ||
    c === 'netherlands' ||
    c === 'nl' ||
    c === 'belgië' ||
    c === 'belgie' ||
    c === 'belgium' ||
    c === 'belgique' ||
    c === 'belgien' ||
    c === 'be'
  );
};

export const isCountryNetherlands = (country?: string): boolean => {
  if (!country) return true; // default safely
  return isCountryNlOrBe(country);
};

export const getInitialMusicLanguage = (): MusicLanguage => {
  if (typeof window === 'undefined') return 'nl';

  // 1. Manual user override stored in localStorage
  const saved = localStorage.getItem('pv_music_lang');
  if (saved === 'nl' || saved === 'en') {
    return saved;
  }

  // 2. Check cached geolocation from sessionStorage (set during analytics)
  const cachedCountry = sessionStorage.getItem('pv_user_country');
  if (cachedCountry) {
    return isCountryNlOrBe(cachedCountry) ? 'nl' : 'en';
  }

  // 3. Fallback to browser language
  const navLang = (navigator.language || (navigator.languages && navigator.languages[0]) || '').toLowerCase();
  if (navLang.startsWith('nl')) {
    return 'nl';
  }

  // Outside NL/BE or foreign browser language -> default to English
  return 'en';
};

export const setStoredMusicLanguage = (lang: MusicLanguage) => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem('pv_music_lang', lang);
    sessionStorage.setItem('pv_music_lang', lang);
  } catch (e) {}
};

export const musicTranslations = {
  nl: {
    // Desktop layout
    desktop: {
      backToHome: 'Terug naar paulvangeenen.nl homepage',
      musicalAlbums: 'Muzikale Albums',
      title: 'Muzikale Albums',
      desktopDescription: 'Ervaar de muziek, audioboeken en verdiepende reflecties die de albums en de boeken tot leven brengen. Op een mobiel toestel opent deze pagina direct op het volledige scherm. Hier op uw desktop ziet u rechts een interactieve iPhone simulator.',
      description: 'Ervaar de muziek, audioboeken en verdiepende reflecties die de albums en de boeken tot leven brengen. Op een mobiel toestel opent deze pagina direct op het volledige scherm. Hier op uw desktop ziet u rechts een interactieve iPhone simulator.',
      simulationControls: 'Simulatie Bediening',
      simulationControl: 'Simulatie Bediening',
      rotatePhonePortrait: 'Roteer iPhone (Staand)',
      rotatePhoneLandscape: 'Roteer iPhone (Liggend)',
      rotateIphone: (stand: string) => `Roteer iPhone (${stand})`,
      standing: 'Staand',
      lying: 'Liggend',
      rotatePhoneTitle: 'Roteer iPhone',
      rotatePhoneTitleVideo: 'Roteer iPhone is niet beschikbaar bij video',
      fullScreen: 'Volledig Scherm',
      fullscreenBtn: 'Volledig Scherm',
      fullScreenTitleVideo: 'Volledig scherm is niet beschikbaar bij video',
      fullScreenTitlePortrait: 'Volledig scherm is alleen beschikbaar in liggende stand (Liggend / Landscape)',
      fullScreenTitleLandscape: 'Volledig Scherm Weergave',
      currentStand: 'Huidige stand:',
      currentOrientation: 'Huidige stand',
      portrait: 'Staand (Portrait)',
      portraitLabel: 'Staand (Portrait)',
      landscape: 'Liggend (Landscape)',
      landscapeLabel: 'Liggend (Landscape)',
      startupSplash: 'Startup Splash',
      phaseStartup: 'Startup Splash',
      tracklist: 'Nummerlijst',
      phaseList: 'Nummerlijst',
      playerActive: 'Speler actief',
      phasePlayer: 'Speler actief',
      rotateNoticeVideo: '(Roteer en Volledig Scherm zijn niet beschikbaar bij video)',
      rotateNoticePortrait: '(Roteer naar Liggend om Volledig Scherm te kiezen)',
      langLabel: 'Taal:',
      backToSimulator: 'Terug naar iPhone simulator',
    },
    // Top navigation inside simulator / phone
    topNav: {
      toHome: 'Home',
      homeTitle: 'Sluit musicplayer en ga naar homepage',
      toAlbums: 'Albums',
      toTracks: 'Tracks',
      albumsTitle: 'Naar Albums',
      tracksTitle: 'Naar Tracks',
      shareTrack: 'Nummer delen',
      soundEqualizer: 'Klank & Equalizer',
      rotateScreen: 'Roteer schermpositie',
      rotateScreenVideo: 'Roteer schermpositie is niet beschikbaar bij video',
      fullscreenEnter: 'Volledig scherm (F11)',
      fullscreenExit: 'Volledig scherm verlaten (F11)',
      fullscreenVideoNotice: 'Volledig scherm is niet beschikbaar bij video',
      languageSwitch: 'Wissel naar Engels',
    },
    // Startup
    startup: {
      skipIntro: 'Tik om intro over te slaan',
    },
    // Albums view
    albums: {
      albumsCount: (count: number) => `Albums (${count})`,
      albumOf: (curr: number, total: number) => `Album ${curr} / ${total}`,
      tracksCount: (count: number) => count === 1 ? '1 nummer' : `${count} nummers`,
      tracksShort: (count: number) => count === 1 ? '1 track' : `${count} tracks`,
      openAlbum: 'Tik om album te openen',
      selectAlbumPrompt: 'Selecteer een album om de nummers te openen',
    },
    // Tracklist view
    tracklist: {
      tracksHeader: (count: number) => `Nummers (${count})`,
      tracksCount: (count: number) => count === 1 ? 'nummer' : 'nummers',
      selectTrackPrompt: 'Selecteer een nummer om de visuele speler te starten',
      nowPlaying: 'Wordt nu afgespeeld',
      track: 'Track',
      music: 'Muziek',
      audiobook: 'Audioboek',
      reflection: 'Reflectie',
      video: 'Video',
      swipeHintLandscape: 'Veeg links/rechts voor vorig/volgend nummer',
    },
    // Player view
    player: {
      music: 'Muziek',
      audiobook: 'Audioboek',
      reflection: 'Reflectie',
      video: 'Video',
      loopList: 'LIJST',
      loopOne: '1 TRACK',
      loopOff: '1X',
      loopListTitle: 'Lijst herhalen (klik om 1 nummer te herhalen)',
      loopOneTitle: '1 Nummer herhalen (klik voor 1 nummer afspelen)',
      loopOffTitle: '1 Nummer afspelen (klik om lijst te herhalen)',
      ccOn: (lang: string) => `CC ${lang}`,
      ccOff: 'CC UIT',
      ccTitle: (enabled: boolean, lang: string) => `Ondertiteling: ${enabled ? `Aan (${lang})` : 'Uit'} - Tik om te kiezen`,
      subtitlesTitle: (enabled: boolean, lang: string) => enabled ? `Ondertiteling: Aan (${lang}) - Tik om te kiezen` : 'Ondertiteling: Uit - Tik om te kiezen',
      eqBass: 'EQ BAS',
      eqVocal: 'EQ STEM',
      eqAcoustic: 'EQ GITAAR',
      eqTitle: (enabled: boolean, preset: string) => `Klank & Equalizer (${enabled ? (preset === 'flat' ? 'Neutraal' : preset) : 'Uit'}) - Tik om in te stellen`,
      prevTrack: 'Vorige nummer',
      play: 'Afspelen',
      pause: 'Pauzeren',
      nextTrack: 'Volgende nummer',
      thumbsUp: 'Duim omhoog',
      thumbsDown: 'Duim omlaag',
      ratingThanks: 'Dank voor je stem!',
      ratingRemoved: 'Stem ingetrokken',
      swipeHint: 'Veeg om van nummer te wisselen',
    },
    // Subtitle modal
    subtitles: {
      title: 'Ondertiteling (Songteksten)',
      currentTrack: 'Huidig Nummer',
      srtPresent: '✓ SRT aanwezig',
      srtAvailable: 'SRT aanwezig',
      noSrt: 'Geen SRT',
      showSubtitles: 'Ondertitels weergeven',
      showSubtitlesDesc: 'Toon songtekst synchroon op het scherm',
      toggleShow: 'Ondertitels weergeven',
      toggleDescription: 'Toon songtekst synchroon op het scherm',
      chooseLang: 'Kies Ondertiteltaal',
      chooseLanguage: 'Kies Ondertiteltaal',
      english: 'Engels (GB)',
      dutch: 'Nederlands (NL)',
      langGb: 'Engels (GB)',
      langNl: 'Nederlands (NL)',
      available: 'Beschikbaar',
      notAvailable: 'Niet aanwezig',
      fontSize: 'Lettergrootte Ondertitels',
      sizes: {
        sm: 'Klein',
        md: 'Normaal',
        lg: 'Groot',
        xl: 'Extra groot',
      },
      sizeSm: 'Klein',
      sizeMd: 'Normaal',
      sizeLg: 'Groot',
      sizeXl: 'Extra',
      sizeSmDesc: 'Klein (80%)',
      sizeMdDesc: 'Normaal (100%)',
      sizeLgDesc: 'Groot (125%)',
      sizeXlDesc: 'Extra groot (150%)',
      livePreview: 'Live Voorbeeld',
      sampleText: 'Je kerk is leeg, je bent dood.',
      cookieNotice: 'Uw taal- en lettergrootte voorkeuren worden bewaard en automatisch toegepast.',
      close: 'Sluiten',
    },
    subtitlesModal: {
      title: 'Ondertiteling (Songteksten)',
      currentTrack: 'Huidig Nummer',
      srtPresent: '✓ SRT aanwezig',
      srtAvailable: 'SRT aanwezig',
      noSrt: 'Geen SRT',
      showSubtitles: 'Ondertitels weergeven',
      showSubtitlesDesc: 'Toon songtekst synchroon op het scherm',
      toggleShow: 'Ondertitels weergeven',
      toggleDescription: 'Toon songtekst synchroon op het scherm',
      chooseLang: 'Kies Ondertiteltaal',
      chooseLanguage: 'Kies Ondertiteltaal',
      english: 'Engels (GB)',
      dutch: 'Nederlands (NL)',
      langGb: 'Engels (GB)',
      langNl: 'Nederlands (NL)',
      available: 'Beschikbaar',
      notAvailable: 'Niet aanwezig',
      fontSize: 'Lettergrootte Ondertitels',
      sizes: {
        sm: 'Klein',
        md: 'Normaal',
        lg: 'Groot',
        xl: 'Extra groot',
      },
      sizeSm: 'Klein',
      sizeMd: 'Normaal',
      sizeLg: 'Groot',
      sizeXl: 'Extra',
      sizeSmDesc: 'Klein (80%)',
      sizeMdDesc: 'Normaal (100%)',
      sizeLgDesc: 'Groot (125%)',
      sizeXlDesc: 'Extra groot (150%)',
      livePreview: 'Live Voorbeeld',
      sampleText: 'Je kerk is leeg, je bent dood.',
      cookieNotice: 'Uw taal- en lettergrootte voorkeuren worden bewaard en automatisch toegepast.',
      close: 'Sluiten',
    },
    // Share modal
    share: {
      title: 'Nummer delen',
      subtitle: 'Schone link naar dit nummer',
      version: 'Versie:',
      musicMp3: 'Muziek (MP3)',
      linkLabel: 'Link naar nummer:',
      copied: 'Link gekopieerd naar klembord!',
      copyLink: 'Link kopiëren naar klembord',
      shareWhatsApp: 'Direct delen via WhatsApp',
      shareApp: 'Delen via app...',
      listenTo: (title: string, album: string) => `Luister naar "${title}" (${album}) van Paul van Geenen:`,
      close: 'Sluiten',
    },
    shareModal: {
      title: 'Nummer delen',
      subtitle: 'Schone link naar dit nummer',
      version: 'Versie:',
      musicMp3: 'Muziek (MP3)',
      linkLabel: 'Link naar nummer:',
      copied: 'Link gekopieerd naar klembord!',
      copyLink: 'Link kopiëren naar klembord',
      whatsappShare: 'Direct delen via WhatsApp',
      nativeShare: 'Delen via app...',
    },
    // Fullscreen floating desktop controls
    fullscreenNav: {
      albums: 'Albums',
      tracks: 'Tracks',
      player: 'Speler',
      backToIphone: 'Terug naar iPhone simulator',
    }
  },
  en: {
    // Desktop layout
    desktop: {
      backToHome: 'Back to paulvangeenen.nl homepage',
      musicalAlbums: 'Musical Albums',
      title: 'Musical Albums',
      desktopDescription: 'Experience the music, audiobooks, and deepening reflections that bring the albums and books to life. On a mobile device, this page opens directly in full screen. Here on your desktop you see an interactive iPhone simulator on the right.',
      description: 'Experience the music, audiobooks, and deepening reflections that bring the albums and books to life. On a mobile device, this page opens directly in full screen. Here on your desktop you see an interactive iPhone simulator on the right.',
      simulationControls: 'Simulation Controls',
      simulationControl: 'Simulation Controls',
      rotatePhonePortrait: 'Rotate iPhone (Portrait)',
      rotatePhoneLandscape: 'Rotate iPhone (Landscape)',
      rotateIphone: (stand: string) => `Rotate iPhone (${stand})`,
      standing: 'Portrait',
      lying: 'Landscape',
      rotatePhoneTitle: 'Rotate iPhone',
      rotatePhoneTitleVideo: 'Rotate iPhone is not available during video',
      fullScreen: 'Full Screen',
      fullscreenBtn: 'Full Screen',
      fullScreenTitleVideo: 'Full screen is not available during video',
      fullScreenTitlePortrait: 'Full screen is only available in landscape mode',
      fullScreenTitleLandscape: 'Full Screen View',
      currentStand: 'Current mode:',
      currentOrientation: 'Current mode',
      portrait: 'Portrait',
      portraitLabel: 'Portrait',
      landscape: 'Landscape',
      landscapeLabel: 'Landscape',
      startupSplash: 'Startup Splash',
      phaseStartup: 'Startup Splash',
      tracklist: 'Tracklist',
      phaseList: 'Tracklist',
      playerActive: 'Player active',
      phasePlayer: 'Player active',
      rotateNoticeVideo: '(Rotate and Full Screen are not available during video)',
      rotateNoticePortrait: '(Rotate to Landscape to choose Full Screen)',
      langLabel: 'Language:',
      backToSimulator: 'Back to iPhone simulator',
    },
    // Top navigation inside simulator / phone
    topNav: {
      toHome: 'Home',
      homeTitle: 'Close music player and go to homepage',
      toAlbums: 'Albums',
      toTracks: 'Tracks',
      albumsTitle: 'To Albums',
      tracksTitle: 'To Tracks',
      shareTrack: 'Share track',
      soundEqualizer: 'Sound & Equalizer',
      rotateScreen: 'Rotate screen orientation',
      rotateScreenVideo: 'Rotate screen orientation is not available during video',
      fullscreenEnter: 'Full screen (F11)',
      fullscreenExit: 'Exit full screen (F11)',
      fullscreenVideoNotice: 'Full screen is not available during video',
      languageSwitch: 'Switch to Dutch',
    },
    // Startup
    startup: {
      skipIntro: 'Tap to skip intro',
    },
    // Albums view
    albums: {
      albumsCount: (count: number) => `Albums (${count})`,
      albumOf: (curr: number, total: number) => `Album ${curr} / ${total}`,
      tracksCount: (count: number) => count === 1 ? '1 track' : `${count} tracks`,
      tracksShort: (count: number) => count === 1 ? '1 track' : `${count} tracks`,
      openAlbum: 'Tap to open album',
      selectAlbumPrompt: 'Select an album to open tracks',
    },
    // Tracklist view
    tracklist: {
      tracksHeader: (count: number) => `Tracks (${count})`,
      tracksCount: (count: number) => count === 1 ? 'track' : 'tracks',
      selectTrackPrompt: 'Select a track to start the visual player',
      nowPlaying: 'Now playing',
      track: 'Track',
      music: 'Music',
      audiobook: 'Audiobook',
      reflection: 'Reflection',
      video: 'Video',
      swipeHintLandscape: 'Swipe left/right for previous/next track',
    },
    // Player view
    player: {
      music: 'Music',
      audiobook: 'Audiobook',
      reflection: 'Reflection',
      video: 'Video',
      loopList: 'LIST',
      loopOne: '1 TRACK',
      loopOff: '1X',
      loopListTitle: 'Repeat playlist (click to repeat 1 track)',
      loopOneTitle: 'Repeat 1 track (click to play once)',
      loopOffTitle: 'Play once (click to repeat playlist)',
      ccOn: (lang: string) => `CC ${lang}`,
      ccOff: 'CC OFF',
      ccTitle: (enabled: boolean, lang: string) => `Subtitles: ${enabled ? `On (${lang})` : 'Off'} - Tap to choose`,
      subtitlesTitle: (enabled: boolean, lang: string) => enabled ? `Subtitles: On (${lang}) - Tap to choose` : 'Subtitles: Off - Tap to choose',
      eqBass: 'EQ BASS',
      eqVocal: 'EQ VOCAL',
      eqAcoustic: 'EQ GUITAR',
      eqTitle: (enabled: boolean, preset: string) => `Sound & Equalizer (${enabled ? (preset === 'flat' ? 'Flat' : preset) : 'Off'}) - Tap to adjust`,
      prevTrack: 'Previous track',
      play: 'Play',
      pause: 'Pause',
      nextTrack: 'Next track',
      thumbsUp: 'Thumbs up',
      thumbsDown: 'Thumbs down',
      ratingThanks: 'Thank you for your rating!',
      ratingRemoved: 'Rating removed',
      swipeHint: 'Swipe to change tracks',
    },
    // Subtitle modal
    subtitles: {
      title: 'Subtitles (Lyrics)',
      currentTrack: 'Current Track',
      srtPresent: '✓ SRT available',
      srtAvailable: 'SRT available',
      noSrt: 'No SRT',
      showSubtitles: 'Show subtitles',
      showSubtitlesDesc: 'Display synchronized lyrics on screen',
      toggleShow: 'Show subtitles',
      toggleDescription: 'Display synchronized lyrics on screen',
      chooseLang: 'Choose Subtitle Language',
      chooseLanguage: 'Choose Subtitle Language',
      english: 'English (GB)',
      dutch: 'Dutch (NL)',
      langGb: 'English (GB)',
      langNl: 'Dutch (NL)',
      available: 'Available',
      notAvailable: 'Not available',
      fontSize: 'Subtitle Font Size',
      sizes: {
        sm: 'Small',
        md: 'Normal',
        lg: 'Large',
        xl: 'Extra large',
      },
      sizeSm: 'Small',
      sizeMd: 'Normal',
      sizeLg: 'Large',
      sizeXl: 'Extra',
      sizeSmDesc: 'Small (80%)',
      sizeMdDesc: 'Normal (100%)',
      sizeLgDesc: 'Large (125%)',
      sizeXlDesc: 'Extra large (150%)',
      livePreview: 'Live Preview',
      sampleText: 'Your church is empty, you are dead.',
      cookieNotice: 'Your language and font size preferences are stored and applied automatically.',
      close: 'Close',
    },
    subtitlesModal: {
      title: 'Subtitles (Lyrics)',
      currentTrack: 'Current Track',
      srtPresent: '✓ SRT available',
      srtAvailable: 'SRT available',
      noSrt: 'No SRT',
      showSubtitles: 'Show subtitles',
      showSubtitlesDesc: 'Display synchronized lyrics on screen',
      toggleShow: 'Show subtitles',
      toggleDescription: 'Display synchronized lyrics on screen',
      chooseLang: 'Choose Subtitle Language',
      chooseLanguage: 'Choose Subtitle Language',
      english: 'English (GB)',
      dutch: 'Dutch (NL)',
      langGb: 'English (GB)',
      langNl: 'Dutch (NL)',
      available: 'Available',
      notAvailable: 'Not available',
      fontSize: 'Subtitle Font Size',
      sizes: {
        sm: 'Small',
        md: 'Normal',
        lg: 'Large',
        xl: 'Extra large',
      },
      sizeSm: 'Small',
      sizeMd: 'Normal',
      sizeLg: 'Large',
      sizeXl: 'Extra',
      sizeSmDesc: 'Small (80%)',
      sizeMdDesc: 'Normal (100%)',
      sizeLgDesc: 'Large (125%)',
      sizeXlDesc: 'Extra large (150%)',
      livePreview: 'Live Preview',
      sampleText: 'Your church is empty, you are dead.',
      cookieNotice: 'Your language and font size preferences are stored and applied automatically.',
      close: 'Close',
    },
    // Share modal
    share: {
      title: 'Share track',
      subtitle: 'Clean direct link to this track',
      version: 'Version:',
      musicMp3: 'Music (MP3)',
      linkLabel: 'Link to track:',
      copied: 'Link copied to clipboard!',
      copyLink: 'Copy link to clipboard',
      shareWhatsApp: 'Share directly via WhatsApp',
      shareApp: 'Share via app...',
      listenTo: (title: string, album: string) => `Listen to "${title}" (${album}) by Paul van Geenen:`,
      close: 'Close',
    },
    shareModal: {
      title: 'Share Track',
      subtitle: 'Clean direct link to this track',
      version: 'Version:',
      musicMp3: 'Music (MP3)',
      linkLabel: 'Link to track:',
      copied: 'Link copied to clipboard!',
      copyLink: 'Copy link to clipboard',
      whatsappShare: 'Share directly via WhatsApp',
      nativeShare: 'Share via app...',
    },
    // Fullscreen floating desktop controls
    fullscreenNav: {
      albums: 'Albums',
      tracks: 'Tracks',
      player: 'Player',
      backToIphone: 'Back to iPhone simulator',
    }
  }
};
