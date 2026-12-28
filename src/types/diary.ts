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

/** Languages the interface, meanings and sound lines can be written in: English or any Indian language the app teaches. */
export type UserLanguage = 'en-IN' | LanguageCode;

/** The short key a reader language is stored under in a `Bi`: 'en-IN' -> 'en', 'ta-IN' -> 'ta'. */
export type BiKey = 'en' | 'hi' | 'kn' | 'ta' | 'te' | 'mr' | 'bn' | 'ml' | 'gu' | 'pa' | 'od';

/**
 * The same words in each reader language. Older saved data has only `en` and `hi`; every other key is
 * optional, and a missing one falls back (reader -> English -> Hindi), never to blank.
 * Use `pickBi` / `pickMeaning` from `@/lib/i18n/languages` to read it.
 */
export interface Bi {
  en?: string;
  hi?: string;
  kn?: string;
  ta?: string;
  te?: string;
  mr?: string;
  bn?: string;
  ml?: string;
  gu?: string;
  pa?: string;
  od?: string;
}

/** A job, never a name. `other` is one the user typed, such as "Barber". */
export type PersonKind =
  | 'tea'
  | 'auto'
  | 'guard'
  | 'veg'
  | 'landlord'
  | 'food'
  | 'chemist'
  | 'metro'
  | 'neighbour'
  | 'hotel'
  | 'shop'
  | 'anyone'
  | 'other';

export interface Person {
  id: string;
  kind: PersonKind;
  /** The job in the user's words, only when kind is `other`. */
  label?: string;
  /** Where, in the user's words. Optional. */
  place?: string;
  createdAt: string;
  lastTalkedAt?: string;
  /** Forgotten people leave home, but their lines stay in "Your lines". */
  forgottenAt?: string;
}

/** Replaces scores. */
export type LineState = 'came_through' | 'keep_trying' | 'not_tried';

/** How a line got here: you said it, the phone said it for you, they said it, or it was suggested. */
export type LineSource = 'self' | 'phone' | 'them' | 'starter';

export type SkillKind = 'say' | 'catch';
export type TryHow = 'alone' | 'peeked' | 'missed';
export type TryWhere = 'practice' | 'real';

/** Append-only learning event. Never mutated; mastery & scheduling are derived purely from tries. */
export interface TryRecord {
  id: string;
  /** Canonical lineKey(nativeScript) within this diary's languageCode, so shared lines ("eshtu?") unify across people. */
  lineKey: string;
  lineId: string;
  skill: SkillKind;
  how: TryHow;
  where: TryWhere;
  at: string; // ISO timestamp
  /** Optional encounter turn ID when recorded in live Talk, allowing clean retraction on speaker swap. */
  turnId?: string;
  /** True when spoken aloud and understood (`#0A2BD6` blue); false for silent mental self-check. */
  earnedBlue?: boolean;
}

/** Derived (never authoritative in storage; `Line.state` kept updated as a legacy mirror for old readers). */
export type MasteryStage = 'new' | 'getting_there' | 'known' | 'rusty';

export interface Line {
  id: string;
  personId: string;
  /** All people in this city linked to this line. Defaults to `[personId]` when omitted. */
  personIds?: string[];
  /** People with whom this line has actually been said or heard in a real chat. */
  heardPersonIds?: string[];
  /** Whose line it is. `you` lines use recall-first spoken practice; `them` lines use Catch-it listening practice. */
  who: 'you' | 'them';
  nativeScript: string;
  /** en = Latin letters, hi = Devanagari. */
  sound: Bi;
  meaning: Bi;
  state: LineState;
  source: LineSource;
  /** Set once the line was really said or heard. Starter lines have none. */
  heardAt?: string;
  /** When it was last practised. */
  triedAt?: string;
  /** When the learner kept it (e.g. in a practice chat). Not real talk. */
  keptAt?: string;
  encounterId?: string;
  createdAt: string;
  /** The saved item this line was moved from, so a second migration adds nothing. */
  fromId?: string;
  isSimulated?: boolean;
  /** Soft-delete timestamp supporting 1-tap Undo and preventing auto-re-seeding. */
  deletedAt?: string;
  /** Optional short topic tag when created via custom situation prep. */
  situation?: string;
  /** Previous lineKey(nativeScript) keys preserved when fixing wording/meaning so TryRecord history stays linked. */
  aliases?: string[];
}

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
  /** Two readings of a number that was never settled. */
  unsure?: string[];
  codeMixDetected?: boolean;
  isCachedChip?: boolean;
  /** Whether speaker attribution was automatic or explicitly corrected by the user. */
  whoSetBy?: 'app' | 'user';
  /** True when the learner spoke the local language themselves during Talk. */
  selfSpokenLocal?: boolean;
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
  /** Who told you, or the sign you read it on. */
  personId?: string;
  from?: 'person' | 'sign';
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
  personId?: string;
}

export type PracticeVerdict = 'mastered' | 'uncertain' | 'close' | 'keep_practicing';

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
  /** Added by Sartha. Absent on diaries saved by the earlier app until they are moved across. */
  people?: Person[];
  lines?: Line[];
  /** Words, in the local script, that have come through at least once. */
  knownWords?: string[];
  /** Append-only learning event log for spaced progression in v3. */
  tries?: TryRecord[];
  /** Schema version marker (3 = deduplicated personIds + append-only tries). */
  schemaVersion?: number;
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
