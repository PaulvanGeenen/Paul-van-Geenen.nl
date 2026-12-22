import React, { useState, useEffect, useRef } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Music,
  MessageCircle,
  Save,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  X,
  Bold,
  Italic,
  Heading2,
  Sparkles,
  Link2
} from 'lucide-react';
import { cn } from '../lib/utils';
import { FileManager, StorageItem } from './FileManager';
import { CustomFragmentRecord } from '../lib/fragmentEpub';

interface CatalogTrackOption {
  id: string;
  title: string;
  album?: string;
  mp3?: string;
}

const EMPTY_FORM: CustomFragmentRecord = {
  slug: '',
  title: '',
  subtitle: '',
  chapter_title: '',
  author: 'Paul van Geenen',
  publisher: 'Lion Books',
  teaser: '',
  cover_image: '',
  end_image: '',
  body_text: '',
  music_track_id: '',
  music_track_title: '',
  music_track_url: '',
  is_public: 0,
};

export function FragmentsManager() {
  const [apiKey] = useState<string>(() => localStorage.getItem('transip_music_api_key') || 'music-secret-key-paul-2026');
  const [fragments, setFragments] = useState<CustomFragmentRecord[]>([]);
  const [tracks, setTracks] = useState<CatalogTrackOption[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [form, setForm] = useState<CustomFragmentRecord>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'cover' | 'end' | null>(null);

  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showTempStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => {
      setStatusMsg((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  const loadData = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [fragRes, musicRes] = await Promise.all([
        fetch('/api/fragments_database.php?action=list_admin', {
          headers: { 'X-API-Key': apiKey },
          cache: 'no-store',
        }),
        fetch('/api/music_database.php?action=get_catalog', {
          headers: { 'X-API-Key': apiKey },
          cache: 'no-store',
        }).catch(() => null),
      ]);

      if (fragRes.ok) {
        const fragData = await fragRes.json();
        if (fragData?.success && Array.isArray(fragData.fragments)) {
          setFragments(fragData.fragments);
        } else {
          setErrorMsg(fragData?.error || 'Kon fragmenten niet ophalen.');
        }
      } else {
        setErrorMsg('Kon geen verbinding maken met fragments_database.php.');
      }

      if (musicRes && musicRes.ok) {
        const musicData = await musicRes.json();
        if (musicData?.success && Array.isArray(musicData.tracks)) {
          setTracks(
            musicData.tracks.map((t: any) => ({
              id: String(t.id),
              title: String(t.title || ''),
              album: String(t.album || ''),
              mp3: t.mp3 ? String(t.mp3) : '',
            }))
          );
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Netwerkfout bij ophalen van fragmenten.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleStartNew = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
    setErrorMsg(null);
  };

  const handleEdit = (frag: CustomFragmentRecord) => {
    setEditingId(frag.id ?? null);
    setForm({
      ...EMPTY_FORM,
      ...frag,
      music_track_id: frag.music_track_id || '',
      music_track_title: frag.music_track_title || '',
      music_track_url: frag.music_track_url || '',
      is_public: frag.is_public ? 1 : 0,
    });
    setErrorMsg(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!form.title.trim() || !form.body_text.trim()) {
      setErrorMsg('Vul minimaal een titel en de tekst van het fragment in.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        id: editingId,
      };
      const res = await fetch('/api/fragments_database.php?action=save_fragment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setEditingId(data.id ?? editingId);
        setForm((prev) => ({ ...prev, id: data.id, slug: data.slug || prev.slug }));
        showTempStatus(`✓ Opgeslagen! Deellink klaar: https://lionbooks.nl/fragment/${data.slug}`);
        await loadData();
      } else {
        setErrorMsg(data?.error || 'Opslaan mislukt.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Netwerkfout bij opslaan.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (frag: CustomFragmentRecord) => {
    if (!frag.id) return;
    if (!window.confirm(`Weet je zeker dat je "${frag.title}" wilt verwijderen?`)) return;
    try {
      const res = await fetch('/api/fragments_database.php?action=delete_fragment', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': apiKey,
        },
        body: JSON.stringify({ id: frag.id }),
      });
      const data = await res.json();
      if (data?.success) {
        if (editingId === frag.id) {
          handleStartNew();
        }
        showTempStatus(`Fragment "${frag.title}" verwijderd.`);
        await loadData();
      }
    } catch {
      setErrorMsg('Kon fragment niet verwijderen.');
    }
  };

  const getShareUrl = (slug: string) => `https://lionbooks.nl/fragment/${encodeURIComponent(slug)}`;

  const copyLink = (slug: string) => {
    navigator.clipboard.writeText(getShareUrl(slug)).catch(() => {});
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug((p) => (p === slug ? null : p)), 2500);
  };

  const insertFormatting = (prefix: string, suffix: string, placeholder: string) => {
    const el = bodyTextareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    const val = form.body_text || '';
    const selected = val.slice(start, end) || placeholder;
    const nextVal = val.slice(0, start) + prefix + selected + suffix + val.slice(end);
    setForm((prev) => ({ ...prev, body_text: nextVal }));
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    }, 10);
  };

  const handlePickerSelect = (items: StorageItem[]) => {
    const picked = items[0];
    if (picked?.url) {
      if (pickerTarget === 'cover') {
        setForm((prev) => ({ ...prev, cover_image: picked.url }));
      } else if (pickerTarget === 'end') {
        setForm((prev) => ({ ...prev, end_image: picked.url }));
      }
    }
    setPickerTarget(null);
  };

  return (
    <div className="space-y-8">
      {/* HEADER */}
      <div className="bg-gradient-to-br from-[#1d1915] to-[#141210] border border-earth-gold/30 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-earth-gold/15 border border-earth-gold/30 text-earth-gold">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-2xl font-serif text-white font-bold">
              Fragmenten &amp; Verhalen Studio (eBook)
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-earth-light/65 max-w-3xl leading-relaxed">
            Schrijf losse teksten of boekfragmenten. De website maakt er automatisch een compleet Apple Books-achtig boekje van (voorblad, titelpagina, copyrightpagina, jouw tekst met grote gekleurde beginletter, optionele muziekknop en full-page eind-illustratie) met eigen deellink voor socials.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleStartNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-earth-gold hover:bg-amber-400 text-black text-xs font-bold transition-all cursor-pointer shadow-lg"
          >
            <Plus className="w-4 h-4" />
            <span>Nieuw fragment</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-300 p-4 rounded-xl text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button type="button" onClick={() => setErrorMsg(null)} className="text-xs underline cursor-pointer">
            Sluiten
          </button>
        </div>
      )}

      {statusMsg && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 p-4 rounded-xl text-sm font-medium flex items-center gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* EDITOR */}
      <form onSubmit={handleSave} className="bg-[#181818] border border-white/10 rounded-2xl p-6 space-y-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
          <h3 className="text-lg font-serif font-bold text-white flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-earth-gold" />
            <span>{editingId ? `Bewerken: "${form.title || 'Fragment'}"` : 'Nieuw eBook-fragment schrijven'}</span>
          </h3>

          {editingId && form.slug && (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/fragment/${encodeURIComponent(form.slug)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-earth-gold/35 text-xs font-bold text-earth-gold transition-colors"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Bekijk als eBook</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <button
                type="button"
                onClick={() => copyLink(form.slug)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-earth-gold/15 hover:bg-earth-gold/25 border border-earth-gold/35 text-xs font-bold text-earth-gold transition-colors cursor-pointer"
              >
                {copiedSlug === form.slug ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSlug === form.slug ? 'Link gekopieerd!' : 'Kopieer deellink'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Titel, Ondertitel, Auteur, Uitgever */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
              Titel (op titelpagina &amp; socials) *
            </label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="bijv. Kerstavond in de kerk"
              className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-earth-gold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
              Ondertitel (op titelpagina)
            </label>
            <input
              type="text"
              value={form.subtitle || ''}
              onChange={(e) => setForm({ ...form, subtitle: e.target.value })}
              placeholder="bijv. Fragment uit: De Echo"
              className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-earth-gold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
              Hoofdstukkop boven het verhaal (optioneel)
            </label>
            <input
              type="text"
              value={form.chapter_title || ''}
              onChange={(e) => setForm({ ...form, chapter_title: e.target.value })}
              placeholder="Laat leeg om de titel te gebruiken (of gebruik ## Kopjes in de tekst)"
              className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-earth-gold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
              URL-naam / slug (optioneel)
            </label>
            <div className="flex items-center bg-black/40 border border-white/15 rounded-xl px-3 py-2.5 text-xs">
              <span className="text-earth-light/40 font-mono shrink-0 mr-1">/fragment/</span>
              <input
                type="text"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="wordt-automatisch-gemaakt"
                className="w-full bg-transparent text-earth-gold font-mono focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
              Auteur
            </label>
            <input
              type="text"
              value={form.author || 'Paul van Geenen'}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
              className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-earth-gold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
              Uitgeverij (onder Lion Books logo)
            </label>
            <input
              type="text"
              value={form.publisher || 'Lion Books'}
              onChange={(e) => setForm({ ...form, publisher: e.target.value })}
              className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-earth-gold"
            />
          </div>
        </div>

        {/* Voorblad & Eind-illustratie */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-white/10">
          {/* Voorblad */}
          <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-earth-gold uppercase tracking-wider flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Voorblad (Cover + WhatsApp/Facebook)</span>
              </label>
              <button
                type="button"
                onClick={() => setPickerTarget('cover')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-earth-gold/15 hover:bg-earth-gold/25 border border-earth-gold/35 text-xs font-bold text-earth-gold cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Kies / Upload</span>
              </button>
            </div>
            <input
              type="text"
              value={form.cover_image || ''}
              onChange={(e) => setForm({ ...form, cover_image: e.target.value })}
              placeholder="/images/...jpg (kies via bibliotheek of plak pad)"
              className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-earth-gold"
            />
            {form.cover_image && (
              <div className="relative w-24 h-32 rounded-lg overflow-hidden border border-white/15 bg-black">
                <img
                  src={form.cover_image}
                  alt="Voorblad"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, cover_image: '' })}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:text-red-400 cursor-pointer"
                  title="Verwijder voorblad"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>

          {/* Eind-illustratie */}
          <div className="bg-black/30 border border-white/10 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-earth-gold uppercase tracking-wider flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Eind-illustratie (Full page aan het eind)</span>
              </label>
              <button
                type="button"
                onClick={() => setPickerTarget('end')}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-earth-gold/15 hover:bg-earth-gold/25 border border-earth-gold/35 text-xs font-bold text-earth-gold cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Kies / Upload</span>
              </button>
            </div>
            <input
              type="text"
              value={form.end_image || ''}
              onChange={(e) => setForm({ ...form, end_image: e.target.value })}
              placeholder="Optioneel: afbeelding die paginagroot na het verhaal komt"
              className="w-full bg-black/50 border border-white/10 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-earth-gold"
            />
            {form.end_image && (
              <div className="relative w-24 h-32 rounded-lg overflow-hidden border border-white/15 bg-black">
                <img
                  src={form.end_image}
                  alt="Eind-illustratie"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <button
                  type="button"
                  onClick={() => setForm({ ...form, end_image: '' })}
                  className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:text-red-400 cursor-pointer"
                  title="Verwijder eind-illustratie"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Zichtbaarheid & Optionele Muziek */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-white/10">
          <div className="space-y-2">
            <label className="text-xs font-bold text-earth-light/70 uppercase tracking-wider block">
              Zichtbaarheid
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, is_public: 0 })}
                className={cn(
                  'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2',
                  !form.is_public
                    ? 'bg-earth-gold/15 border-earth-gold text-white font-bold'
                    : 'bg-black/30 border-white/10 text-earth-light/65 hover:border-white/25'
                )}
              >
                <Link2 className="w-4 h-4 text-earth-gold shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs">Alleen via deellink</div>
                  <div className="text-[10px] font-normal text-earth-light/55">
                    Niet op de site, alleen via jouw directe link
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setForm({ ...form, is_public: 1 })}
                className={cn(
                  'p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2',
                  form.is_public
                    ? 'bg-emerald-500/15 border-emerald-400 text-white font-bold'
                    : 'bg-black/30 border-white/10 text-earth-light/65 hover:border-white/25'
                )}
              >
                <Eye className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs">Openbaar op site</div>
                  <div className="text-[10px] font-normal text-earth-light/55">
                    Ook zichtbaar op /fragmenten + sitemap
                  </div>
                </div>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-earth-light/70 uppercase tracking-wider flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-earth-gold" />
              <span>Optionele muziek (met klik-knop voor de lezer)</span>
            </label>
            <select
              value={form.music_track_id || ''}
              onChange={(e) => {
                const tid = e.target.value;
                const found = tracks.find((t) => t.id === tid);
                setForm({
                  ...form,
                  music_track_id: tid,
                  music_track_title: found ? `${found.title}${found.album ? ` (${found.album})` : ''}` : '',
                  music_track_url: found?.mp3 || '',
                });
              }}
              className="w-full bg-[#101010] border border-white/15 rounded-xl px-4 py-3 text-white text-xs sm:text-sm focus:outline-none focus:border-earth-gold cursor-pointer"
            >
              <option value="">— Geen muziek koppelen —</option>
              {tracks.map((t) => (
                <option key={t.id} value={t.id} className="bg-[#141414]">
                  🎵 {t.title} {t.album ? `— ${t.album}` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Social Teaser */}
        <div>
          <label className="block text-xs font-bold text-earth-light/70 uppercase tracking-wider mb-1.5">
            Korte teaser voor WhatsApp / Facebook (optioneel)
          </label>
          <input
            type="text"
            value={form.teaser || ''}
            onChange={(e) => setForm({ ...form, teaser: e.target.value })}
            placeholder="Laat leeg om automatisch de eerste zinnen van het fragment te tonen"
            className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-earth-gold"
          />
        </div>

        {/* Tekstveld */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-earth-light/70 uppercase tracking-wider">
              Tekst van het fragment *
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => insertFormatting('*', '*', 'cursieve tekst')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white/80 cursor-pointer"
                title="Cursief (*tekst*)"
              >
                <Italic className="w-3.5 h-3.5" />
                <span>Cursief</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatting('**', '**', 'vette tekst')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white/80 cursor-pointer"
                title="Vet (**tekst**)"
              >
                <Bold className="w-3.5 h-3.5" />
                <span>Vet</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatting('\n\n## ', '\n\n', 'Nieuw Hoofdstuk')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-white/80 cursor-pointer"
                title="Voeg een nieuw hoofdstuk met gekleurde beginletter in"
              >
                <Heading2 className="w-3.5 h-3.5 text-earth-gold" />
                <span>Hoofdstukkop</span>
              </button>
            </div>
          </div>

          <textarea
            ref={bodyTextareaRef}
            required
            rows={14}
            value={form.body_text}
            onChange={(e) => setForm({ ...form, body_text: e.target.value })}
            placeholder={'Typ of plak hier jouw verhaal...\n\nGebruik een lege regel tussen alinea\'s. De allereerste letter krijgt automatisch de grote gekleurde boekletter.\n\nTyp eventueel "## Hoofdstuktitel" op een nieuwe regel als je meerdere hoofdstukken in één fragment wilt.'}
            className="w-full bg-black/45 border border-white/15 rounded-xl p-4 text-white font-serif text-base leading-relaxed focus:outline-none focus:border-earth-gold"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          {editingId && (
            <button
              type="button"
              onClick={handleStartNew}
              className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-semibold text-white cursor-pointer"
            >
              Annuleren / Nieuw
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 rounded-xl bg-earth-gold hover:bg-amber-400 text-black font-bold text-sm flex items-center gap-2 shadow-lg cursor-pointer disabled:opacity-50"
          >
            {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Opslaan...' : editingId ? 'Wijzigingen opslaan' : 'Opslaan als eBook-fragment'}</span>
          </button>
        </div>
      </form>

      {/* OVERZICHT VAN OPGESLAGEN FRAGMENTEN */}
      <div className="bg-[#181818] border border-white/10 rounded-2xl p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h3 className="text-lg font-serif font-bold text-white">
            Jouw opgeslagen fragmenten ({fragments.length})
          </h3>
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 text-xs text-earth-light/70 hover:text-white cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5', loading && 'animate-spin')} />
            <span>Verversen</span>
          </button>
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-earth-light/50">Laden...</div>
        ) : fragments.length === 0 ? (
          <div className="py-10 text-center text-sm text-earth-light/50 italic">
            Nog geen fragmenten opgeslagen. Schrijf hierboven je eerste verhaal!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fragments.map((frag) => {
              const url = getShareUrl(frag.slug);
              return (
                <div
                  key={frag.id || frag.slug}
                  className="bg-black/35 border border-white/10 rounded-xl p-4 flex flex-col justify-between gap-4 hover:border-earth-gold/35 transition-colors"
                >
                  <div className="flex items-start gap-3.5">
                    <div className="w-16 h-20 rounded-lg overflow-hidden bg-black/60 border border-white/15 shrink-0 flex items-center justify-center">
                      {frag.cover_image ? (
                        <img
                          src={frag.cover_image}
                          alt={frag.title}
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <BookOpen className="w-6 h-6 text-earth-gold/50" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="font-serif font-bold text-white text-base truncate">{frag.title}</div>
                      {frag.subtitle && (
                        <div className="text-xs text-earth-gold/80 truncate">{frag.subtitle}</div>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-semibold">
                        {frag.is_public ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 inline-flex items-center gap-1">
                            <Eye className="w-3 h-3" /> Openbaar
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 inline-flex items-center gap-1">
                            <EyeOff className="w-3 h-3" /> Alleen via deellink
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-white/75">
                          👁️ {frag.read_count ?? 0}x geopend
                        </span>
                        {frag.music_track_title && (
                          <span className="px-2 py-0.5 rounded-full bg-blue-500/15 border border-blue-500/30 text-blue-300 truncate max-w-[160px]">
                            🎵 {frag.music_track_title}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => handleEdit(frag)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-earth-gold" />
                      <span>Bewerken</span>
                    </button>

                    <a
                      href={`/fragment/${encodeURIComponent(frag.slug)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-earth-gold" />
                      <span>Lezen</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => copyLink(frag.slug)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-earth-gold/15 hover:bg-earth-gold/25 border border-earth-gold/30 text-xs font-bold text-earth-gold cursor-pointer"
                    >
                      {copiedSlug === frag.slug ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSlug === frag.slug ? 'Gekopieerd' : 'Kopieer link'}</span>
                    </button>

                    <a
                      href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`${frag.title}\n${url}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#25D366]/20 hover:bg-[#25D366]/30 text-[#25D366] text-xs font-bold"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-current" />
                      <span>WhatsApp</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDelete(frag)}
                      className="ml-auto p-1.5 rounded-lg text-white/40 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                      title="Verwijderen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MEDIABIBLIOTHEEK PICKER MODAL */}
      {pickerTarget && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-4xl max-h-[90vh] flex flex-col">
            <FileManager
              mode="picker"
              multiSelect={false}
              onSelect={handlePickerSelect}
              onClose={() => setPickerTarget(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
