import { useEffect, useRef, useState } from 'react';
import { GoogleGenAI } from '@google/genai';
import {
  Check,
  Copy,
  Image as ImageIcon,
  Key,
  Languages,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { fetchLogboekWithCover, saveLogboekGeminiKeyToServer } from '../lib/logboek';
import { getSavedGeminiTtsKey, saveGeminiTtsKey } from '../lib/logboekTts';

type TolkMode = 'incoming' | 'outgoing';
type TolkTone = 'warm' | 'light' | 'short';

interface HistoryItem {
  id: string;
  role: 'her' | 'me';
  spanish: string;
  dutch: string;
  timestamp: string;
}

interface TolkResult {
  dutchMeaning: string;
  spanishReply: string;
  replyDutch: string;
  copied?: boolean;
}

const HISTORY_STORAGE_KEY = 'pvg_tolk_history_v1';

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

function loadHistory(): HistoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-16) : [];
  } catch {
    return [];
  }
}

function saveHistory(items: HistoryItem[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items.slice(-16)));
  } catch {}
}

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

export function ChatTranslatorHelper() {
  const [mode, setMode] = useState<TolkMode>('incoming');
  const [tone, setTone] = useState<TolkTone>('warm');
  const [inputText, setInputText] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imagePayload, setImagePayload] = useState<{ base64: string; mimeType: string } | null>(null);

  const [geminiKey, setGeminiKey] = useState<string>(() => getSavedGeminiTtsKey());
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<TolkResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
  }, []);

  const handleImageFile = async (file: Blob) => {
    try {
      const payload = await fileToBase64(file);
      setImagePayload(payload);
      setImagePreview(`data:${payload.mimeType};base64,${payload.base64}`);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Kon screenshot niet verwerken.');
    }
  };

  const handlePaste = async (e: React.ClipboardEvent) => {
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

  const handleSaveKey = async () => {
    const trimmed = geminiKey.trim();
    saveGeminiTtsKey(trimmed);
    try {
      await saveLogboekGeminiKeyToServer(trimmed || null);
    } catch {}
    setShowKeyBox(false);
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
          : 'Typ eerst in het Nederlands wat je wilt zeggen.'
      );
      return;
    }

    setLoading(true);
    setError(null);
    setCopied(false);

    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const recentContext =
        history.length > 0
          ? history
              .slice(-10)
              .map((h) => `${h.role === 'her' ? 'Zij (Spaans)' : 'Ik (Spaans)'}: ${h.spanish} [NL: ${h.dutch}]`)
              .join('\n')
          : 'Geen eerdere berichten.';

      const systemPrompt =
        mode === 'incoming'
          ? `Je bent een persoonlijke Nederlands-Spaans (Colombiaans/Latijns-Amerikaans) chat-tolk voor Paul.
Belangrijke spelregels:
- Paul spreekt met een Colombiaanse vriendin/kennis (29 jaar, woont in Bogotá) via Instagram DM.
- Paul is NIET op zoek naar een relatie. Houd de voorgestelde Spaanse reactie warm, vriendelijk, oprecht en ontspannen, maar nooit romantisch, flirterig of claimerig (vermijd dus woorden als "mi amor" of liefdesverklaringen; gewoon vriendelijk zoals "hola", "qué bueno", eventueel "cariño" alleen als het heel luchtig/vriendschappelijk past, of liever helemaal neutraal warm).
- ${TONE_LABELS[tone].instruction}
- Als er een screenshot wordt meegestuurd, lees dan vooral het laatste bericht van haar (meestal links in beeld).

Eerdere gesprekscontext:
${recentContext}

Geef je antwoord UITSLUITEND als geldig JSON zonder markdown codeblocks:
{
  "herSpanish": "de exacte Spaanse tekst van haar (overgenomen uit tekst of screenshot)",
  "dutchMeaning": "natuurlijke Nederlandse vertaling van wat zij zegt",
  "spanishReply": "natuurlijk, foutloos Latijns-Amerikaans Spaans antwoord dat Paul zo kan kopiëren en sturen (met 1-2 passende emojis als dat natuurlijk voelt)",
  "replyDutch": "Nederlandse vertaling van het voorgestelde Spaanse antwoord"
}`
          : `Je bent een persoonlijke Nederlands-Spaans (Colombiaans/Latijns-Amerikaans) chat-tolk voor Paul.
Belangrijke spelregels:
- Vertaal Pauls Nederlandse tekst naar natuurlijk, vloeiend Colombiaans/Latijns-Amerikaans Spaans voor in een Instagram DM.
- Paul is NIET op zoek naar een relatie. Houd de toon warm, vriendelijk en oprecht, maar nooit romantisch of flirterig.
- ${TONE_LABELS[tone].instruction}

Eerdere gesprekscontext:
${recentContext}

Geef je antwoord UITSLUITEND als geldig JSON zonder markdown codeblocks:
{
  "dutchMeaning": "Pauls oorspronkelijke Nederlandse boodschap (kort samengevat)",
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
        parts.push({
          inlineData: {
            mimeType: imagePayload.mimeType,
            data: imagePayload.base64,
          },
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts }],
      });

      const rawText = (response.text || '').trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error('Onverwacht antwoord van de tolk. Probeer het nog eens.');
      }

      const parsed = JSON.parse(jsonMatch[0]);
      const nextResult: TolkResult = {
        dutchMeaning: String(parsed.dutchMeaning || ''),
        spanishReply: String(parsed.spanishReply || ''),
        replyDutch: String(parsed.replyDutch || ''),
      };
      setResult(nextResult);

      const now = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
      const additions: HistoryItem[] = [];
      if (mode === 'incoming' && (parsed.herSpanish || inputText.trim())) {
        additions.push({
          id: `${Date.now()}-her`,
          role: 'her',
          spanish: String(parsed.herSpanish || inputText.trim()),
          dutch: nextResult.dutchMeaning,
          timestamp: now,
        });
      }
      if (additions.length > 0) {
        const updated = [...history, ...additions].slice(-16);
        setHistory(updated);
        saveHistory(updated);
      }
    } catch (err: any) {
      setError(err?.message || 'Fout bij vertalen.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyReply = async () => {
    if (!result?.spanishReply) return;
    try {
      await navigator.clipboard.writeText(result.spanishReply);
      setCopied(true);
      // Sla Pauls gekozen/gekopieerde reactie op in de gesprekscontext
      const now = new Date().toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
      const alreadySaved = history[history.length - 1]?.spanish === result.spanishReply;
      if (!alreadySaved) {
        const updated = [
          ...history,
          {
            id: `${Date.now()}-me`,
            role: 'me' as const,
            spanish: result.spanishReply,
            dutch: result.replyDutch,
            timestamp: now,
          },
        ].slice(-16);
        setHistory(updated);
        saveHistory(updated);
      }
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Kon niet automatisch kopiëren; selecteer de tekst even handmatig.');
    }
  };

  const clearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  return (
    <div className="space-y-6">
      {/* Header + API Key toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-earth-gold/15 border border-earth-gold/30 flex items-center justify-center text-earth-gold shrink-0">
            <Languages className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-serif text-white font-semibold">Spaanse Chat-Tolk (NL ↔ ES)</h2>
            <p className="text-xs text-earth-light/60">
              Vertaalt Spaanse berichten (tekst of screenshot) &amp; maakt natuurlijke, vriendschappelijke reacties.
            </p>
          </div>
        </div>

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
          <span>{geminiKey.trim() ? 'Gemini sleutel actief' : 'Sleutel instellen'}</span>
        </button>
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

      {/* Mode Switch + Tone */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={() => {
              setMode('incoming');
              setResult(null);
              setError(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mode === 'incoming'
                ? 'bg-earth-gold text-black shadow'
                : 'text-earth-light/70 hover:text-white'
            }`}
          >
            Zij schreef (ES → NL + Reactie)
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
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              mode === 'outgoing'
                ? 'bg-earth-gold text-black shadow'
                : 'text-earth-light/70 hover:text-white'
            }`}
          >
            Zelf iets zeggen (NL → ES)
          </button>
        </div>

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
      </div>

      {/* Input Area */}
      <div className="bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-3" onPaste={handlePaste}>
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
              ? 'Plak hier haar Spaanse berichtje, of plak met Ctrl+V een screenshot van de chat...'
              : 'Typ (of dicteer op je telefoon) in het Nederlands wat je wilt zeggen...'
          }
          className="w-full bg-black/35 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder:text-earth-light/40 focus:outline-none focus:border-earth-gold resize-y"
        />

        {imagePreview && (
          <div className="relative inline-block">
            <img
              src={imagePreview}
              alt="Screenshot"
              className="max-h-48 rounded-xl border border-white/15"
            />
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
            {mode === 'incoming' && (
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
                ? 'Bezig met vertalen...'
                : mode === 'incoming'
                  ? 'Vertaal & maak reactie'
                  : 'Vertaal naar Spaans'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/15 border border-red-500/40 text-red-200 rounded-xl px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {/* Result Card */}
      {result && (
        <div className="bg-[#161210] border border-earth-gold/30 rounded-2xl p-5 space-y-4 shadow-xl">
          {mode === 'incoming' && (
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-wider text-earth-gold/80">
                Ze zegt (Nederlands)
              </div>
              <p className="text-sm text-white leading-relaxed">{result.dutchMeaning}</p>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-mono uppercase tracking-wider text-earth-gold">
                Spaans (om te sturen)
              </span>
              <button
                type="button"
                onClick={handleCopyReply}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  copied
                    ? 'bg-emerald-500 text-black'
                    : 'bg-earth-gold text-black hover:bg-amber-400'
                }`}
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Gekopieerd!' : 'Kopieer'}</span>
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

      {/* Conversation Memory */}
      {history.length > 0 && (
        <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-earth-light/80">
              <MessageSquare className="w-4 h-4 text-earth-gold" />
              <span>Onthouden gesprekscontext ({history.length})</span>
            </div>
            <button
              type="button"
              onClick={clearHistory}
              className="inline-flex items-center gap-1 text-[11px] text-earth-light/50 hover:text-red-400 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Wis geheugen</span>
            </button>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {history.map((item) => (
              <div
                key={item.id}
                className={`rounded-xl px-3 py-2 text-xs border ${
                  item.role === 'her'
                    ? 'bg-black/30 border-white/10 text-earth-light/90'
                    : 'bg-earth-gold/10 border-earth-gold/25 text-white'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] opacity-60 mb-0.5">
                  <span>{item.role === 'her' ? 'Zij' : 'Jij (gekopieerd)'}</span>
                  <span>{item.timestamp}</span>
                </div>
                <div className="font-medium">{item.spanish}</div>
                <div className="text-[11px] opacity-70 italic mt-0.5">{item.dutch}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
