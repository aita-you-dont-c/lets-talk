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
    '{"translatedText":string,"nativeScript":string,"romanized":string,"setuIntermediaryNote":string,"politenessScore":number,"extractedVocab":[{"nativeScript":string,"romanized":string,"english":string,"culturalNote":string}],"extractedCityNotes":[{"title":string,"content":string,"category":"etiquette"|"place"|"food"|"transit"|"slang"}]}',
    'Rules: keep setuIntermediaryNote under 18 words; politenessScore 0-100; extract 1-2 useful vocab items and 0-1 crisp city/culture note.',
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
    'Return ONLY valid JSON with these exact keys:',
    '{"localNativeScript":string,"localRomanized":string,"englishMeaning":string,"setuCulturalNote":string,"extractedVocab":[{"nativeScript":string,"romanized":string,"english":string,"culturalNote":string}],"extractedCityNotes":[{"title":string,"content":string,"category":"etiquette"|"place"|"food"|"transit"|"slang"}],"suggestedUserReplies":[string,string]}',
    'Rules: localNativeScript must be in the native script of the language (1-2 short conversational sentences); provide 1-2 extractedVocab items, 0-1 extractedCityNotes, and 2 short natural suggestedUserReplies in English.',
  ].join('\n');

  const user = [
    `Scenario: ${req.scenario}`,
    `Recent turns:\n${contextText}`,
    `Traveler just said: "${req.userMessageEnglish}"`,
  ].join('\n');

  return { system, user };
}

export function buildPrepPackPrompts(req: PrepPackRequest): {
  system: string;
  user: string;
} {
  const system = [
    `You are the Let's Talk language guide, creating a pocket survival phrase pack for a traveler in ${req.city} learning ${req.languageName} (${req.languageCode}).`,
    'Return ONLY valid JSON with this exact schema:',
    '{"phrases":[{"category":"greetings"|"polite"|"numbers"|"transit"|"food"|"etiquette","english":string,"nativeScript":string,"romanized":string,"culturalTip":string}]}',
    'Provide exactly 4 practical, street-authentic everyday phrases (never archaic textbook lines). Keep culturalTip under 16 words.',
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
    'Write feedbackTip in clear English (under 22 words, warm, specific, and practical; include romanized pronunciation hints if helpful).',
  ].join('\n');

  const user = [
    `Target (${req.languageName}): "${req.targetNative}" (${req.targetRomanized}) = "${req.targetEnglish}"`,
    `Learner said: "${req.spokenTranscript}"`,
    `Calibrated mastery: ${Math.round(masteryProbability * 100)}%, politeness: ${Math.round(politenessProbability * 100)}%`,
  ].join('\n');

  return { system, user };
}
