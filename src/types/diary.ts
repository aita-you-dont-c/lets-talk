export type LanguageCode =
  | 'kn-IN'
  | 'ta-IN'
  | 'mr-IN'
  | 'te-IN'
  | 'hi-IN'
  | 'bn-IN'
  | 'ml-IN'
  | 'gu-IN'
  | 'pa-IN'
  | 'od-IN';

export type DiaryMode = 'prep' | 'bridge' | 'leisure';

export type PrepCategory =
  | 'greetings'
  | 'polite'
  | 'numbers'
  | 'transit'
  | 'food'
  | 'etiquette';

export interface PrepPhrase {
  id: string;
  category: PrepCategory;
  english: string;
  nativeScript: string;
  romanized: string;
  culturalTip: string;
  practicedCount: number;
}

export type TurnSpeaker = 'user' | 'local' | 'setu';

export interface BridgeTurn {
  id: string;
  speaker: TurnSpeaker;
  originalText: string;
  originalLanguage: string;
  translatedText: string;
  englishMeaning?: string;
  nativeScript: string;
  romanized: string;
  setuIntermediaryNote: string;
  politenessScore?: number;
  timestamp: string;
  latencyMs?: number;
  requestId?: string;
  feedback?: 'up' | 'down';
  feedbackReason?: string;
  capturedCount?: number;
  superseded?: boolean;
  codeMixDetected?: boolean;
  isCachedChip?: boolean;
}

export interface VocabItem {
  id: string;
  nativeScript: string;
  romanized: string;
  english: string;
  context: string;
  culturalNote?: string;
  masteryScore: number; // 0-100
  attempts: number;
  lastPracticedAt?: string;
  sourceEncounterId?: string;
  createdAt: string;
  isSimulated?: boolean;
  readySolo?: boolean;
}

export type CityNoteCategory = 'etiquette' | 'place' | 'food' | 'transit' | 'slang';

export interface CityNote {
  id: string;
  title: string;
  content: string;
  category: CityNoteCategory;
  sourceEncounterId?: string;
  createdAt: string;
  isSimulated?: boolean;
}

export interface Encounter {
  id: string;
  title: string;
  locationLabel: string;
  scenario: string;
  isSimulated: boolean;
  startedAt: string;
  endedAt?: string;
  summary?: string;
  turns: BridgeTurn[];
  capturedVocabIds: string[];
  capturedNoteIds: string[];
}

export type PracticeVerdict = 'mastered' | 'close' | 'keep_practicing';

export interface PracticeAttempt {
  id: string;
  vocabId: string;
  targetNative: string;
  targetRomanized: string;
  spokenTranscript: string;
  masteryProbability: number; // 0..1 calibrated Sarvam Prism probability
  politenessProbability: number; // 0..1 calibrated politeness probability
  verdict: PracticeVerdict;
  feedbackTip: string;
  timestamp: string;
  requestId?: string;
}

export interface Diary {
  id: string;
  city: string;
  stateRegion: string;
  languageName: string;
  languageCode: LanguageCode;
  scriptName: string;
  speakerVoice: string;
  tagline: string;
  createdAt: string;
  updatedAt: string;
  lastVisitedAt?: string;
  nativeScriptBadge?: string;
  pinnedPhraseIds?: string[];
  prepPhrases: PrepPhrase[];
  encounters: Encounter[];
  vocab: VocabItem[];
  cityNotes: CityNote[];
  practiceAttempts: PracticeAttempt[];
}

export interface CityPreset {
  id: string;
  city: string;
  stateRegion: string;
  languageName: string;
  languageCode: LanguageCode;
  scriptName: string;
  speakerVoice: string;
  tagline: string;
  starterPhrases: Omit<PrepPhrase, 'id' | 'practicedCount'>[];
  starterCityNotes: Omit<CityNote, 'id' | 'createdAt'>[];
  simulatedScenarios: SimulatedScenario[];
}

export interface SimulatedScenario {
  id: string;
  title: string;
  locationLabel: string;
  localRole: string;
  openingLocalNative: string;
  openingLocalRomanized: string;
  openingEnglish: string;
  suggestedUserReplies: string[];
}
