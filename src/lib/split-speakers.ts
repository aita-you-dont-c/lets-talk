import type { LanguageCode, UserLanguage } from '@/types';
import { inLocalScript } from '@/lib/sarvam/direction';

export interface Part {
  who: 'you' | 'them';
  text: string;
}

/** The small words of a real English sentence. "Coffee ₹15, tea ₹10" has none: a Kannada speaker says that too. */
const SMALL_WORDS =
  /\b(a|an|the|is|are|am|was|do|does|did|can|could|will|would|i|i'm|i'll|you|your|my|me|we|it|its|this|that|these|what|what's|when|where|which|who|how|why|to|in|at|of|for|from|with|have|has|want|need|please)\b/i;
/** Everyone says these, whatever they speak. */
const ANYONES = /^(thank you|thanks|sorry|ok|okay|no problem|one minute|please wait|you'?re welcome)\b/i;

/** Hindi beside another language comes back in English letters, and its numbers can be wrong: "डेढ़ सौ" came back as "100 so". */
const HINDI_IN_LATIN =
  /\b(hai|hain|ho|hoon|mein|main|ka|ki|ke|ko|kya|kyun|kitna|kitne|kitni|kaise|kahan|nahi|nahin|bahut|chalo|chaliye|dijiye|dedo|lo|aap|mujhe|bhaiya|didi|accha|theek|zyada|kam)\b/gi;

function isMine(text: string, user: UserLanguage): boolean {
  if (user === 'hi-IN') return (text.match(/[\u0900-\u097F]{2,}/g)?.length ?? 0) >= 2;
  const plain = text.replace(/’/g, "'");
  const words = plain.match(/[A-Za-z']+/g)?.length ?? 0;
  return words >= 2 && SMALL_WORDS.test(plain) && !(words <= 4 && ANYONES.test(plain));
}

/**
 * A quick answer lands in the same recording as the question. Saaras writes each language in its own
 * script, so whole sentences show who said what. Null when it was one person, or it can't be told:
 * English words inside a Kannada sentence are still that Kannada speaker's.
 * 'muddled': two people, but what the user said can't be trusted.
 */
export function splitSpeakers(transcript: string, language: LanguageCode, user: UserLanguage): Part[] | 'muddled' | null {
  // A Hindi reader's words look the same as Marathi or Hindi ones.
  if (user === 'hi-IN' && (language === 'hi-IN' || language === 'mr-IN')) return null;

  // A full stop ends a sentence only before a space, so 9.30 and ₹1.50 stay whole.
  const sentences = transcript.match(/.+?(?:[.?!।॥]+(?=\s|$)|$)/gsu)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (
    user === 'hi-IN' &&
    sentences.some((s) => inLocalScript(s, language) && /\p{L}/u.test(s)) &&
    sentences.some((s) => !inLocalScript(s, language) && (s.match(HINDI_IN_LATIN)?.length ?? 0) >= 2)
  ) {
    return 'muddled';
  }
  const parts: Part[] = [];
  let mySentences = 0;
  for (const text of sentences) {
    const letters = /\p{L}/u.test(text);
    const local = letters && inLocalScript(text, language);
    const own = letters && !local && isMine(text, user);
    if (own) mySentences += 1;
    const last = parts.at(-1);
    // "Okay." or "₹50." alone could be anyone's: it stays with whoever was speaking.
    const who = own ? 'you' : local ? 'them' : (last?.who ?? 'them');
    if (last?.who === who) last.text += ` ${text}`;
    else parts.push({ who, text });
  }
  return mySentences > 0 && parts.length > 1 ? parts : null;
}
