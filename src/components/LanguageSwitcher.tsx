import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { MusicLanguage } from '../lib/musicTranslations';

interface LanguageOption {
  code: MusicLanguage;
  label: string;
}

const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'nl', label: 'Nederlands' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'fr', label: 'Français' },
  { code: 'pt', label: 'Português' },
  { code: 'it', label: 'Italiano' },
];

export function FlagIcon({ code, className = 'w-4 h-3' }: { code: MusicLanguage; className?: string }) {
  const base = `${className} rounded-[2px] overflow-hidden shrink-0 shadow-sm ring-1 ring-white/15`;

  switch (code) {
    case 'nl':
      return (
        <svg viewBox="0 0 3 2" className={base} aria-hidden="true">
          <rect width="3" height="2" fill="#21468B" />
          <rect width="3" height="1.333" fill="#FFF" />
          <rect width="3" height="0.667" fill="#AE1C28" />
        </svg>
      );
    case 'de':
      return (
        <svg viewBox="0 0 3 2" className={base} aria-hidden="true">
          <rect width="3" height="2" fill="#FFCE00" />
          <rect width="3" height="1.333" fill="#DD0000" />
          <rect width="3" height="0.667" fill="#000000" />
        </svg>
      );
    case 'fr':
      return (
        <svg viewBox="0 0 3 2" className={base} aria-hidden="true">
          <rect width="1" height="2" x="0" fill="#002395" />
          <rect width="1" height="2" x="1" fill="#FFFFFF" />
          <rect width="1" height="2" x="2" fill="#ED2939" />
        </svg>
      );
    case 'it':
      return (
        <svg viewBox="0 0 3 2" className={base} aria-hidden="true">
          <rect width="1" height="2" x="0" fill="#009246" />
          <rect width="1" height="2" x="1" fill="#FFFFFF" />
          <rect width="1" height="2" x="2" fill="#CE2B37" />
        </svg>
      );
    case 'es':
      return (
        <svg viewBox="0 0 3 2" className={base} aria-hidden="true">
          <rect width="3" height="2" fill="#AA151B" />
          <rect width="3" height="1" y="0.5" fill="#F1BF00" />
        </svg>
      );
    case 'pt':
      return (
        <svg viewBox="0 0 3 2" className={base} aria-hidden="true">
          <rect width="3" height="2" fill="#FF0000" />
          <rect width="1.2" height="2" x="0" fill="#006600" />
          <circle cx="1.2" cy="1" r="0.38" fill="#FFCC00" />
        </svg>
      );
    case 'en':
    default:
      return (
        <svg viewBox="0 0 60 30" className={base} aria-hidden="true">
          <clipPath id="uk-clip">
            <rect width="60" height="30" />
          </clipPath>
          <g clipPath="url(#uk-clip)">
            <rect width="60" height="30" fill="#012169" />
            <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFF" strokeWidth="6" />
            <path d="M0,0 L60,30 M60,0 L0,30" stroke="#C8102E" strokeWidth="3.2" />
            <path d="M30,0 V30 M0,15 H60" stroke="#FFF" strokeWidth="10" />
            <path d="M30,0 V30 M0,15 H60" stroke="#C8102E" strokeWidth="6" />
          </g>
        </svg>
      );
  }
}

interface LanguageSwitcherProps {
  lang: MusicLanguage;
  onSelect: (lang: MusicLanguage) => void;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  onAction?: () => void;
}

export function LanguageSwitcher({
  lang,
  onSelect,
  align = 'right',
  size = 'sm',
  onAction,
}: LanguageSwitcherProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const current = LANGUAGE_OPTIONS.find((o) => o.code === lang) || LANGUAGE_OPTIONS[0];

  return (
    <div ref={wrapRef} className="relative inline-block shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Taal kiezen / Choose language"
        title={current.label}
        className={`inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 hover:bg-white/10 hover:border-white/25 text-earth-light/80 hover:text-white transition-all cursor-pointer backdrop-blur-md ${
          size === 'md' ? 'px-3 py-1.5 text-xs' : 'px-2.5 py-1.5 text-[11px]'
        }`}
      >
        <FlagIcon code={lang} className={size === 'md' ? 'w-4 h-3' : 'w-3.5 h-2.5'} />
        <span className="font-mono uppercase tracking-wider text-[10px] opacity-85">
          {lang}
        </span>
        <ChevronDown
          className={`w-3 h-3 opacity-55 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Languages"
          className={`absolute z-50 mt-2 w-40 rounded-xl bg-[#14110e]/95 border border-white/15 backdrop-blur-xl shadow-2xl p-1.5 space-y-0.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = opt.code === lang;
            return (
              <button
                key={opt.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={(e) => {
                  e.stopPropagation();
                  onAction?.();
                  onSelect(opt.code);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  active
                    ? 'bg-earth-gold/15 text-earth-gold font-semibold'
                    : 'text-earth-light/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <FlagIcon code={opt.code} className="w-4 h-3" />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
