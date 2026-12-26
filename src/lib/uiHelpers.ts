import type {
  BridgeTurn,
  BridgeTurnResponse,
  Diary,
  ExtractedVocabPayload,
  LanguageCode,
  PrepCategory,
} from '@/types';

export interface RescuePhrase {
  id: string;
  label: string;
  english: string;
  nativeScript: string;
  romanized: string;
  culturalTip: string;
}

const BCP47_MAP: Record<LanguageCode, string> = {
  'kn-IN': 'kn',
  'ta-IN': 'ta',
  'mr-IN': 'mr',
  'te-IN': 'te',
  'hi-IN': 'hi',
  'bn-IN': 'bn',
  'ml-IN': 'ml',
  'gu-IN': 'gu',
  'pa-IN': 'pa',
  'od-IN': 'or',
};

const SCRIPT_CLASS_MAP: Record<LanguageCode, string> = {
  'kn-IN': 'indic-kn',
  'ta-IN': 'indic-ta',
  'mr-IN': 'indic-deva',
  'te-IN': 'indic-te',
  'hi-IN': 'indic-deva',
  'bn-IN': 'indic-bn',
  'ml-IN': 'indic-ml',
  'gu-IN': 'indic-gu',
  'pa-IN': 'font-indic',
  'od-IN': 'font-indic',
};

const SCRIPT_BADGE_MAP: Record<LanguageCode, string> = {
  'kn-IN': 'ಕನ್ನಡ',
  'ta-IN': 'தமிழ்',
  'mr-IN': 'मराठी',
  'te-IN': 'తెలుగు',
  'hi-IN': 'हिन्दी',
  'bn-IN': 'বাংলা',
  'ml-IN': 'മലയാളം',
  'gu-IN': 'ગુજરાતી',
  'pa-IN': 'ਪੰਜਾਬੀ',
  'od-IN': 'ଓଡ଼ିଆ',
};

export function getBcp47Lang(languageCode: LanguageCode): string {
  return BCP47_MAP[languageCode] ?? 'en';
}

export function getIndicClass(languageCode: LanguageCode): string {
  return `font-indic ${SCRIPT_CLASS_MAP[languageCode] ?? ''}`;
}

export function getNativeScriptBadge(languageCode: LanguageCode): string {
  return SCRIPT_BADGE_MAP[languageCode] ?? languageCode;
}

export function formatRelativeAge(isoDate?: string): string {
  if (!isoDate) return 'New';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return 'Recent';
  const diffMs = Math.max(0, Date.now() - ts);
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 2) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return diffHours === 1 ? 'Today' : `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks === 1) return '1 week ago';
  if (diffWeeks < 8) return `${diffWeeks} weeks ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return diffMonths <= 1 ? '1 month ago' : `${diffMonths} months ago`;
}

export function isDormantDiary(diary: Diary): boolean {
  const ref = diary.lastVisitedAt ?? diary.updatedAt;
  const ts = Date.parse(ref);
  if (!Number.isFinite(ts)) return false;
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  return Date.now() - ts > sevenDaysMs;
}

export function getCrossCityHonorificCue(diary: Diary): string | null {
  switch (diary.languageCode) {
    case 'ta-IN':
      return 'Cross-city cue: Use Tamil anna/akka and polite -nga endings — not Telugu andi/garu or Kannada -ri.';
    case 'kn-IN':
      return 'Cross-city cue: Use Kannada anna/akka and polite -ri/-si endings — not Tamil -nga or Telugu garu.';
    case 'te-IN':
      return 'Cross-city cue: Use Telugu andi/garu for warmth and respect — not Tamil -nga or Kannada -ri.';
    case 'mr-IN':
      return 'Cross-city cue: Add gentle "na" or "aaho/kaka" for everyday Mumbai street politeness.';
    case 'hi-IN':
      return 'Cross-city cue: Use "aap" and "ji" with shopkeepers and drivers for polite warmth.';
    default:
      return null;
  }
}

export const UNIVERSAL_RESCUES_BY_LANG: Partial<Record<LanguageCode, RescuePhrase[]>> = {
  'kn-IN': [
    {
      id: 'rescue-kn-wait',
      label: 'One moment',
      english: 'One moment, please',
      nativeScript: 'ಒಂದು ನಿಮಿಷ ಇರಿ',
      romanized: 'Ondu nimisha iri',
      culturalTip: 'Calm cue while checking your phone or change.',
    },
    {
      id: 'rescue-kn-slow',
      label: 'Slower please',
      english: 'Please speak a little slowly',
      nativeScript: 'ಸ್ವಲ್ಪ ನಿಧಾನವಾಗಿ ಹೇಳಿ',
      romanized: 'Swalpa nidhaanavaagi heli',
      culturalTip: 'Friendly ask when traffic or pace is fast.',
    },
    {
      id: 'rescue-kn-price',
      label: 'How much?',
      english: 'How much is this?',
      nativeScript: 'ಇದು ಎಷ್ಟು ಆಗುತ್ತೆ?',
      romanized: 'Idu eshtu aagutte?',
      culturalTip: 'Direct polite question for counters and carts.',
    },
  ],
  'ta-IN': [
    {
      id: 'rescue-ta-wait',
      label: 'One moment',
      english: 'One moment, please',
      nativeScript: 'ஒரு நிமிஷம் இருங்க',
      romanized: 'Oru nimisham irunga',
      culturalTip: 'Polite "-nga" cue while pausing on the street.',
    },
    {
      id: 'rescue-ta-slow',
      label: 'Slower please',
      english: 'Please speak a little slowly',
      nativeScript: 'கொஞ்சம் மெதுவா பேசுங்க',
      romanized: 'Konjam medhuva pesunga',
      culturalTip: 'Soft, respectful phrasing with "Konjam".',
    },
    {
      id: 'rescue-ta-price',
      label: 'How much?',
      english: 'How much is this?',
      nativeScript: 'இது எவ்வளவு?',
      romanized: 'Idhu evvalavu?',
      culturalTip: 'Short, natural price check for shops and autos.',
    },
  ],
  'mr-IN': [
    {
      id: 'rescue-mr-wait',
      label: 'One moment',
      english: 'One moment, please',
      nativeScript: 'जरा एक मिनिट थांबा ना',
      romanized: 'Jara ek minit thamba na',
      culturalTip: 'Gentle Mumbai street phrasing.',
    },
    {
      id: 'rescue-mr-slow',
      label: 'Slower please',
      english: 'Please speak a little slowly',
      nativeScript: 'थोडे हळू बोला ना',
      romanized: 'Thode halu bola na',
      culturalTip: 'Polite request to slow down.',
    },
    {
      id: 'rescue-mr-price',
      label: 'How much?',
      english: 'How much is this?',
      nativeScript: 'हे कितीला आहे?',
      romanized: 'He kitila aahe?',
      culturalTip: 'Quick stall and kirana price check.',
    },
  ],
  'te-IN': [
    {
      id: 'rescue-te-wait',
      label: 'One moment',
      english: 'One moment, please',
      nativeScript: 'ఒక్క నిమిషం ఆగండి',
      romanized: 'Okka nimisham aagandi',
      culturalTip: 'Warm polite "-andi" pause cue.',
    },
    {
      id: 'rescue-te-slow',
      label: 'Slower please',
      english: 'Please speak a little slowly',
      nativeScript: 'కొంచెం నెమ్మదిగా చెప్పండి',
      romanized: 'Konchem nemmadiga cheppandi',
      culturalTip: 'Respectful way to slow a fast exchange.',
    },
    {
      id: 'rescue-te-price',
      label: 'How much?',
      english: 'How much is this?',
      nativeScript: 'ఇది ఎంతండి?',
      romanized: 'Idhi enthandi?',
      culturalTip: 'Courteous price question.',
    },
  ],
};

export function getUniversalRescues(languageCode: LanguageCode): RescuePhrase[] {
  return (
    UNIVERSAL_RESCUES_BY_LANG[languageCode] ?? [
      {
        id: `rescue-${languageCode}-wait`,
        label: 'One moment',
        english: 'One moment, please',
        nativeScript: 'One moment, please',
        romanized: 'One moment, please',
        culturalTip: 'Calm cue while preparing your next turn.',
      },
      {
        id: `rescue-${languageCode}-slow`,
        label: 'Slower please',
        english: 'Please speak a little slowly',
        nativeScript: 'Slower, please',
        romanized: 'Slower, please',
        culturalTip: 'Polite pace cue for noisy environments.',
      },
      {
        id: `rescue-${languageCode}-price`,
        label: 'How much?',
        english: 'How much is this?',
        nativeScript: 'How much?',
        romanized: 'How much?',
        culturalTip: 'Quick fare or counter price check.',
      },
    ]
  );
}

export function getHelperIntroPhrase(languageCode: LanguageCode): {
  nativeScript: string;
  romanized: string;
  english: string;
} {
  switch (languageCode) {
    case 'kn-IN':
      return {
        nativeScript: 'ನಮಸ್ಕಾರ, ಇದು ನಮ್ಮ ಭಾಷಾ ಸಹಾಯಕ — ನಾವಿಬ್ಬರೂ ಮಾತಾಡೋಕೆ ಸಹಾಯ ಮಾಡುತ್ತೆ.',
        romanized: 'Namaskara, idu namma bhaasha sahaayaka — naavibbaroo maataadoke sahaaya maadutte.',
        english: 'Hello, this is a small translation helper so we can understand each other easily.',
      };
    case 'ta-IN':
      return {
        nativeScript: 'வணக்கம், இது ஒரு சின்ன மொழிபெயர்ப்பு உதவி — நம்ம பேச உதவும்.',
        romanized: 'Vanakkam, idhu oru sinna mozhipeyarppu udhavi — namma pesa udhavum.',
        english: 'Hello, this is a small translation helper so we can understand each other easily.',
      };
    case 'mr-IN':
      return {
        nativeScript: 'नमस्कार, हे आपल्या संवादासाठी एक लहान भाषांतर मदतगार आहे.',
        romanized: 'Namaskar, he aaplya samvaadaasaathi ek lahaan bhaashaantar madatgaar aahe.',
        english: 'Hello, this is a small translation helper so we can understand each other easily.',
      };
    case 'te-IN':
      return {
        nativeScript: 'నమస్కారం, మనం సులభంగా మాట్లాడుకోవడానికి ఇది ఒక చిన్న అనువాద సహాయకం.',
        romanized: 'Namaskaram, manam sulabhanga maatlaadukovadaaniki idhi oka chinna anuvaada sahaayakam.',
        english: 'Hello, this is a small translation helper so we can understand each other easily.',
      };
    default:
      return {
        nativeScript: 'Hello — this helper translates aloud so we can understand each other.',
        romanized: 'Hello — this helper translates aloud.',
        english: 'Hello, this is a small translation helper so we can understand each other easily.',
      };
  }
}

export interface TextSegment {
  text: string;
  highlight: boolean;
}

/**
 * Splits phrases so prices (₹50, 120), digits, and common code-mixed landmarks
 * render inside bold bordered inline boxes to prevent street glance misreads.
 */
export function splitHighlightTokens(text: string): TextSegment[] {
  if (!text) return [];
  const regex =
    /(₹\s?\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?(?:\s?(?:ft|km|m|rs|rupees|roopayi|roobaai))?|\b(?:BDA Complex|Indiranagar|MG Road|Mylapore|T\. Nagar|Dadar|Metro|Left|Right|100ft)\b)/gi;

  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index), highlight: false });
    }
    segments.push({ text: match[0], highlight: true });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex), highlight: false });
  }

  return segments.length > 0 ? segments : [{ text, highlight: false }];
}

export function detectCodeMixInput(text: string, targetLang: LanguageCode): boolean {
  const hasIndic = /[\u0900-\u0DFF]/.test(text);
  const hasLatin = /[a-zA-Z]{2,}/.test(text);
  if (hasIndic && hasLatin) return true;
  if (targetLang === 'kn-IN' && /\b(anna|akka|meter|bhaiya|kodi|nillisi|swalpa)\b/i.test(text) && hasLatin) {
    return true;
  }
  if (targetLang === 'ta-IN' && /\b(anna|akka|konjam|meter|evvalavu|kodunga|nandri)\b/i.test(text) && hasLatin) {
    return true;
  }
  if (targetLang === 'mr-IN' && /\b(bhau|kaka|dada|meter|kiti|chala|na)\b/i.test(text) && hasLatin) {
    return true;
  }
  if (targetLang === 'te-IN' && /\b(andi|garu|anna|meter|entha|konchem)\b/i.test(text) && hasLatin) {
    return true;
  }
  return false;
}

export const ERRAND_SHORTCUTS: Array<{
  id: string;
  label: string;
  subtitle: string;
  category: PrepCategory;
}> = [
  { id: 'errand-auto', label: 'Auto / Transit', subtitle: 'Fares, stops & meter cue', category: 'transit' },
  { id: 'errand-food', label: 'Food / Counter', subtitle: 'Orders, coffee & spice level', category: 'food' },
  { id: 'errand-market', label: 'Market / Kirana', subtitle: 'Prices, politeness & thanks', category: 'polite' },
];

export const CLIENT_SESSION_KEY = 'lets_talk_session_id_v1';

export function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'ssr-session';
  try {
    const existing = window.localStorage.getItem(CLIENT_SESSION_KEY);
    if (existing && existing.length > 4) return existing;
    const next = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(CLIENT_SESSION_KEY, next);
    return next;
  } catch {
    return `sess_${Date.now().toString(36)}`;
  }
}

export function formatShortTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function formatElapsed(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

const INDIC_SCRIPT_REGEX = /[\u0900-\u0D7F]/;

export function containsIndicScript(text: string): boolean {
  return INDIC_SCRIPT_REGEX.test(text);
}

function normKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns the unambiguous English meaning for a BridgeTurn (supports both new turns
 * with `englishMeaning` and legacy saved turns where `translatedText` held Indic script).
 * Never duplicates `nativeScript` or returns target Indic script.
 */
export function getTurnEnglishMeaning(turn: BridgeTurn): string {
  const nativeNorm = normKey(turn.nativeScript ?? '');
  const isCleanEnglish = (candidate?: string): string | null => {
    const trimmed = candidate?.trim() ?? '';
    if (!trimmed) return null;
    if (containsIndicScript(trimmed)) return null;
    if (nativeNorm && normKey(trimmed) === nativeNorm) return null;
    return trimmed;
  };

  const explicit = isCleanEnglish(turn.englishMeaning);
  if (explicit) return explicit;

  if (turn.speaker === 'user') {
    const orig = isCleanEnglish(turn.originalText);
    if (orig) return orig;
    const translated = isCleanEnglish(turn.translatedText);
    if (translated) return translated;
  } else {
    const translated = isCleanEnglish(turn.translatedText);
    if (translated) return translated;
    const orig = isCleanEnglish(turn.originalText);
    if (orig) return orig;
  }

  return '';
}

export interface BuildBridgeTurnParams {
  id: string;
  speaker: 'user' | 'local';
  originalText: string;
  languageCode: LanguageCode;
  response: BridgeTurnResponse;
  codeMixDetected?: boolean;
  timestamp?: string;
}

/**
 * Builds a clean BridgeTurn from a BridgeTurnResponse ensuring nativeScript,
 * romanized, and englishMeaning are all distinct and cleanly populated.
 */
export function buildBridgeTurnFromResponse(params: BuildBridgeTurnParams): BridgeTurn {
  const { id, speaker, originalText, languageCode, response, codeMixDetected } = params;
  const nativeScript = response.nativeScript.trim();
  const romanized = response.romanized.trim() || nativeScript;

  const fallbackEnglish =
    !containsIndicScript(originalText) && originalText.trim()
      ? originalText.trim()
      : !containsIndicScript(response.translatedText) && response.translatedText.trim()
        ? response.translatedText.trim()
        : '';

  const englishMeaning =
    response.englishMeaning?.trim() && !containsIndicScript(response.englishMeaning)
      ? response.englishMeaning.trim()
      : fallbackEnglish;

  const translatedText =
    speaker === 'local'
      ? englishMeaning || response.translatedText.trim()
      : response.translatedText.trim() || nativeScript;

  return {
    id,
    speaker,
    originalText,
    originalLanguage: speaker === 'local' ? languageCode : 'en-IN',
    translatedText,
    englishMeaning: englishMeaning || undefined,
    nativeScript,
    romanized,
    setuIntermediaryNote: response.setuIntermediaryNote,
    politenessScore: response.politenessScore,
    timestamp: params.timestamp ?? new Date().toISOString(),
    latencyMs: response.latencyMs,
    requestId: response.requestId,
    codeMixDetected,
  };
}

/**
 * Deterministically extracts >= 1 high-value phrase from completed encounter turns
 * when a post-encounter summary call fails or a 1-turn chat yields zero LLM candidates.
 */
export function buildFallbackCapturedPhrasesFromTurns(
  turns: BridgeTurn[],
  city: string,
  languageName: string
): ExtractedVocabPayload[] {
  const validTurns = turns.filter((t) => {
    if (t.superseded) return false;
    return Boolean(
      t.nativeScript?.trim() ||
        t.romanized?.trim() ||
        t.englishMeaning?.trim() ||
        t.translatedText?.trim() ||
        t.originalText?.trim()
    );
  });

  if (validTurns.length === 0) return [];

  // Prefer local turns and turns with Indic script first so the best street phrases are captured
  const ranked = [...validTurns].sort((a, b) => {
    const score = (t: BridgeTurn) =>
      (t.speaker === 'local' ? 4 : 0) +
      (containsIndicScript(t.nativeScript ?? '') ? 2 : 0) +
      (!t.isCachedChip ? 1 : 0);
    return score(b) - score(a);
  });

  const seenNative = new Set<string>();
  const seenRoman = new Set<string>();
  const out: ExtractedVocabPayload[] = [];

  for (const turn of ranked) {
    if (out.length >= 4) break;
    const nativeScript =
      turn.nativeScript?.trim() || turn.romanized?.trim() || turn.originalText?.trim() || '';
    const romanized =
      turn.romanized?.trim() || turn.nativeScript?.trim() || turn.originalText?.trim() || '';
    if (!nativeScript && !romanized) continue;

    const nativeKey = normKey(nativeScript);
    const romanKey = normKey(romanized);
    if (
      (nativeKey && seenNative.has(nativeKey)) ||
      (romanKey && seenRoman.has(romanKey))
    ) {
      continue;
    }

    if (nativeKey) seenNative.add(nativeKey);
    if (romanKey) seenRoman.add(romanKey);

    const english =
      getTurnEnglishMeaning(turn) ||
      `Useful ${languageName} phrase for ${city}`;
    const culturalNote =
      turn.setuIntermediaryNote?.trim() ||
      `Captured from your ${city} ${languageName} conversation.`;

    out.push({
      nativeScript,
      romanized,
      english,
      culturalNote,
    });
  }

  return out;
}

export {
  CLIENT_TELEMETRY_STORAGE_KEY,
  clearClientTelemetryState,
  computeLatencyPercentile,
  createEmptyClientTelemetryState,
  loadClientTelemetryState,
  mergeTelemetrySnapshot,
  persistAndRecordClientCall,
  recordClientApiResponse,
  recordClientObservedCall,
  saveClientTelemetryState,
  type ApiResponseTelemetryPayload,
  type ClientObservedCall,
  type ClientTelemetryState,
} from './clientTelemetry';
