import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, Globe, Scale, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getCurrentDomainLabel, getCurrentDomainUrl } from '../utils/domain';
import { getUserGeoLocation } from '../lib/analytics';
import { getStoredMusicLanguage, isCountryNlOrBe } from '../lib/musicTranslations';

export function Terms() {
  const domainLabel = getCurrentDomainLabel();
  const domainUrl = getCurrentDomainUrl();

  const [lang, setLang] = useState<'nl' | 'en'>(() => {
    const stored = getStoredMusicLanguage();
    if (stored) return stored === 'nl' ? 'nl' : 'en';
    return 'nl';
  });

  useEffect(() => {
    let isMounted = true;
    if (getStoredMusicLanguage()) return;
    getUserGeoLocation()
      .then((geo) => {
        if (!isMounted || !geo?.country) return;
        setLang(isCountryNlOrBe(geo.country) ? 'nl' : 'en');
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <div className="bg-[#1a1715] text-earth-light min-h-screen py-12 px-6 md:px-12 lg:px-24">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-8 pb-6 border-b border-earth-clay/20">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm text-earth-gold hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{lang === 'nl' ? 'Terug naar website' : 'Back to website'}</span>
          </Link>

          <div className="flex items-center gap-2 bg-black/40 border border-earth-clay/30 p-1 rounded-xl text-xs font-mono">
            <span className="px-2 text-earth-light/60 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-earth-gold" />
              <span className="hidden sm:inline">Taal / Language:</span>
            </span>
            <button
              type="button"
              onClick={() => setLang('nl')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                lang === 'nl'
                  ? 'bg-earth-gold text-black shadow'
                  : 'text-earth-light/70 hover:text-white'
              }`}
            >
              Nederlands (NL)
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`px-3 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                lang === 'en'
                  ? 'bg-earth-gold text-black shadow'
                  : 'text-earth-light/70 hover:text-white'
              }`}
            >
              English (EN)
            </button>
          </div>
        </div>

        <div className="space-y-8">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-earth-gold/10 border border-earth-gold/30 text-earth-gold text-xs font-mono">
              <Scale className="w-3.5 h-3.5" />
              <span>{lang === 'nl' ? 'Algemene voorwaarden' : 'Terms & Conditions'}</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-serif text-white">
              {lang === 'nl'
                ? `Algemene voorwaarden – ${domainLabel}`
                : `Terms & Conditions – ${domainLabel}`}
            </h1>
            <p className="text-sm text-earth-light/70">
              {lang === 'nl'
                ? 'Laatst bijgewerkt: december 2026'
                : 'Last updated: December 2026'}
            </p>
          </div>

          <section className="bg-black/30 border border-earth-clay/20 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-earth-gold font-semibold">
              <BookOpen className="w-5 h-5" />
              <h2>
                {lang === 'nl'
                  ? '1. Auteursrecht & intellectueel eigendom'
                  : '1. Copyright & intellectual property'}
              </h2>
            </div>
            <p className="text-sm text-earth-light/85 leading-relaxed">
              {lang === 'nl'
                ? `Alle teksten, boeken, fragmenten, muzieknummers, songteksten, video’s en afbeeldingen op ${domainLabel} (${domainUrl}) zijn eigendom van Paul van Geenen / Lion Books Publishing, tenzij anders vermeld. Zonder voorafgaande schriftelijke toestemming mag inhoud niet commercieel worden verveelvoudigd of verspreid.`
                : `All texts, books, excerpts, music tracks, lyrics, videos, and images on ${domainLabel} (${domainUrl}) are the property of Paul van Geenen / Lion Books Publishing unless stated otherwise. Commercial reproduction or redistribution without prior written permission is not permitted.`}
            </p>
          </section>

          <section className="bg-black/30 border border-earth-clay/20 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-earth-gold font-semibold">
              <Shield className="w-5 h-5" />
              <h2>
                {lang === 'nl'
                  ? '2. Bestellingen & externe links'
                  : '2. Book orders & external links'}
              </h2>
            </div>
            <p className="text-sm text-earth-light/85 leading-relaxed">
              {lang === 'nl'
                ? 'Op deze website vinden geen rechtstreekse betalingen plaats. Eventuele bestellingen van fysieke boeken of e-books verlopen via externe boekhandels en platforms; op die aankopen zijn de voorwaarden en het retourbeleid van de betreffende aanbieder van toepassing.'
                : 'No direct payments are processed on this website. Orders for physical books or e-books take place via external bookstores and platforms, subject to the terms and return policies of those respective providers.'}
            </p>
          </section>

          <section className="bg-black/30 border border-earth-clay/20 rounded-2xl p-6 space-y-3">
            <h2 className="text-earth-gold font-semibold">
              {lang === 'nl' ? '3. Aansprakelijkheid & toepasselijk recht' : '3. Liability & governing law'}
            </h2>
            <p className="text-sm text-earth-light/85 leading-relaxed">
              {lang === 'nl'
                ? 'De inhoud van deze website is met zorg samengesteld, maar aan kennelijke fouten kunnen geen rechten worden ontleend. Op het gebruik van deze website is Nederlands recht van toepassing. Voor vragen kun je contact opnemen via '
                : 'While this website is compiled with care, no rights can be derived from obvious errors. Dutch law applies to the use of this website. For questions, please use our '}
              <Link to="/contact" className="text-earth-gold underline hover:text-white">
                {lang === 'nl' ? 'contactpagina' : 'contact page'}
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
