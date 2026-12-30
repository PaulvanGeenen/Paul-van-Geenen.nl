import { useEffect, useState } from 'react';
import { ArrowLeft, Cookie, Database, Globe, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getCurrentDomainLabel, getCurrentDomainUrl } from '../utils/domain';
import { getUserGeoLocation } from '../lib/analytics';
import { getStoredMusicLanguage, isCountryNlOrBe } from '../lib/musicTranslations';

export function Cookies() {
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
              <Cookie className="w-3.5 h-3.5" />
              <span>{lang === 'nl' ? 'Cookiebeleid' : 'Cookie Policy'}</span>
            </div>
            <h1 className="text-3xl md:text-4xl font-serif text-white">
              {lang === 'nl' ? `Cookiebeleid – ${domainLabel}` : `Cookie Policy – ${domainLabel}`}
            </h1>
            <p className="text-sm text-earth-light/70">
              {lang === 'nl'
                ? 'Laatst bijgewerkt: december 2026'
                : 'Last updated: December 2026'}
            </p>
          </div>

          <section className="bg-black/30 border border-earth-clay/20 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-earth-gold font-semibold">
              <ShieldCheck className="w-5 h-5" />
              <h2>
                {lang === 'nl'
                  ? 'Geen advertentie- of trackingcookies'
                  : 'No advertising or tracking cookies'}
              </h2>
            </div>
            <p className="text-sm text-earth-light/85 leading-relaxed">
              {lang === 'nl'
                ? `${domainLabel} (${domainUrl}) plaatst geen tracking-, marketing- of advertentiecookies van derden (zoals Google Analytics of sociale-mediapixels). Je surfgedrag wordt niet gedeeld met adverteerders.`
                : `${domainLabel} (${domainUrl}) does not place third-party tracking, marketing, or advertising cookies (such as Google Analytics or social media pixels). Your browsing activity is never shared with advertisers.`}
            </p>
          </section>

          <section className="bg-black/30 border border-earth-clay/20 rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-earth-gold font-semibold">
              <Database className="w-5 h-5" />
              <h2>
                {lang === 'nl'
                  ? 'Functionele browser-opslag (localStorage / sessionStorage)'
                  : 'Functional browser storage (localStorage / sessionStorage)'}
              </h2>
            </div>
            <p className="text-sm text-earth-light/85 leading-relaxed">
              {lang === 'nl'
                ? 'Om de website prettig en goed te laten werken gebruiken we uitsluitend strikt functionele opslag in je eigen browser:'
                : 'To keep the website working smoothly, we only use strictly functional storage in your own browser:'}
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-sm text-earth-light/80">
              <li>
                {lang === 'nl'
                  ? 'Taalvoorkeur (zodat een door jou gekozen taal bij een volgend bezoek behouden blijft).'
                  : 'Language preference (so your chosen language is remembered on your next visit).'}
              </li>
              <li>
                {lang === 'nl'
                  ? 'Muziekspeler- en ondertitelvoorkeuren (volume, ondertitelgrootte en voortgang).'
                  : 'Music player and subtitle preferences (volume, subtitle size, and playback state).'}
              </li>
              <li>
                {lang === 'nl'
                  ? 'Notificatie-status voor nieuwe afbeeldingen of likes in de galerij en het eenmalig verbergen van de cookiemelding.'
                  : 'Notification state for new gallery images or likes and remembering that you dismissed this cookie notice.'}
              </li>
            </ul>
          </section>

          <section className="bg-black/30 border border-earth-clay/20 rounded-2xl p-6 space-y-3">
            <h2 className="text-earth-gold font-semibold">
              {lang === 'nl' ? 'Verwijderen of uitschakelen' : 'Deleting or disabling'}
            </h2>
            <p className="text-sm text-earth-light/85 leading-relaxed">
              {lang === 'nl'
                ? 'Je kunt functionele opslag en cookies altijd zelf wissen of blokkeren via de instellingen van je browser. Lees ook ons '
                : 'You can clear or block browser storage and cookies anytime via your browser settings. Please also read our '}
              <Link to="/privacy" className="text-earth-gold underline hover:text-white">
                {lang === 'nl' ? 'Privacybeleid' : 'Privacy Policy'}
              </Link>
              .
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
