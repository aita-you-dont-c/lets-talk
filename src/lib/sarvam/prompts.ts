import type {
  BridgeTurnRequest,
  CityNoteCategory,
  ExtractedCityNotePayload,
  ExtractedVocabPayload,
  PracticeEvalRequest,
  PrepCategory,
  PrepPackRequest,
  SimulateStrangerRequest,
} from '@/types';
import { clampConversationHistory } from './guardrails';

export interface BridgePromptPayload {
  translatedText: string;
  englishMeaning?: string;
  nativeScript: string;
  romanized: string;
  setuIntermediaryNote: string;
  politenessScore: number;
  extractedVocab: ExtractedVocabPayload[];
  extractedCityNotes: ExtractedCityNotePayload[];
}

export interface SimulatePromptPayload {
  localNativeScript: string;
  localRomanized: string;
  englishMeaning: string;
  setuCulturalNote: string;
  extractedVocab: ExtractedVocabPayload[];
  extractedCityNotes: ExtractedCityNotePayload[];
  suggestedUserReplies: string[];
}

export interface PrepPackPromptPayload {
  phrases: Array<{
    category: PrepCategory;
    english: string;
    nativeScript: string;
    romanized: string;
    culturalTip: string;
  }>;
}

export interface PracticeCoachPromptPayload {
  feedbackTip: string;
  naturalAlternative?: string;
}

const VALID_CITY_CATEGORIES: ReadonlySet<CityNoteCategory> = new Set([
  'etiquette',
  'place',
  'food',
  'transit',
  'slang',
]);

const VALID_PREP_CATEGORIES: ReadonlySet<PrepCategory> = new Set([
  'greetings',
  'polite',
  'numbers',
  'transit',
  'food',
  'etiquette',
]);

const INDIC_SCRIPT_REGEX = /[\u0900-\u0D7F]/;

export function containsIndicScript(text: string): boolean {
  return INDIC_SCRIPT_REGEX.test(text);
}

export function normalizeForCompare(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeAlphanumeric(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

const FARE_QUESTION_PATTERN =
  /\b(how much|what(?:'s| is) the fare|how many rupees|kitna|evvalavu|eshtu|entha|kiti)\b/i;

export function isEchoingUserMessage(
  userMessages: string[],
  candidateEnglish: string
): boolean {
  const cleanCandidate = candidateEnglish.trim();
  if (!cleanCandidate) return false;

  const candNorm = cleanCandidate
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const candTokens = tokenizeAlphanumeric(cleanCandidate);
  const candTokenSet = new Set(candTokens);
  const candIsQuestion = cleanCandidate.includes('?');
  const candAsksFare =
    /\bhow much\b/i.test(cleanCandidate) &&
    (candIsQuestion ||
      /\b(will it be|is it|does it cost|fare|cost|charge|to )\b/i.test(cleanCandidate));

  for (const rawUser of userMessages) {
    const cleanUser = rawUser.trim();
    if (!cleanUser) continue;

    const userNorm = cleanUser
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!userNorm || !candNorm) continue;

    // Exact normalized echo
    if (candTokens.length >= 2 && candNorm === userNorm) {
      return true;
    }

    // Repeating a "how much..." fare question back when the user just asked a fare question
    const userAsksFare = FARE_QUESTION_PATTERN.test(cleanUser);
    if (userAsksFare && candAsksFare) {
      return true;
    }

    // High token overlap (>75%) with the user's utterance/question
    const userTokens = tokenizeAlphanumeric(cleanUser);
    const userTokenSet = new Set(userTokens);
    if (userTokenSet.size === 0 || candTokenSet.size < 3) continue;

    let overlap = 0;
    for (const token of candTokenSet) {
      if (userTokenSet.has(token)) overlap += 1;
    }
    const candOverlapRatio = overlap / candTokenSet.size;
    const userOverlapRatio = overlap / userTokenSet.size;
    const userIsQuestion = cleanUser.includes('?');
    const candStartsWithAffirmation = /^(yes|yeah|sure|okay|ok|alright|no|sorry|it will be|it is|that is)\b/i.test(
      cleanCandidate
    );

    if (
      candOverlapRatio > 0.75 &&
      (userOverlapRatio >= 0.6 || (userIsQuestion && (candIsQuestion || !candStartsWithAffirmation)))
    ) {
      return true;
    }
  }

  return false;
}

export function sanitizeCityNoteCategory(
  value: unknown,
  fallback: CityNoteCategory = 'etiquette'
): CityNoteCategory {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as CityNoteCategory;
    if (VALID_CITY_CATEGORIES.has(lower)) return lower;
  }
  return fallback;
}

export function sanitizePrepCategory(
  value: unknown,
  fallback: PrepCategory = 'polite'
): PrepCategory {
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase() as PrepCategory;
    if (VALID_PREP_CATEGORIES.has(lower)) return lower;
  }
  return fallback;
}

export function parseStructuredJson<T>(
  raw: string,
  fallback: T
): { data: T; parsed: boolean } {
  if (!raw || typeof raw !== 'string') {
    return { data: fallback, parsed: false };
  }

  // Strip markdown code fences such as ```json ... ``` or ``` ... ```
  let cleaned = raw.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }

  // Try direct parse first
  try {
    const parsed = JSON.parse(cleaned) as T;
    if (parsed !== null && typeof parsed === 'object') {
      return { data: parsed, parsed: true };
    }
  } catch {
    // Fall through to substring extraction
  }

  // Extract outermost JSON object or array
  const firstObj = cleaned.indexOf('{');
  const lastObj = cleaned.lastIndexOf('}');
  const firstArr = cleaned.indexOf('[');
  const lastArr = cleaned.lastIndexOf(']');

  let candidate = '';
  if (firstObj !== -1 && lastObj > firstObj && (firstArr === -1 || firstObj < firstArr)) {
    candidate = cleaned.slice(firstObj, lastObj + 1);
  } else if (firstArr !== -1 && lastArr > firstArr) {
    candidate = cleaned.slice(firstArr, lastArr + 1);
  }

  if (!candidate) {
    return { data: fallback, parsed: false };
  }

  try {
    const parsed = JSON.parse(candidate) as T;
    if (parsed !== null && typeof parsed === 'object') {
      return { data: parsed, parsed: true };
    }
  } catch {
    // Return fallback safely
  }

  return { data: fallback, parsed: false };
}

export function buildBridgePrompts(req: BridgeTurnRequest): {
  system: string;
  user: string;
} {
  const recent = clampConversationHistory(req.recentTurns, 6);
  const contextText =
    recent.length > 0
      ? recent.map((t) => `${t.speaker}: ${t.text}`).join('\n')
      : 'None';

  const direction =
    req.speaker === 'user'
      ? `The traveler (English speaker) says something to be spoken politely in ${req.languageName} (${req.languageCode}) in ${req.city}.`
      : `A local person in ${req.city} speaks in ${req.languageName} (${req.languageCode}) or Indian English. Translate for the traveler into clear English while preserving the local ${req.languageName} phrase in native script and romanization.`;

  const system = [
    `You are the Let's Talk local bridge, a warm, street-smart third-person AI language & cultural intermediary helping a traveler in ${req.city} communicate naturally in ${req.languageName} (${req.languageCode}).`,
    'Speak like a real respectful local—never stiff textbook translations.',
    'Return ONLY valid JSON with these exact keys:',
    '{"translatedText":string,"englishMeaning":string,"nativeScript":string,"romanized":string,"setuIntermediaryNote":string,"politenessScore":number,"extractedVocab":[{"nativeScript":string,"romanized":string,"english":string,"culturalNote":string}],"extractedCityNotes":[{"title":string,"content":string,"category":"etiquette"|"place"|"food"|"transit"|"slang"}]}',
    'Strict 3-line fidelity rules:',
    `- nativeScript: natural street ${req.languageName} in native script ONLY.`,
    '- romanized: EXACT word-for-word phonetic Latin transliteration of nativeScript in the same word order. Never drop, invent, or substitute words (every native word must map phonetically to its matching romanized word).',
    req.speaker === 'user'
      ? '- englishMeaning: clear plain English meaning of what the traveler is saying (NEVER native Indic script). Keep translatedText as the polite target-language nativeScript phrase.'
      : '- englishMeaning AND translatedText: clear plain English translation of what the local said (NEVER native Indic script).',
    '- nativeScript, romanized, and englishMeaning must be 3 distinct, non-duplicate strings.',
    '- Keep JSON compact (<180 tokens): setuIntermediaryNote in concise English under 14 words; politenessScore 0-100; include exactly 1 key extractedVocab item (short <10-word culturalNote) and 0-1 brief extractedCityNotes item only when a local place/custom appears.',
  ].join('\n');

  const user = [
    `Direction: ${direction}`,
    req.scenario ? `Scenario: ${req.scenario}` : '',
    `Recent turns:\n${contextText}`,
    `Current utterance (${req.speaker}): ${req.text}`,
  ]
    .filter(Boolean)
    .join('\n');

  return { system, user };
}

export function buildSimulateStrangerPrompts(req: SimulateStrangerRequest): {
  system: string;
  user: string;
} {
  const recent = clampConversationHistory(req.recentTurns, 6);
  const contextText =
    recent.length > 0
      ? recent.map((t) => `${t.speaker}: ${t.text}`).join('\n')
      : 'Opening exchange';

  const system = [
    `You are roleplaying a realistic, friendly local ${req.localRole} in ${req.city} speaking natural street ${req.languageName} (${req.languageCode}), with Let's Talk adding a brief cultural note.`,
    `CRITICAL SPEAKER-ROLE LOCK: The latest user message is what the traveler/passenger/customer JUST asked or said to YOU. You MUST reply strictly IN CHARACTER as the ${req.localRole} answering or responding to them (for example: an auto driver quotes a realistic rupee fare or agrees/declines the meter; a vendor/waiter confirms the order, spice level, or total price; a local gives a short landmark direction).`,
    'NEVER repeat, translate, paraphrase, or echo the traveler\'s question back as your own line. Never ask "how much" for the passenger\'s fare when the passenger just asked you how much!',
    'Return ONLY valid JSON with these exact keys:',
    '{"localNativeScript":string,"localRomanized":string,"englishMeaning":string,"setuCulturalNote":string,"extractedVocab":[{"nativeScript":string,"romanized":string,"english":string,"culturalNote":string}],"extractedCityNotes":[{"title":string,"content":string,"category":"etiquette"|"place"|"food"|"transit"|"slang"}],"suggestedUserReplies":[string,string]}',
    'Rules:',
    `- localNativeScript: 1-2 short conversational sentences in ${req.languageName} native script spoken BY the ${req.localRole}.`,
    '- localRomanized: EXACT word-for-word phonetic Latin transliteration of localNativeScript in the exact same word order (do not drop, invent, or substitute words).',
    '- englishMeaning: clear plain English translation of localNativeScript (NEVER native Indic script).',
    '- setuCulturalNote: concise English tip under 18 words.',
    '- ALWAYS provide 1-2 extractedVocab items (never empty), 0-1 extractedCityNotes, and 2 short natural suggestedUserReplies in English for the traveler to respond with next.',
  ].join('\n');

  const user = [
    `Scenario: ${req.scenario}`,
    `Your role (reply ONLY as this person): ${req.localRole}`,
    `Recent turns:\n${contextText}`,
    `Traveler/passenger JUST said to you: "${req.userMessageEnglish}"`,
    `Reply now IN CHARACTER as the ${req.localRole} answering the traveler's message above.`,
  ].join('\n');

  return { system, user };
}

export const PREP_PACK_PHRASE_COUNT = 4;

/** Strict output schema: in plain JSON mode the model often stops after a single phrase. */
export const PREP_PACK_SCHEMA: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['phrases'],
  properties: {
    phrases: {
      type: 'array',
      minItems: PREP_PACK_PHRASE_COUNT,
      maxItems: PREP_PACK_PHRASE_COUNT,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['category', 'english', 'nativeScript', 'romanized', 'culturalTip'],
        properties: {
          category: {
            type: 'string',
            enum: ['greetings', 'polite', 'numbers', 'transit', 'food', 'etiquette'],
          },
          english: { type: 'string' },
          nativeScript: { type: 'string' },
          romanized: { type: 'string' },
          culturalTip: { type: 'string' },
        },
      },
    },
  },
};

export function buildPrepPackPrompts(req: PrepPackRequest): {
  system: string;
  user: string;
} {
  const system = [
    `You are the Let's Talk language guide, creating a pocket survival phrase pack for a traveler in ${req.city} learning ${req.languageName} (${req.languageCode}).`,
    'Return ONLY valid JSON with this exact schema:',
    '{"phrases":[{"category":"greetings"|"polite"|"numbers"|"transit"|"food"|"etiquette","english":string,"nativeScript":string,"romanized":string,"culturalTip":string}]}',
    `Provide exactly ${PREP_PACK_PHRASE_COUNT} practical, street-authentic everyday phrases (never archaic textbook lines). Keep culturalTip under 16 words in English.`,
  ].join('\n');

  const user = `City: ${req.city}\nLanguage: ${req.languageName} (${req.languageCode})\nCategory: ${req.category}\nTopic: ${req.topic}`;

  return { system, user };
}

export function buildPracticeCoachPrompts(
  req: PracticeEvalRequest,
  masteryProbability: number,
  politenessProbability: number
): {
  system: string;
  user: string;
} {
  const system = [
    `You are the Let's Talk ${req.languageName} speaking coach in ${req.city}.`,
    'Return ONLY valid JSON with these exact keys:',
    '{"feedbackTip":string,"naturalAlternative":string}',
    `CRITICAL: Write feedbackTip strictly in clear, encouraging English ONLY (under 22 words, warm, specific, and practical). NEVER write feedbackTip in ${req.languageName} native script—beginners need English coaching, referencing romanized pronunciation (e.g., "${req.targetRomanized}") where helpful.`,
  ].join('\n');

  const user = [
    `Target (${req.languageName}): "${req.targetNative}" (${req.targetRomanized}) = "${req.targetEnglish}"`,
    `Learner said: "${req.spokenTranscript}"`,
    `Calibrated mastery: ${Math.round(masteryProbability * 100)}%, politeness: ${Math.round(politenessProbability * 100)}%`,
  ].join('\n');

  return { system, user };
}

export interface SignDigestPromptPayload {
  documentType?: string;
  headlineEnglish?: string;
  navigationTip?: string;
  items?: Array<{
    english?: string;
    romanized?: string;
    nativeScript?: string;
    note?: string;
  }>;
  suggestedCityNote?: {
    title?: string;
    content?: string;
    category?: string;
  } | null;
}

export function sanitizeSignDocumentType(
  raw: string | undefined
): 'signboard' | 'menu' | 'transit' | 'fare_card' | 'notice' | 'other' {
  const clean = (raw ?? '').toLowerCase().trim();
  if (
    clean === 'signboard' ||
    clean === 'menu' ||
    clean === 'transit' ||
    clean === 'fare_card' ||
    clean === 'notice'
  ) {
    return clean;
  }
  return 'other';
}

export function buildSignDigestPrompts(input: {
  city: string;
  languageName: string;
  languageCode: string;
  extractedText: string;
}): {
  system: string;
  user: string;
} {
  const system = [
    `You are the Let's Talk street navigation guide in ${input.city} (${input.languageName}, ${input.languageCode}).`,
    'A traveler photographed a local street signboard, bus board, shop menu, fare card, or notice using their camera because they are learning to SPEAK the language, NOT read the written script.',
    'Return ONLY valid JSON with this exact schema:',
    '{"documentType":"signboard"|"menu"|"transit"|"fare_card"|"notice"|"other","headlineEnglish":string,"navigationTip":string,"items":[{"english":string,"romanized":string,"nativeScript":string,"note":string}],"suggestedCityNote":{"title":string,"content":string,"category":"etiquette"|"place"|"food"|"transit"|"slang"}|null}',
    'Rules:',
    '- headlineEnglish: clear 1-sentence plain English summary of what this sign/menu/board tells the traveler right now.',
    '- navigationTip: 1 practical street-navigation or local ordering/transit tip in plain English (under 24 words).',
    '- items: 2 to 6 most actionable entries (dish names + prices, bus stops, directions, rules). For each item: clear english meaning, easy romanized pronunciation so the traveler can say it aloud, original nativeScript, and short note (e.g. price or usage cue).',
    '- suggestedCityNote: 1 practical reusable city/place/food/transit tip worth saving to the City Diary, or null if purely generic.',
  ].join('\n');

  const user = [
    `City: ${input.city}`,
    `Language: ${input.languageName} (${input.languageCode})`,
    'Text parsed by Sarvam Document AI (Vision):',
    input.extractedText.slice(0, 1800),
  ].join('\n');

  return { system, user };
}
