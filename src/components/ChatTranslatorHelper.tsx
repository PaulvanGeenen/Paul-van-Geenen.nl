import { useEffect, useRef, useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import {
  Check,
  Cloud,
  Copy,
  FileText,
  Image as ImageIcon,
  Key,
  Languages,
  Loader2,
  MessageCircle,
  MessageSquare,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { fetchLogboekWithCover, saveLogboekGeminiKeyToServer } from '../lib/logboek';
import { getSavedGeminiTtsKey, saveGeminiTtsKey } from '../lib/logboekTts';

type TolkMode = 'incoming' | 'outgoing' | 'spar';
type TolkTone = 'warm' | 'light' | 'short';

export interface InstaMessageItem {
  id: string;
  role: 'her' | 'me';
  spanish: string;
  dutch: string;
  imageDataUrl?: string;
  timestamp: string;
}

export interface SparMessageItem {
  id: string;
  role: 'user' | 'tolk';
  text: string;
  suggestedSpanish?: string;
  imageDataUrl?: string;
  timestamp: string;
}

interface TolkResult {
  dutchMeaning: string;
  spanishReply: string;
  replyDutch: string;
}

const API_KEY = 'music-secret-key-paul-2026';
const LOCAL_CACHE_KEY = 'pvg_tolk_server_cache_v1';

export const DEFAULT_TOLK_DOSSIER = `OVER PAUL:
- Nederlandse software engineer, schrijver (boeken: "De Echo", "De geboorte van de leeuw") en muzikant (album: "Under Black Neon").
- Websites: lionbooks.nl, lionbooks.nl/neon (album), lionbooks.nl/ai-art (AI-kunstgalerij + achtergrondmuziek; opent automatisch in het Spaans voor haar).
- Getrouwd met zijn vrouw (afkomstig uit Cebu, Filipijnen). Goed bevriend met zijn redacteur Jos en diens vrouw Lilly.
- BELANGRIJKE SPELREGEL: Paul zoekt TOTAAL GEEN relatie. Alle communicatie moet warm, oprecht, vriendschappelijk en respectvol zijn — nooit romantisch, flirterig of claimerig.

OVER HAAR:
- Naam op Instagram: Yaletzy Bravo (@karo_060997, privé-account; op xHamsterLive heet ze Kristall_06).
- Geboren vermoedelijk 06-09-1997 (29 jaar), woont in Bogotá, Colombia (6 uur vroeger dan Nederland).
- Werkt via een camstudio op xHamsterLive (strenge regels, bevestigde dat het zwaar werk is voor wat het oplevert).
- Paul heeft netjes volgens haar regels 600 tokens getipt zodat ze buiten het camplatform op Instagram konden verbinden (@paulvangeenrn).
- Ze vond een AI-onderwaterafbeelding van Paul erg mooi en zei te zullen kijken naar zijn website/galerij zodra ze tijd heeft.
- Paul heeft op Instagram een volgverzoek gestuurd ("Requested") en haar zijn eerste vriendschappelijke DM gestuurd na zijn koffie-afspraak met Jos & Lilly.

DOEL VAN PAUL:
- Gewoon vriendelijk en oprecht contact houden. Als er vertrouwen ontstaat en zij het zelf prettig vindt, wil Paul haar eventueel vrijblijvend maandelijks een klein beetje steunen zonder dat er iets aan de strijkstok van het camplatform blijft hangen (bijv. via Wise/Remitly of crypto), zonder daar iets voor terug te verwachten.`;

const TONE_LABELS: Record<TolkTone, { label: string; instruction: string }> = {
  warm: {
    label: 'Vriendelijk & warm',
    instruction:
      'Toon: vriendelijk, warm, oprecht en belangstellend, maar absoluut NIET romantisch, flirterig of relatie-zoekend.',
  },
  light: {
    label: 'Luchtig & speels',
    instruction:
      'Toon: luchtig, vrolijk, vriendelijk met een kleine glimlach, zonder romantische of flirterige bijbedoelingen.',
  },
  short: {
    label: 'Kort & beleefd',
    instruction:
      'Toon: kort, natuurlijk, vriendelijk en ontspannen (1 korte zin), zonder romantische bijbedoelingen.',
  },
};

function fileToBase64(file: Blob): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        reject(new Error('Kon afbeelding niet lezen.'));
        return;
      }
      resolve({ mimeType: match[1], base64: match[2] });
    };
    reader.onerror = () => reject(new Error('Fout bij lezen van afbeelding.'));
    reader.readAsDataURL(file);
  });
}

function compressDataUrlForStorage(dataUrl: string, maxDim = 720, quality = 0.72): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function loadLocalCache(): {
  dossier: string;
  instaMessages: InstaMessageItem[];
  sparMessages: SparMessageItem[];
} {
  if (typeof window === 'undefined') {
    return { dossier: DEFAULT_TOLK_DOSSIER, instaMessages: [], sparMessages: [] };
  }
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (!raw) return { dossier: DEFAULT_TOLK_DOSSIER, instaMessages: [], sparMessages: [] };
    const p = JSON.parse(raw);
    return {
      dossier: typeof p.dossier === 'string' && p.dossier.trim() ? p.dossier : DEFAULT_TOLK_DOSSIER,
      instaMessages: Array.isArray(p.instaMessages) ? p.instaMessages : [],
      sparMessages: Array.isArray(p.sparMessages) ? p.sparMessages : [],
    };
  } catch {
    return { dossier: DEFAULT_TOLK_DOSSIER, instaMessages: [], sparMessages: [] };
  }
}

export function ChatTranslatorHelper() {
  const initialCache = loadLocalCache();
  const [mode, setMode] = useState<TolkMode>('incoming');
  const [tone, setTone] = useState<TolkTone>('warm');
  const [inputText, setInputText] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ base64: string; mimeType: string } | null>(null);

  const [geminiKey, setGeminiKey] = useState<string>(() => getSavedGeminiTtsKey());
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [showDossier, setShowDossier] = useState(false);

  const [dossier, setDossier] = useState<string>(initialCache.dossier);
  const [dossierUpdatedAt, setDossierUpdatedAt] = useState<string | null>(null);
  const [instaMessages, setInstaMessages] = useState<InstaMessageItem[]>(initialCache.instaMessages);
  const [sparMessages, setSparMessages] = useState<SparMessageItem[]>(initialCache.sparMessages);

  const [syncStatus, setSyncStatus] = useState<'loading' | 'synced' | 'saving' | 'offline'>('loading');
  const [loading, setLoading] = useState(false);
  const [customDutchReply, setCustomDutchReply] = useState('');
  const [customReplyLoading, setCustomReplyLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TolkResult | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [instaViewLang, setInstaViewLang] = useState<'nl' | 'es' | 'both'>(() => {
    if (typeof window === 'undefined') return 'both';
    const saved = localStorage.getItem('pvg_tolk_insta_view_lang_v1');
    return saved === 'nl' || saved === 'es' || saved === 'both' ? saved : 'both';
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const persistState = async (next: {
    dossier?: string;
    instaMessages?: InstaMessageItem[];
    sparMessages?: SparMessageItem[];
  }) => {
    const mergedDossier = next.dossier ?? dossier;
    const mergedInsta = next.instaMessages ?? instaMessages;
    const mergedSpar = next.sparMessages ?? sparMessages;

    try {
      localStorage.setItem(
        LOCAL_CACHE_KEY,
        JSON.stringify({
          dossier: mergedDossier,
          instaMessages: mergedInsta,
          sparMessages: mergedSpar,
        })
      );
    } catch {}

    setSyncStatus('saving');
    try {
      const res = await fetch('/api/tolk_database.php?action=save_state', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': API_KEY,
        },
        body: JSON.stringify({
          dossier: mergedDossier,
          instaMessages: mergedInsta,
          sparMessages: mergedSpar,
        }),
      });
      if (!res.ok) throw new Error('Server save failed');
      const resData = await res.json().catch(() => null);
      if (resData?.updatedAt) {
        setDossierUpdatedAt(String(resData.updatedAt));
      }
      setSyncStatus('synced');
    } catch {
      setSyncStatus('offline');
    }
  };

  useEffect(() => {
    fetchLogboekWithCover()
      .then((data) => {
        const localKey = getSavedGeminiTtsKey();
        if (data.geminiApiKey && !localKey) {
          setGeminiKey(data.geminiApiKey);
          saveGeminiTtsKey(data.geminiApiKey);
        }
      })
      .catch(() => {});

    fetch('/api/tolk_database.php?action=get_state', {
      headers: { 'X-API-Key': API_KEY },
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
      .then(async (data) => {
        if (!data?.success) throw new Error('Invalid state');
        const serverDossier = typeof data.dossier === 'string' && data.dossier.trim() ? data.dossier : '';
        const serverInsta = Array.isArray(data.instaMessages) ? data.instaMessages : [];
        const serverSpar = Array.isArray(data.sparMessages) ? data.sparMessages : [];

        if (data.updatedAt) {
          setDossierUpdatedAt(String(data.updatedAt));
        }
        if (!serverDossier) {
          // Eerste keer op server: sla het voorgevulde dossier direct op
          setDossier(DEFAULT_TOLK_DOSSIER);
          setInstaMessages(serverInsta);
          setSparMessages(serverSpar);
          await persistState({
            dossier: DEFAULT_TOLK_DOSSIER,
            instaMessages: serverInsta,
            sparMessages: serverSpar,
          });
        } else {
          setDossier(serverDossier);
          setInstaMessages(serverInsta);
          setSparMessages(serverSpar);
          try {
            localStorage.setItem(
              LOCAL_CACHE_KEY,
              JSON.stringify({
                dossier: serverDossier,
                instaMessages: serverInsta,
                sparMessages: serverSpar,
              })
            );
          } catch {}
          setSyncStatus('synced');
        }
      })
      .catch(() => {
        setSyncStatus('offline');
      });
  }, []);

  const handleImageFile = async (file: Blob) => {
    try {
      const payload = await fileToBase64(file);
      const rawUrl = `data:${payload.mimeType};base64,${payload.base64}`;
      const compactUrl = await compressDataUrlForStorage(rawUrl);
      setImagePayload(payload);
      setImagePreview(compactUrl);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Kon screenshot niet verwerken.');
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || mode === 'outgoing') return;
    const onWindowPaste = async (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          if (files[i].type.startsWith('image/')) {
            e.preventDefault();
            await handleImageFile(files[i]);
            return;
          }
        }
      }
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const blob = items[i].getAsFile();
          if (blob) {
            e.preventDefault();
            await handleImageFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onWindowPaste);
    return () => window.removeEventListener('paste', onWindowPaste);
  }, [mode]);

  const handleSaveKey = async () => {
    const trimmed = geminiKey.trim();
    saveGeminiTtsKey(trimmed);
    try {
      await saveLogboekGeminiKeyToServer(trimmed || null);
    } catch {}
    setShowKeyBox(false);
  };

  const buildContextSummary = () => {
    const recentInsta =
      instaMessages.length > 0
        ? instaMessages
            .slice(-20)
            .map(
              (h) =>
                `[${h.timestamp}] ${h.role === 'her' ? 'Zij (Insta)' : 'Paul (Insta)'}: ${h.spanish} (NL: ${h.dutch})`
            )
            .join('\n')
        : 'Nog geen opgeslagen Instagram-berichten.';

    const recentSpar =
      sparMessages.length > 0
        ? sparMessages
            .slice(-10)
            .map((s) => `[${s.timestamp}] ${s.role === 'user' ? 'Paul' : 'Tolk'}: ${s.text}`)
            .join('\n')
        : 'Nog geen eerdere overleggen.';

    return { recentInsta, recentSpar };
  };

  const handleRun = async () => {
    const key = geminiKey.trim();
    if (!key) {
      setShowKeyBox(true);
      setError('Vul eerst je Gemini API-sleutel in (dezelfde als voor het Logboek).');
      return;
    }
    if (!inputText.trim() && !imagePayload) {
      setError(
        mode === 'incoming'
          ? 'Plak eerst haar Spaanse berichtje (of plak/upload een screenshot).'
          : mode === 'outgoing'
            ? 'Typ eerst in het Nederlands wat je wilt zeggen.'
            : 'Typ eerst je vraag of gedachte om te overleggen.'
      );
      return;
    }

    setLoading(true);
    setError(null);
    setCopiedId(null);

    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const { recentInsta, recentSpar } = buildContextSummary();
      const now = new Date().toLocaleString('nl-NL', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });

      if (mode === 'spar') {
        const sparPrompt = `Je bent Pauls persoonlijke Nederlandstalige sparringpartner & tolk.
Paul wil met je overleggen (in het Nederlands) vóórdat hij eventueel iets naar Yaletzy/Karo op Instagram stuurt.

VAST DOSSIER & SPELREGELS:
${dossier}

RECENTE INSTAGRAM-BERICHTEN:
${recentInsta}

EERDER OVERLEG TUSSEN PAUL EN JOU:
${recentSpar}

Geef antwoord UITSLUITEND als geldig JSON zonder markdown codeblocks:
{
  "advice": "jouw heldere, eerlijke, meedenkende antwoord aan Paul in het Nederlands (rekening houdend met dat hij geen relatie zoekt)",
  "suggestedSpanish": "optioneel een natuurlijk Colombiaans-Spaans voorbeeldberichtje als dat bij zijn vraag past, anders lege string"
}`;

        const parts: any[] = [{ text: sparPrompt }];
        if (inputText.trim()) {
          parts.push({ text: `Pauls vraag/bericht aan jou:\n${inputText.trim()}` });
        }
        if (imagePayload) {
          parts.push({ inlineData: { mimeType: imagePayload.mimeType, data: imagePayload.base64 } });
        }

        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: [{ role: 'user', parts }],
        });

        const rawText = (response.text || '').trim();
        const jsonMatch = rawText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) throw new Error('Onverwacht antwoord van de tolk. Probeer het nog eens.');

        const parsed = JSON.parse(jsonMatch[0]);
        const userEntry: SparMessageItem = {
          id: `${Date.now()}-u`,
          role: 'user',
          text: inputText.trim() || '(Screenshot meegestuurd)',
          imageDataUrl: imagePreview || undefined,
          timestamp: now,
        };
        const tolkEntry: SparMessageItem = {
          id: `${Date.now() + 1}-t`,
          role: 'tolk',
          text: String(parsed.advice || ''),
          suggestedSpanish: String(parsed.suggestedSpanish || '').trim() || undefined,
          timestamp: now,
        };

        const nextSpar = [...sparMessages, userEntry, tolkEntry];
        setSparMessages(nextSpar);
        setInputText('');
        setImagePreview(null);
        setImagePayload(null);
        await persistState({ sparMessages: nextSpar });
        return;
      }

      const systemPrompt =
        mode === 'incoming'
          ? `Je bent een persoonlijke Nederlands-Spaans (Colombiaans/Latijns-Amerikaans) chat-tolk voor Paul.

VAST DOSSIER & SPELREGELS:
${dossier}

- ${TONE_LABELS[tone].instruction}
- Als er een screenshot wordt meegestuurd, lees dan het nieuwste bericht van haar (meestal links in beeld).

RECENTE INSTAGRAM-BERICHTEN:
${recentInsta}

RECENT OVERLEG MET PAUL:
${recentSpar}

Geef je antwoord UITSLUITEND als geldig JSON zonder markdown codeblocks:
{
  "herSpanish": "de exacte Spaanse tekst van haar (overgenomen uit tekst of screenshot)",
  "dutchMeaning": "natuurlijke Nederlandse vertaling van wat zij zegt",
  "spanishReply": "natuurlijk, foutloos Latijns-Amerikaans Spaans antwoord dat Paul zo kan kopiëren en sturen (vriendelijk, niet romantisch)",
  "replyDutch": "Nederlandse vertaling van het voorgestelde Spaanse antwoord"
}`
          : `Je bent een persoonlijke Nederlands-Spaans (Colombiaans/Latijns-Amerikaans) chat-tolk voor Paul.

VAST DOSSIER & SPELREGELS:
${dossier}

- Vertaal Pauls Nederlandse tekst naar natuurlijk, vloeiend Colombiaans/Latijns-Amerikaans Spaans voor Instagram DM.
- ${TONE_LABELS[tone].instruction}

RECENTE INSTAGRAM-BERICHTEN:
${recentInsta}

Geef je antwoord UITSLUITEND als geldig JSON zonder markdown codeblocks:
{
  "dutchMeaning": "Pauls oorspronkelijke Nederlandse boodschap",
  "spanishReply": "de natuurlijke Spaanse vertaling om direct te versturen",
  "replyDutch": "korte Nederlandse terugvertaling ter controle"
}`;

      const parts: any[] = [{ text: systemPrompt }];
      if (inputText.trim()) {
        parts.push({
          text:
            mode === 'incoming'
              ? `Haar bericht:\n${inputText.trim()}`
              : `Wat Paul in het Nederlands wil zeggen:\n${inputText.trim()}`,
        });
      }
      if (imagePayload) {
        parts.push({ inlineData: { mimeType: imagePayload.mimeType, data: imagePayload.base64 } });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [{ role: 'user', parts }],
      });

      const rawText = (response.text || '').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Onverwacht antwoord van de tolk. Probeer het nog eens.');

      const parsed = JSON.parse(jsonMatch[0]);
      const nextResult: TolkResult = {
        dutchMeaning: String(parsed.dutchMeaning || ''),
        spanishReply: String(parsed.spanishReply || ''),
        replyDutch: String(parsed.replyDutch || ''),
      };
      setResult(nextResult);

      if (mode === 'incoming' && (parsed.herSpanish || inputText.trim())) {
        const nextInsta: InstaMessageItem[] = [
          ...instaMessages,
          {
            id: `${Date.now()}-her`,
            role: 'her' as const,
            spanish: String(parsed.herSpanish || inputText.trim()),
            dutch: nextResult.dutchMeaning,
            imageDataUrl: imagePreview || undefined,
            timestamp: now,
          },
        ];
        setInstaMessages(nextInsta);
        await persistState({ instaMessages: nextInsta });
      } else if (mode === 'outgoing' && nextResult.spanishReply) {
        await handleCopyAndLogOutgoing(nextResult.spanishReply, nextResult.replyDutch, 'main', true);
      }
    } catch (err: any) {
      setError(err?.message || 'Fout bij verwerken.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyAndLogOutgoing = async (
    spanishText: string,
    dutchText: string,
    idKey = 'main',
    silentClipboardError = false
  ) => {
    if (!spanishText) return;
    try {
      await navigator.clipboard.writeText(spanishText);
      setCopiedId(idKey);
      window.setTimeout(() => setCopiedId(null), 3000);
    } catch {
      if (!silentClipboardError) {
        setError('Kon niet automatisch kopiëren; selecteer de tekst even handmatig.');
      }
    }

    const alreadyLast = instaMessages[instaMessages.length - 1]?.spanish === spanishText;
    if (!alreadyLast) {
      const now = new Date().toLocaleString('nl-NL', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      const nextInsta: InstaMessageItem[] = [
        ...instaMessages,
        {
          id: `${Date.now()}-me`,
          role: 'me' as const,
          spanish: spanishText,
          dutch: dutchText,
          timestamp: now,
        },
      ];
      setInstaMessages(nextInsta);
      await persistState({ instaMessages: nextInsta });
    }
  };

  const handleTranslateCustomDutchReply = async () => {
    const key = geminiKey.trim();
    if (!key) {
      setShowKeyBox(true);
      setError('Vul eerst je Gemini API-sleutel in.');
      return;
    }
    if (!customDutchReply.trim()) return;

    setCustomReplyLoading(true);
    setError(null);
    setCopiedId(null);

    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const { recentInsta } = buildContextSummary();
      const prompt = `Je bent een persoonlijke Nederlands-Spaans (Colombiaans/Latijns-Amerikaans) chat-tolk voor Paul.

VAST DOSSIER & SPELREGELS:
${dossier}

- Vertaal Pauls Nederlandse antwoord naar natuurlijk, vloeiend Colombiaans/Latijns-Amerikaans Spaans voor Instagram DM.
- ${TONE_LABELS[tone].instruction}

RECENTE INSTAGRAM-BERICHTEN:
${recentInsta}

Geef antwoord UITSLUITEND als geldig JSON zonder markdown codeblocks:
{
  "spanishReply": "de natuurlijke Spaanse vertaling om direct te versturen",
  "replyDutch": "korte Nederlandse terugvertaling ter controle"
}

Pauls Nederlandse bericht:
${customDutchReply.trim()}`;

      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
      });

      const rawText = (response.text || '').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Onverwacht antwoord van de tolk. Probeer het nog eens.');
      const parsed = JSON.parse(jsonMatch[0]);

      const spanish = String(parsed.spanishReply || '');
      const replyNl = String(parsed.replyDutch || customDutchReply.trim());
      setResult((prev) =>
        prev
          ? { ...prev, spanishReply: spanish, replyDutch: replyNl }
          : { dutchMeaning: '', spanishReply: spanish, replyDutch: replyNl }
      );
      setCustomDutchReply('');
      await handleCopyAndLogOutgoing(spanish, replyNl, 'main', true);
    } catch (err: any) {
      setError(err?.message || 'Fout bij vertalen van jouw bericht.');
    } finally {
      setCustomReplyLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Server Sync + Key + Dossier */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-earth-gold/15 border border-earth-gold/30 flex items-center justify-center text-earth-gold shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-serif text-white font-semibold">Spaanse Chat-Tolk &amp; Sparpartner</h2>
            <div className="flex items-center gap-2 text-xs text-earth-light/60">
              <Cloud className="w-3.5 h-3.5 text-earth-gold" />
              <span>
                {syncStatus === 'loading'
                  ? 'Laden vanaf server...'
                  : syncStatus === 'saving'
                    ? 'Opslaan op server...'
                    : syncStatus === 'synced'
                      ? 'Gesynchroniseerd tussen telefoon & laptop'
                      : 'Lokaal actief (server niet bereikbaar)'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDossier((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
              showDossier
                ? 'bg-earth-gold text-black border-earth-gold font-bold'
                : 'bg-white/5 border-white/15 text-earth-light/85 hover:bg-white/10'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Dossier</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKeyBox((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
              geminiKey.trim()
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20'
                : 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>{geminiKey.trim() ? 'Gemini actief' : 'Sleutel instellen'}</span>
          </button>
        </div>
      </div>

      {showKeyBox && (
        <div className="bg-[#14110e] border border-earth-gold/30 rounded-2xl p-4 space-y-3">
          <label className="block text-xs text-earth-light/70">
            Gemini API-sleutel (wordt gedeeld met het Logboek op deze server)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder="Plak AIza... sleutel"
              className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-earth-gold"
            />
            <button
              type="button"
              onClick={handleSaveKey}
              className="px-4 py-2 rounded-xl bg-earth-gold text-black text-xs font-bold hover:bg-amber-400 transition-colors cursor-pointer"
            >
              Opslaan
            </button>
          </div>
        </div>
      )}

      {showDossier && (
        <div className="bg-[#14110e] border border-earth-gold/30 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs font-semibold text-earth-gold block">
                Vast Dossier &amp; Achtergrond (wordt altijd meegelezen door Tolk &amp; Sparpartner)
              </span>
              {dossierUpdatedAt && (
                <span className="text-[11px] text-earth-light/50">
                  Laatst bijgewerkt: {new Date(dossierUpdatedAt).toLocaleString('nl-NL')}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => persistState({ dossier })}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-earth-gold text-black text-xs font-bold hover:bg-amber-400 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Dossier opslaan</span>
            </button>
          </div>
          <textarea
            value={dossier}
            onChange={(e) => setDossier(e.target.value)}
            rows={10}
            className="w-full bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-earth-light/90 leading-relaxed focus:outline-none focus:border-earth-gold"
          />
        </div>
      )}

      {/* Mode Switch + Tone */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-xl bg-white/5 border border-white/10 gap-1">
          <button
            type="button"
            onClick={() => {
              setMode('incoming');
              setResult(null);
              setError(null);
            }}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mode === 'incoming' ? 'bg-earth-gold text-black shadow' : 'text-earth-light/70 hover:text-white'
            }`}
          >
            Zij schreef (ES → NL)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('outgoing');
              setImagePreview(null);
              setImagePayload(null);
              setResult(null);
              setError(null);
            }}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mode === 'outgoing' ? 'bg-earth-gold text-black shadow' : 'text-earth-light/70 hover:text-white'
            }`}
          >
            Zelf zeggen (NL → ES)
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('spar');
              setResult(null);
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mode === 'spar' ? 'bg-earth-gold text-black shadow' : 'text-earth-light/70 hover:text-white'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Sparren (NL)</span>
          </button>
        </div>

        {mode !== 'spar' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(TONE_LABELS) as TolkTone[]).map((tKey) => (
              <button
                key={tKey}
                type="button"
                onClick={() => setTone(tKey)}
                className={`px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer ${
                  tone === tKey
                    ? 'bg-earth-gold/15 border-earth-gold text-earth-gold font-semibold'
                    : 'bg-white/5 border-white/10 text-earth-light/70 hover:text-white'
                }`}
              >
                {TONE_LABELS[tKey].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Input Area */}
      <div className="bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3">
        <textarea
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleRun();
            }
          }}
          rows={3}
          placeholder={
            mode === 'incoming'
              ? 'Plak hier haar Spaanse berichtje, of plak met Ctrl+V een screenshot van Instagram...'
              : mode === 'outgoing'
                ? 'Typ (of dicteer op je telefoon) in het Nederlands wat je wilt zeggen...'
                : 'Overleg in het Nederlands met de tolk vóórdat je iets stuurt (bijv. "Wat bedoelt ze hier?" of "Is dit een goed moment om...?")...'
          }
          className="w-full bg-black/35 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-earth-light/40 focus:outline-none focus:border-earth-gold resize-y"
        />

        {imagePreview && (
          <div className="relative inline-block">
            <img src={imagePreview} alt="Screenshot" className="max-h-48 rounded-xl border border-white/15" />
            <button
              type="button"
              onClick={() => {
                setImagePreview(null);
                setImagePayload(null);
              }}
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-black/90 border border-white/20 text-white flex items-center justify-center hover:bg-red-600 cursor-pointer"
              title="Screenshot verwijderen"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {mode !== 'outgoing' && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) await handleImageFile(f);
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-earth-light/80 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-earth-gold" />
                  <span>Screenshot kiezen</span>
                </button>
              </>
            )}
            {(inputText || imagePreview) && (
              <button
                type="button"
                onClick={() => {
                  setInputText('');
                  setImagePreview(null);
                  setImagePayload(null);
                  setResult(null);
                  setError(null);
                }}
                className="px-3 py-2 rounded-xl text-xs text-earth-light/60 hover:text-white cursor-pointer"
              >
                Leegmaken
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleRun}
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-earth-gold hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold shadow-lg shadow-earth-gold/20 transition-all cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>
              {loading
                ? 'Bezig...'
                : mode === 'incoming'
                  ? 'Vertaal & maak reactie'
                  : mode === 'outgoing'
                    ? 'Vertaal naar Spaans'
                    : 'Overleg met tolk'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/15 border border-red-500/40 text-red-200 rounded-xl px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {/* Result Card for Incoming / Outgoing */}
      {result && mode !== 'spar' && (
        <div className="bg-[#161210] border border-earth-gold/30 rounded-2xl p-5 space-y-4 shadow-xl">
          {mode === 'incoming' && (
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-earth-gold/80">
                Ze zegt (Nederlands)
              </div>
              <p className="text-sm text-white leading-relaxed">{result.dutchMeaning}</p>
            </div>
          )}

          {mode === 'incoming' && (
            <div className="space-y-2 pt-3 border-t border-white/10">
              <label className="block text-[11px] font-mono uppercase tracking-wider text-earth-gold/90">
                Jouw eigen antwoord in het Nederlands (vertaalt &amp; kopieert direct naar klembord)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <textarea
                  value={customDutchReply}
                  onChange={(e) => setCustomDutchReply(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleTranslateCustomDutchReply();
                    }
                  }}
                  rows={2}
                  placeholder="Typ hier in het Nederlands wat jij wilt antwoorden..."
                  className="flex-1 bg-black/45 border border-white/15 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-earth-light/40 focus:outline-none focus:border-earth-gold resize-y"
                />
                <button
                  type="button"
                  onClick={handleTranslateCustomDutchReply}
                  disabled={customReplyLoading || !customDutchReply.trim()}
                  className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-earth-gold hover:bg-amber-400 disabled:opacity-50 text-black text-xs font-bold shadow-lg shadow-earth-gold/20 transition-all cursor-pointer"
                >
                  {customReplyLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>{customReplyLoading ? 'Vertalen...' : 'Vertaal & kopieer'}</span>
                </button>
              </div>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-earth-gold">
                Spaans (om te sturen)
              </span>
              <button
                type="button"
                onClick={() => handleCopyAndLogOutgoing(result.spanishReply, result.replyDutch, 'main')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  copiedId === 'main'
                    ? 'bg-emerald-500 text-black'
                    : 'bg-earth-gold text-black hover:bg-amber-400'
                }`}
              >
                {copiedId === 'main' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'main' ? 'Gekopieerd & opgeslagen!' : 'Kopieer'}</span>
              </button>
            </div>
            <div className="bg-black/50 border border-white/10 rounded-xl p-3.5 text-sm text-white select-all leading-relaxed">
              {result.spanishReply}
            </div>
            <p className="text-xs text-earth-light/65 italic">
              Nederlands: &ldquo;{result.replyDutch}&rdquo;
            </p>
          </div>
        </div>
      )}

      {/* Sparren Log */}
      {sparMessages.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-earth-light/85">
              <MessageCircle className="w-4 h-4 text-earth-gold" />
              <span>Overleg met de tolk ({sparMessages.length})</span>
            </div>
          </div>
          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {[...sparMessages].reverse().map((s) => (
              <div
                key={s.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs border space-y-2 ${
                  s.role === 'user'
                    ? 'bg-earth-gold/10 border-earth-gold/25 text-white'
                    : 'bg-black/35 border-white/10 text-earth-light/90'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] opacity-60">
                  <span>{s.role === 'user' ? 'Paul' : 'Tolk'}</span>
                  <span>{s.timestamp}</span>
                </div>
                {s.imageDataUrl && (
                  <img
                    src={s.imageDataUrl}
                    alt="Bijlage"
                    className="max-h-40 rounded-lg border border-white/15"
                  />
                )}
                <p className="leading-relaxed whitespace-pre-wrap">{s.text}</p>
                {s.suggestedSpanish && (
                  <div className="bg-black/40 border border-white/10 rounded-lg p-2.5 flex items-center justify-between gap-2">
                    <span className="text-white font-medium">{s.suggestedSpanish}</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyAndLogOutgoing(s.suggestedSpanish!, 'Uit overleg overgenomen', s.id)
                      }
                      className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer ${
                        copiedId === s.id
                          ? 'bg-emerald-500 text-black'
                          : 'bg-earth-gold text-black hover:bg-amber-400'
                      }`}
                    >
                      {copiedId === s.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedId === s.id ? 'Gekopieerd' : 'Kopieer'}</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Instagram Chat Log (WhatsApp-stijl) */}
      {instaMessages.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-earth-light/85">
              <MessageSquare className="w-4 h-4 text-earth-gold" />
              <span>Opgeslagen Instagram-gesprek ({instaMessages.length})</span>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-lg bg-black/40 border border-white/10 text-[11px]">
              {(
                [
                  { id: 'nl', label: 'NL' },
                  { id: 'es', label: 'ES' },
                  { id: 'both', label: 'Beide' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setInstaViewLang(opt.id);
                    try {
                      localStorage.setItem('pvg_tolk_insta_view_lang_v1', opt.id);
                    } catch {}
                  }}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                    instaViewLang === opt.id
                      ? 'bg-earth-gold text-black'
                      : 'text-earth-light/65 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 max-h-96 overflow-y-auto px-3 py-3 rounded-xl bg-[#0a0a0c] border border-white/10">
            {[...instaMessages].reverse().map((item) => {
              const isMe = item.role === 'me';
              return (
                <div key={item.id} className="space-y-1.5">
                  <div className="text-center text-[10px] text-white/40 font-medium">
                    {item.timestamp}
                  </div>
                  <div className={`flex items-end gap-2 ${isMe ? 'justify-end' : 'justify-start'}`}>
                    {!isMe && (
                      <img
                        src="/images/karo-avatar.png"
                        alt="Yaletzy"
                        className="w-7 h-7 rounded-full object-cover shrink-0 ring-1 ring-white/10"
                      />
                    )}
                    <div
                      className={`max-w-[82%] sm:max-w-[75%] rounded-3xl px-4 py-2.5 text-xs shadow-md ${
                        isMe
                          ? 'bg-[#376ef5] text-white'
                          : 'bg-[#262626] text-[#f5f5f5]'
                      }`}
                    >
                      {item.imageDataUrl && (
                        <img
                          src={item.imageDataUrl}
                          alt="Instagram screenshot"
                          className="max-h-44 rounded-2xl border border-white/15 mb-2"
                        />
                      )}
                      {instaViewLang !== 'nl' && (
                        <div className="leading-relaxed whitespace-pre-wrap">{item.spanish}</div>
                      )}
                      {instaViewLang === 'both' && (
                        <div className="border-t border-white/15 my-1.5" />
                      )}
                      {instaViewLang !== 'es' && (
                        <div
                          className={`leading-relaxed whitespace-pre-wrap ${
                            instaViewLang === 'both' ? 'text-[11px] opacity-85 italic' : ''
                          }`}
                        >
                          {item.dutch}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
