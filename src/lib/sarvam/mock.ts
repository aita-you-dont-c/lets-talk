import crypto from 'node:crypto';
import type {
  BridgeTurnRequest,
  BridgeTurnResponse,
  LanguageCode,
  PracticeEvalRequest,
  PracticeEvalResponse,
  PracticeVerdict,
  PrepPackRequest,
  PrepPackResponse,
  SignScanResponse,
  SimulateStrangerRequest,
  SimulateStrangerResponse,
  SoundRequest,
  SoundResponse,
  SttResponse,
  TtsRequest,
  TtsResponse,
  UserLanguage,
} from '@/types';
import { SAMPLE_SIGNS } from '@/lib/content/signs';
import { biKey } from '@/lib/i18n/languages';
import { soundFor } from '@/lib/script';
import { alignParts, lineMatch, splitWords } from './align';
import { getExpressiveTtsPublicLabel } from './env';
import { getGuardrailStatus } from './guardrails';
import {
  findMeaning,
  findNative,
  isTipLine,
  meaningOf,
  nativeOf,
  pretendReply,
  repliesTo,
  stockLine,
  type StockLine,
} from './phrasebook';
import { directionOf, fitsReader } from './direction';
import { shapeBridge, shapePrepPhrase, shapeSign, shapeSignItem, shapeSimulate, soundBiFor, type AnswerMeta } from './shape';

/* Sample mode: the same shapes as the live answers, from stock lines, at no cost. */

export function generateMockWavBase64(text: string, slow = false): string {
  const sampleRate = 8000;
  const numSamples = slow ? 2200 : 1800; // ~0.225s - 0.275s -> ~3.6-4.4 KB WAV
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0, 'ascii');
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8, 'ascii');
  buffer.write('fmt ', 12, 'ascii');
  buffer.writeUInt32LE(16, 16); // PCM fmt chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write('data', 36, 'ascii');
  buffer.writeUInt32LE(dataSize, 40);

  const seedShift = (text.length % 5) * 18;
  const freq1 = (slow ? 440 : 523.25) + seedShift;
  const freq2 = (slow ? 554.37 : 659.25) + seedShift;
  const split = Math.floor(numSamples * 0.45);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const freq = i < split ? freq1 : freq2;
    const localProgress = i < split ? i / split : (i - split) / (numSamples - split);
    const envelope = Math.sin(Math.PI * localProgress);
    const sample = Math.sin(2 * Math.PI * freq * t) * envelope * 0.22;
    const int16 = Math.max(-32767, Math.min(32767, Math.round(sample * 32767)));
    buffer.writeInt16LE(int16, 44 + i * 2);
  }

  return buffer.toString('base64');
}

function sampleMeta(prefix: string, latencyMs: number, sessionId?: string): AnswerMeta {
  return {
    requestId: `mock_${prefix}_${crypto.randomUUID().slice(0, 8)}`,
    latencyMs,
    cached: false,
    mocked: true,
    warnings: null,
    guardrailStatus: getGuardrailStatus(sessionId),
  };
}

/** Picks the same line for the same text, for lines sample mode does not know. */
function pick(text: string, from: StockLine[]): StockLine {
  return from[[...text].reduce((sum, char) => sum + (char.codePointAt(0) ?? 0), 0) % from.length];
}

export function mockBridgeTurn(req: BridgeTurnRequest): BridgeTurnResponse {
  const user = req.userLanguage ?? 'en-IN';
  const { saidLocally, needsNative } = directionOf(req);
  const text = req.text.trim();

  let id: StockLine;
  let meaning: string;
  if (saidLocally) {
    id =
      findNative(text, req.languageCode) ??
      findMeaning(text) ??
      pick(text, req.speaker === 'local' ? ['comeIn', 'okay'] : ['yes', 'again']);
    meaning = meaningOf(id, user);
    // "220" is always misheard as ₹120, so that a number we are unsure of can be tried out.
    if (/220/.test(text)) meaning = meaningOf('fare', user);
    else if (!findNative(text, req.languageCode) && /\d/.test(text)) {
      meaning = `₹${text.match(/\d[\d,.:]*/)?.[0]}`;
    }
  } else {
    id = findMeaning(text) ?? pick(text, ['yes', 'again']);
    meaning = fitsReader(text, user) ? text : meaningOf(id, user);
  }
  const nativeScript = needsNative ? nativeOf(id, req.languageCode) : text;

  return shapeBridge(
    req,
    { nativeScript, meaning, sound: soundFor(nativeScript, req.languageCode, user), isTip: isTipLine(id), saidLocally },
    sampleMeta('bridge', 42, req.sessionId)
  );
}

export function mockSound(req: SoundRequest): SoundResponse {
  return {
    sound: soundFor(req.text, req.languageCode, req.userLanguage ?? 'en-IN'),
    soundBi: soundBiFor(req.text, req.languageCode),
    ...sampleMeta('sound', 12, req.sessionId),
  };
}

/** Sample-mode counterpart for Pretend chats (never used silently in live mode). */
export function mockSimulateStranger(req: SimulateStrangerRequest): SimulateStrangerResponse {
  const user = req.userLanguage ?? 'en-IN';
  const userMessage = (req.userMessage || req.userMessageEnglish || '').trim();
  const id = pretendReply({
    about: `${req.localRole} ${req.scenario}`,
    userSaid: userMessage,
    recentTexts: (req.recentTurns ?? []).map((turn) => turn.text),
    languageCode: req.languageCode,
  });
  return shapeSimulate(
    stockLine(id, req.languageCode, user),
    repliesTo(id, req.languageCode, user),
    sampleMeta('sim', 38, req.sessionId)
  );
}

export function mockTts(req: TtsRequest, cached = false): TtsResponse {
  const modelLabel = req.mode === 'expressive' ? getExpressiveTtsPublicLabel() : 'Bulbul v4 Flash';
  return {
    audioBase64: generateMockWavBase64(req.text, (req.pace ?? 1.0) < 0.9),
    mimeType: 'audio/wav',
    modelLabel,
    modelPublicLabel: modelLabel,
    ...sampleMeta('tts', 18, req.sessionId),
    cached,
  };
}

/** A short chat at a tea stall: they ask, the user answers, and round again. */
const HEARD: Array<[them: StockLine, user: StockLine]> = [
  ['sugar', 'little'],
  ['price', 'noChange'],
  ['okay', 'thanks'],
  ['closes', 'yes'],
];
const MAX_SESSIONS = 500;

const globalForMock = globalThis as unknown as {
  __sarthaMockHeard?: Map<string, { any: number; them: number; user: number }>;
};

export interface MockSttOptions {
  userLanguage?: UserLanguage;
  /** The line being practised. "~" before it clips the last word; "-" alone is silence. */
  expected?: string;
}

function clipLastWord(line: string): string {
  const words = splitWords(line);
  const last = [...(words.pop() ?? '')];
  if (words.length >= 2 && last.length <= 2) {
    return words.join(' ');
  }
  const keep = Math.max(1, Math.floor(last.length / 3));
  return [...words, last.slice(0, keep).join('')].join(' ');
}

export function mockStt(
  languageCode: LanguageCode | string,
  sessionId?: string,
  { userLanguage = 'en-IN', expected }: MockSttOptions = {}
): SttResponse {
  const answer = (transcript: string, code: string): SttResponse => ({
    transcript,
    languageCode: code,
    detectedLanguageCode: code,
    ...sampleMeta('stt', 35, sessionId),
  });
  const cityLanguage = languageCode === 'unknown' ? undefined : languageCode;

  if (expected) {
    if (expected === '-') return answer('', languageCode);
    return answer(expected.startsWith('~') ? clipLastWord(expected.slice(1)) : expected, languageCode);
  }

  const sessions = (globalForMock.__sarthaMockHeard ??= new Map());
  const key = sessionId ?? 'anonymous-local';
  const count = sessions.get(key) ?? { any: 0, them: 0, user: 0 };
  if (!sessions.has(key) && sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value ?? '');
  sessions.set(key, count);

  const isUser = cityLanguage ? cityLanguage === 'en-IN' || cityLanguage === userLanguage : count.any++ % 2 === 1;
  if (isUser) {
    const [, id] = HEARD[count.user++ % HEARD.length];
    const code = cityLanguage === 'hi-IN' || cityLanguage === 'en-IN' ? cityLanguage : userLanguage;
    return answer(meaningOf(id, code as UserLanguage), code);
  }
  const code = (cityLanguage ?? mockCityLanguage(sessionId)) as LanguageCode;
  const [id] = HEARD[count.them++ % HEARD.length];
  return answer(nativeOf(id, code), code);
}

/** "unknown" does not say which city this is, so sample mode goes by the last language used. */
const globalForCity = globalThis as unknown as { __sarthaMockCity?: Map<string, LanguageCode> };

export function noteMockCity(languageCode: LanguageCode, sessionId?: string): void {
  const cities = (globalForCity.__sarthaMockCity ??= new Map());
  if (cities.size >= MAX_SESSIONS) cities.clear();
  cities.set(sessionId ?? 'anonymous-local', languageCode);
}

function mockCityLanguage(sessionId?: string): LanguageCode {
  return globalForCity.__sarthaMockCity?.get(sessionId ?? 'anonymous-local') ?? 'kn-IN';
}

export function resetMockSpeech(): void {
  globalForMock.__sarthaMockHeard?.clear();
  globalForCity.__sarthaMockCity?.clear();
}

export function mockPrepPack(req: PrepPackRequest, cached = false): PrepPackResponse {
  const user = req.userLanguage ?? 'en-IN';
  const about = `${req.category} ${req.role ?? ''} ${req.situation ?? ''} ${req.topic}`;
  const plan: Array<{ id: StockLine; who: 'you' | 'them' }> =
    /more everyday lines/i.test(about)
      ? [
          { id: 'noChange', who: 'you' },
          { id: 'willGo', who: 'you' },
          { id: 'stop', who: 'you' },
          { id: 'closes', who: 'them' },
        ]
      : /transit|auto|driver|taxi|cab|metro|bus|ऑटो|टैक्सी/i.test(about)
        ? [
            { id: 'willGo', who: 'you' },
            { id: 'howMuch', who: 'you' },
            { id: 'meter', who: 'you' },
            { id: 'whereTo', who: 'them' },
          ]
        : /food|tea|coffee|caf|mess|menu|stall|चाय|खाना/i.test(about)
          ? [
              { id: 'tea', who: 'you' },
              { id: 'little', who: 'you' },
              { id: 'howMuch', who: 'you' },
              { id: 'sugar', who: 'them' },
            ]
          : /barber|haircut|salon|trim|shave|नाई|बाल/i.test(about)
            ? [
                { id: 'lower', who: 'you' },
                { id: 'slowly', who: 'you' },
                { id: 'enough', who: 'you' },
                { id: 'change', who: 'them' },
              ]
            : [
                { id: 'slowly', who: 'you' },
                { id: 'noChange', who: 'you' },
                { id: 'lower', who: 'you' },
                { id: 'closes', who: 'them' },
              ];
  return {
    phrases: plan.map(({ id, who }) => {
      const base = stockLine(id, req.languageCode, user);
      return shapePrepPhrase(req, {
        ...base,
        who,
        soundBi: soundBiFor(base.nativeScript, req.languageCode),
        meaningBi: {
          en: meaningOf(id, 'en-IN'),
          hi: meaningOf(id, 'hi-IN'),
          [biKey(user)]: meaningOf(id, user),
        },
        situation: req.situation?.trim() || undefined,
      });
    }),
    ...sampleMeta('prep', 32, req.sessionId),
    cached,
  };
}

export function mockPracticeEval(req: PracticeEvalRequest): PracticeEvalResponse {
  const street = req.mode === 'street';
  const target = req.targetNative || req.targetRomanized;
  const match = street ? 1 : lineMatch(target, req.spokenTranscript, req.languageCode);
  const cameThrough = match >= 1;
  const masteryProbability = Number((cameThrough ? 0.93 : 0.25 + match * 0.3).toFixed(2));
  const verdict: PracticeVerdict = cameThrough ? 'mastered' : masteryProbability >= 0.5 ? 'uncertain' : 'keep_practicing';

  return {
    cameThrough,
    parts: street
      ? splitWords(req.spokenTranscript).map((word) => ({ target: word, hit: true }))
      : alignParts(target, req.spokenTranscript, req.languageCode, cameThrough),
    masteryProbability,
    politenessProbability: 0.85,
    verdict,
    feedbackTip: cameThrough
      ? 'That came through.'
      : verdict === 'uncertain'
        ? "Couldn't tell clearly. Did it come out right?"
        : 'Listen once, then try it again.',
    heardSummary: req.spokenTranscript.trim(),
    ...sampleMeta('prism', 28, req.sessionId),
  };
}


export function mockScanDocument(input: {
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  userLanguage?: UserLanguage;
  sessionId?: string;
}): SignScanResponse {
  const user = input.userLanguage ?? 'en-IN';
  const sign = SAMPLE_SIGNS[input.languageCode] ?? SAMPLE_SIGNS['kn-IN'];
  // Sample signs are written in English and Hindi; other readers see the English in sample mode.
  const at = user === 'hi-IN' ? 1 : 0;
  const meta = sampleMeta('docai', 65, input.sessionId);
  return {
    ...shapeSign({
      documentType: sign.type,
      headline: sign.headline[at],
      rawExtractedText: sign.items.map(([native]) => native).join('\n'),
      items: sign.items.map(([nativeScript, ...meaning]) =>
        shapeSignItem({ nativeScript, meaning: meaning[at] }, sign.type, input.languageCode, user)
      ),
      pageCount: 1,
      blockCount: sign.items.length,
      jobId: meta.requestId,
    }),
    ...meta,
  };
}
