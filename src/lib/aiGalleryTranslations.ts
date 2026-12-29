import { MusicLanguage } from './musicTranslations';

export interface AiGalleryText {
  backToBehind: string;
  title: string;
  subtitle: string;
  imageSingular: string;
  imagePlural: string;
  loading: string;
  empty: string;
  warningTitle: string;
  warningBody: string;
  warningBtn: (count: number) => string;
  likeTitle: string;
  downloadLabel: string;
  downloadTitle: string;
  closeLabel: string;
  prevLabel: string;
  nextLabel: string;
  zoomInTitle: string;
  zoomOutTitle: string;
  zoomResetTitle: string;
  hintTouchIdle: string;
  hintTouchZoomed: string;
  hintDesktopIdle: string;
  hintDesktopZoomed: string;
  playTitle: string;
  pauseTitle: string;
  prevTrackTitle: string;
  nextTrackTitle: string;
  muteTitle: string;
  unmuteTitle: string;
}

export const aiGalleryTranslations: Record<MusicLanguage, AiGalleryText> = {
  nl: {
    backToBehind: 'Terug naar Achter de Schermen',
    title: 'Wanneer het beeld ontspoort',
    subtitle:
      'Een verzameling van ruwe, onbedoelde resultaten die ontstonden tijdens het werken met AI-beeldgeneratoren — misvormde gedaantes en bizarre vergissingen die zo vreemd zijn dat ze bijna een eigen, duistere kunstvorm vormen.',
    imageSingular: 'beeld',
    imagePlural: 'beelden',
    loading: 'Galerij laden…',
    empty: 'Er zijn nog geen beelden toegevoegd aan dit overzicht.',
    warningTitle: 'Waarschuwing: confronterende beelden',
    warningBody:
      'Deze galerij bevat gruwelijke, vervormde en soms verontrustende AI-afbeeldingen — directe voorbeelden van hoe het ook helemaal mis kan gaan. Bekijk dit overzicht alleen als je daar tegen kunt.',
    warningBtn: (count) => `Ik begrijp het — toon alle ${count} beelden`,
    likeTitle: 'Vind ik leuk',
    downloadLabel: 'Downloaden',
    downloadTitle: 'Afbeelding downloaden',
    closeLabel: 'Sluiten',
    prevLabel: 'Vorige',
    nextLabel: 'Volgende',
    zoomInTitle: 'Inzoomen (+)',
    zoomOutTitle: 'Uitzoomen (-)',
    zoomResetTitle: 'Zoom resetten (0)',
    hintTouchIdle: 'Tip: spreid 2 vingers (of dubbeltik) om in te zoomen',
    hintTouchZoomed: 'Sleep met 1 vinger • Spreid 2 vingers om te zoomen',
    hintDesktopIdle: 'Tip: gebruik je muiswiel om in en uit te zoomen',
    hintDesktopZoomed: 'Sleep om te verplaatsen • Muiswiel om in/uit te zoomen',
    playTitle: 'Afspelen',
    pauseTitle: 'Pauzeren',
    prevTrackTitle: 'Vorige nummer',
    nextTrackTitle: 'Volgende nummer',
    muteTitle: 'Geluid uit',
    unmuteTitle: 'Geluid aan',
  },
  en: {
    backToBehind: 'Back to Behind the Scenes',
    title: 'When the Image Derails',
    subtitle:
      'A collection of raw, unintended results created while working with AI image generators — distorted figures and bizarre mistakes so strange they almost form a dark art style of their own.',
    imageSingular: 'image',
    imagePlural: 'images',
    loading: 'Loading gallery…',
    empty: 'No images have been added to this collection yet.',
    warningTitle: 'Warning: confronting images',
    warningBody:
      'This gallery contains gruesome, distorted, and sometimes disturbing AI images — direct examples of how things can go completely wrong. View only if you are comfortable with this.',
    warningBtn: (count) => `I understand — show all ${count} images`,
    likeTitle: 'Like',
    downloadLabel: 'Download',
    downloadTitle: 'Download image',
    closeLabel: 'Close',
    prevLabel: 'Previous',
    nextLabel: 'Next',
    zoomInTitle: 'Zoom in (+)',
    zoomOutTitle: 'Zoom out (-)',
    zoomResetTitle: 'Reset zoom (0)',
    hintTouchIdle: 'Tip: pinch with 2 fingers (or double-tap) to zoom in',
    hintTouchZoomed: 'Drag with 1 finger • Pinch with 2 fingers to zoom',
    hintDesktopIdle: 'Tip: use your mouse wheel to zoom in and out',
    hintDesktopZoomed: 'Drag to move • Mouse wheel to zoom in/out',
    playTitle: 'Play',
    pauseTitle: 'Pause',
    prevTrackTitle: 'Previous track',
    nextTrackTitle: 'Next track',
    muteTitle: 'Mute',
    unmuteTitle: 'Unmute',
  },
  es: {
    backToBehind: 'Volver a Detrás de escena',
    title: 'Cuando la imagen se descarrila',
    subtitle:
      'Una colección de resultados crudos e inesperados que surgieron al trabajar con generadores de imágenes con IA — figuras distorsionadas y errores tan extraños que casi forman su propio arte oscuro.',
    imageSingular: 'imagen',
    imagePlural: 'imágenes',
    loading: 'Cargando galería…',
    empty: 'Aún no se han añadido imágenes a esta colección.',
    warningTitle: 'Advertencia: imágenes fuertes',
    warningBody:
      'Esta galería contiene imágenes generadas por IA grotescas, distorsionadas y a veces inquietantes. Mírala solo si te sientes cómodo con este tipo de contenido.',
    warningBtn: (count) => `Entendido — mostrar las ${count} imágenes`,
    likeTitle: 'Me gusta',
    downloadLabel: 'Descargar',
    downloadTitle: 'Descargar imagen',
    closeLabel: 'Cerrar',
    prevLabel: 'Anterior',
    nextLabel: 'Siguiente',
    zoomInTitle: 'Acercar (+)',
    zoomOutTitle: 'Alejar (-)',
    zoomResetTitle: 'Restablecer zoom (0)',
    hintTouchIdle: 'Consejo: separa 2 dedos (o toca dos veces) para acercar',
    hintTouchZoomed: 'Arrastra con 1 dedo • Pellizca con 2 dedos para hacer zoom',
    hintDesktopIdle: 'Consejo: usa la rueda del ratón para acercar y alejar',
    hintDesktopZoomed: 'Arrastra para mover • Rueda del ratón para hacer zoom',
    playTitle: 'Reproducir',
    pauseTitle: 'Pausar',
    prevTrackTitle: 'Pista anterior',
    nextTrackTitle: 'Siguiente pista',
    muteTitle: 'Silenciar',
    unmuteTitle: 'Activar sonido',
  },
  de: {
    backToBehind: 'Zurück zu Hinter den Kulissen',
    title: 'Wenn das Bild entgleist',
    subtitle:
      'Eine Sammlung roher, unbeabsichtigter Ergebnisse aus der Arbeit mit KI-Bildgeneratoren — verzerrte Gestalten und bizarre Fehler, die fast eine eigene dunkle Kunstform bilden.',
    imageSingular: 'Bild',
    imagePlural: 'Bilder',
    loading: 'Galerie wird geladen…',
    empty: 'Noch keine Bilder in dieser Sammlung vorhanden.',
    warningTitle: 'Warnung: verstörende Bilder',
    warningBody:
      'Diese Galerie enthält grausame, verzerrte und teils verstörende KI-Bilder. Bitte nur ansehen, wenn du damit umgehen kannst.',
    warningBtn: (count) => `Verstanden — alle ${count} Bilder zeigen`,
    likeTitle: 'Gefällt mir',
    downloadLabel: 'Herunterladen',
    downloadTitle: 'Bild herunterladen',
    closeLabel: 'Schließen',
    prevLabel: 'Zurück',
    nextLabel: 'Weiter',
    zoomInTitle: 'Vergrößern (+)',
    zoomOutTitle: 'Verkleinern (-)',
    zoomResetTitle: 'Zoom zurücksetzen (0)',
    hintTouchIdle: 'Tipp: Mit 2 Fingern aufziehen (oder doppeltippen) zum Zoomen',
    hintTouchZoomed: 'Mit 1 Finger ziehen • Mit 2 Fingern zoomen',
    hintDesktopIdle: 'Tipp: Mausrad zum Vergrößern und Verkleinern nutzen',
    hintDesktopZoomed: 'Ziehen zum Bewegen • Mausrad zum Zoomen',
    playTitle: 'Abspielen',
    pauseTitle: 'Pause',
    prevTrackTitle: 'Vorheriger Titel',
    nextTrackTitle: 'Nächster Titel',
    muteTitle: 'Stumm',
    unmuteTitle: 'Ton an',
  },
  fr: {
    backToBehind: 'Retour aux Coulisses',
    title: "Quand l'image déraille",
    subtitle:
      "Une collection de résultats bruts et inattendus créés avec des générateurs d'images IA — des silhouettes déformées et des erreurs si étranges qu'elles forment presque un art sombre à part entière.",
    imageSingular: 'image',
    imagePlural: 'images',
    loading: 'Chargement de la galerie…',
    empty: "Aucune image n'a encore été ajoutée à cette collection.",
    warningTitle: 'Avertissement : images choquantes',
    warningBody:
      'Cette galerie contient des images IA grotesques, déformées et parfois troublantes. Ne la consultez que si vous êtes à l’aise avec ce contenu.',
    warningBtn: (count) => `Je comprends — afficher les ${count} images`,
    likeTitle: "J'aime",
    downloadLabel: 'Télécharger',
    downloadTitle: "Télécharger l'image",
    closeLabel: 'Fermer',
    prevLabel: 'Précédent',
    nextLabel: 'Suivant',
    zoomInTitle: 'Zoomer (+)',
    zoomOutTitle: 'Dézoomer (-)',
    zoomResetTitle: 'Réinitialiser le zoom (0)',
    hintTouchIdle: 'Astuce : écartez 2 doigts (ou double-tapez) pour zoomer',
    hintTouchZoomed: 'Glissez avec 1 doigt • Pincez avec 2 doigts pour zoomer',
    hintDesktopIdle: 'Astuce : utilisez la molette de la souris pour zoomer',
    hintDesktopZoomed: 'Glissez pour déplacer • Molette pour zoomer',
    playTitle: 'Lire',
    pauseTitle: 'Pause',
    prevTrackTitle: 'Piste précédente',
    nextTrackTitle: 'Piste suivante',
    muteTitle: 'Couper le son',
    unmuteTitle: 'Activer le son',
  },
  pt: {
    backToBehind: 'Voltar para Bastidores',
    title: 'Quando a imagem sai dos trilhos',
    subtitle:
      'Uma coleção de resultados crus e inesperados criados com geradores de imagens de IA — figuras distorcidas e erros tão estranhos que quase formam uma arte sombria própria.',
    imageSingular: 'imagem',
    imagePlural: 'imagens',
    loading: 'Carregando galeria…',
    empty: 'Nenhuma imagem foi adicionada ainda.',
    warningTitle: 'Aviso: imagens fortes',
    warningBody:
      'Esta galeria contém imagens de IA grotescas, distorcidas e às vezes perturbadoras. Veja apenas se estiver confortável.',
    warningBtn: (count) => `Entendi — mostrar todas as ${count} imagens`,
    likeTitle: 'Curtir',
    downloadLabel: 'Baixar',
    downloadTitle: 'Baixar imagem',
    closeLabel: 'Fechar',
    prevLabel: 'Anterior',
    nextLabel: 'Próxima',
    zoomInTitle: 'Aproximar (+)',
    zoomOutTitle: 'Afastar (-)',
    zoomResetTitle: 'Redefinir zoom (0)',
    hintTouchIdle: 'Dica: afaste 2 dedos (ou toque duas vezes) para dar zoom',
    hintTouchZoomed: 'Arraste com 1 dedo • Use 2 dedos para dar zoom',
    hintDesktopIdle: 'Dica: use a roda do mouse para aproximar e afastar',
    hintDesktopZoomed: 'Arraste para mover • Roda do mouse para dar zoom',
    playTitle: 'Tocar',
    pauseTitle: 'Pausar',
    prevTrackTitle: 'Faixa anterior',
    nextTrackTitle: 'Próxima faixa',
    muteTitle: 'Silenciar',
    unmuteTitle: 'Ativar som',
  },
  it: {
    backToBehind: 'Torna a Dietro le quinte',
    title: "Quando l'immagine deraglia",
    subtitle:
      'Una raccolta di risultati grezzi e inattesi nati lavorando con generatori di immagini IA — figure distorte ed errori così bizzarri da formare quasi una propria arte oscura.',
    imageSingular: 'immagine',
    imagePlural: 'immagini',
    loading: 'Caricamento galleria…',
    empty: 'Nessuna immagine ancora aggiunta.',
    warningTitle: 'Avviso: immagini forti',
    warningBody:
      'Questa galleria contiene immagini IA grottesche, distorte e talvolta inquietanti. Guardala solo se te la senti.',
    warningBtn: (count) => `Ho capito — mostra tutte le ${count} immagini`,
    likeTitle: 'Mi piace',
    downloadLabel: 'Scarica',
    downloadTitle: 'Scarica immagine',
    closeLabel: 'Chiudi',
    prevLabel: 'Precedente',
    nextLabel: 'Successivo',
    zoomInTitle: 'Ingrandisci (+)',
    zoomOutTitle: 'Riduci (-)',
    zoomResetTitle: 'Reimposta zoom (0)',
    hintTouchIdle: 'Suggerimento: allarga 2 dita (o doppio tocco) per ingrandire',
    hintTouchZoomed: 'Trascina con 1 dito • Pizzica con 2 dita per lo zoom',
    hintDesktopIdle: 'Suggerimento: usa la rotella del mouse per ingrandire e ridurre',
    hintDesktopZoomed: 'Trascina per spostare • Rotella del mouse per lo zoom',
    playTitle: 'Riproduci',
    pauseTitle: 'Pausa',
    prevTrackTitle: 'Brano precedente',
    nextTrackTitle: 'Brano successivo',
    muteTitle: 'Disattiva audio',
    unmuteTitle: 'Attiva audio',
  },
};
