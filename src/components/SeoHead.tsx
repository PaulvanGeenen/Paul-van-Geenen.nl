import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { BOOKS } from '../data/books';

const CANONICAL_ORIGIN = 'https://lionbooks.nl';

function setMeta(name: string, content: string) {
  let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(url: string) {
  let el = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', url);
}

export function SeoHead() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const cleanPath = pathname.replace(/\/+$/, '') || '/';
    const lower = cleanPath.toLowerCase();

    if (lower.startsWith('/beheer') || lower.startsWith('/admin')) {
      document.title = 'Beheer | Lion Books Publishing';
      setMeta('robots', 'noindex, nofollow');
      setCanonical(`${CANONICAL_ORIGIN}${cleanPath}`);
      return;
    }

    setMeta('robots', 'index, follow');

    let title = 'Lion Books Publishing | Boeken & Muziek van Paul van Geenen (ROAR)';
    let description =
      'Officiële website van schrijver en muzikant Paul van Geenen (ROAR). Ontdek de vierdelige boekenreeks Koester het Leven, De Geboorte van de Leeuw en De Echo — inclusief interactieve QR-code soundtracks.';
    let canonical = `${CANONICAL_ORIGIN}${cleanPath === '/' ? '/' : cleanPath}`;

    if (lower === '/boeken') {
      title = 'Boeken van Paul van Geenen | Lion Books Publishing';
      description =
        'Ontdek alle vier waargebeurde boeken van Paul van Geenen: Koester het Leven (deel 1 & 2), De Geboorte van de Leeuw en De Echo — met soundtracks en QR-codes.';
    } else if (lower.startsWith('/boeken/')) {
      const slug = lower.slice('/boeken/'.length);
      const book = BOOKS.find(b => b.slug.toLowerCase() === slug);
      if (book) {
        title = `${book.title} — Paul van Geenen | Lion Books Publishing`;
        description = `${book.teaser} ${book.description[0] ?? ''}`.trim().slice(0, 180);
      }
    } else if (lower.startsWith('/inkijkexemplaar')) {
      title = 'Inkijkexemplaar — De Geboorte van de Leeuw | Paul van Geenen';
      description =
        'Lees het inkijkexemplaar van "De Geboorte van de Leeuw" — inclusief proloog en de eerste drie hoofdstukken.';
    } else if (lower === '/de-echo') {
      title = 'De Echo — Achter de schermen & Soundtracks | Paul van Geenen';
      description =
        'Ontdek de verhalen achter de hoofdstukken van De Echo: De leeuw in de kerk, Luna als eigen personage en Hoofdstuk 10 – De Demon ontwaakt.';
    } else if (lower === '/fragmenten') {
      title = 'Leesfragmenten — Boeken van Paul van Geenen | Lion Books Publishing';
      description =
        'Lees exclusieve fragmenten uit Koester het Leven (deel 1 & 2) en De Echo van Paul van Geenen.';
    } else if (lower === '/over-mij') {
      title = 'Over Paul van Geenen — Schrijver & Muzikant (ROAR) | Lion Books Publishing';
      description =
        'Biografie van Paul van Geenen: geboren in 1965, organist, auteur van de vierdelige boekenreeks Koester het Leven / De Echo en muzikant achter ROAR.';
    } else if (lower === '/contact') {
      title = 'Contact | Paul van Geenen — Lion Books Publishing';
      description =
        'Neem contact op met Paul van Geenen (Lion Books Publishing / ROAR) voor vragen over de boeken, muziek of lezingen.';
    } else if (lower === '/mri-scan') {
      title = 'MRI-scan — Koester het Leven | Paul van Geenen';
      description =
        'Interactieve achtergrond bij het boek Koester het Leven: de weg ernaartoe van Paul van Geenen.';
    } else if (lower === '/privacy') {
      title = 'Privacybeleid | Lion Books Publishing';
      description = 'Privacybeleid van Lion Books Publishing / Paul van Geenen.';
    } else if (lower.startsWith('/logboek')) {
      title = 'Logboek | Paul van Geenen — Lion Books Publishing';
      description =
        'Actuele aantekeningen en updates van schrijver en muzikant Paul van Geenen rondom zijn boeken en muziek.';
    } else if (lower.startsWith('/music') || lower.startsWith('/@music')) {
      const params = new URLSearchParams(search);
      const albumParam = params.get('album');
      if (albumParam) {
        title = `${albumParam} — ROAR | Lion Books`;
        description = `Luister naar het album "${albumParam}" op Lion Books.`;
        canonical = `${CANONICAL_ORIGIN}/music?album=${encodeURIComponent(albumParam)}`;
      } else {
        title = 'Muziek & Soundtracks — Paul van Geenen & ROAR | Lion Books';
        description =
          'Beluister alle albums en boek-soundtracks van Paul van Geenen en ROAR via Lion Books Publishing.';
      }
    }

    document.title = title;
    setMeta('description', description);
    setCanonical(canonical);
  }, [pathname, search]);

  return null;
}
