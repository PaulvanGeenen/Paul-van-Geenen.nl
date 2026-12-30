import { useEffect, useState } from 'react';
import { Cookie } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { getInitialMusicLanguage } from '../lib/musicTranslations';

const ACK_KEY = 'pv_cookie_notice_ack_v1';

export function CookieNotice() {
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(false);
  const [lang, setLang] = useState<'nl' | 'en'>(() =>
    getInitialMusicLanguage() === 'nl' ? 'nl' : 'en'
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const ack = localStorage.getItem(ACK_KEY);
      if (!ack) {
        setVisible(true);
      }
    } catch {}
    setLang(getInitialMusicLanguage() === 'nl' ? 'nl' : 'en');
  }, [pathname]);

  const lower = pathname.toLowerCase();
  if (
    !visible ||
    lower.startsWith('/beheer') ||
    lower.startsWith('/tolk') ||
    lower.startsWith('/ai-art') ||
    lower.startsWith('/de-echo/ai-gruwelen') ||
    lower.startsWith('/qr/') ||
    lower.startsWith('/qrcode/') ||
    lower.startsWith('/scan/')
  ) {
    return null;
  }

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(ACK_KEY, '1');
    } catch {}
  };

  return (
    <div className="fixed bottom-4 left-4 z-40 max-w-sm rounded-2xl bg-[#14110e]/95 border border-earth-gold/30 backdrop-blur-md shadow-2xl px-4 py-3 text-xs text-earth-light/85 flex items-center gap-3">
      <Cookie className="w-4 h-4 text-earth-gold shrink-0" />
      <p className="leading-snug flex-1">
        {lang === 'nl'
          ? 'Deze site gebruikt alleen functionele opslag (geen trackingcookies). '
          : 'This site uses functional storage only (no tracking cookies). '}
        <Link to="/cookies" className="text-earth-gold underline hover:text-white">
          {lang === 'nl' ? 'Cookiebeleid' : 'Cookie Policy'}
        </Link>
      </p>
      <button
        type="button"
        onClick={dismiss}
        className="shrink-0 px-3 py-1.5 rounded-lg bg-earth-gold hover:bg-amber-400 text-black font-bold text-[11px] transition-colors cursor-pointer"
      >
        {lang === 'nl' ? 'Begrepen' : 'Got it'}
      </button>
    </div>
  );
}
