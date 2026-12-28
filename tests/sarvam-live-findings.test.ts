import { describe, expect, it } from 'vitest';
import { alignParts, soundLinesAgree } from '@/lib/sarvam/align';
import { isMeaningFor, mendMeaning } from '@/lib/sarvam/direction';
import { wordForOne } from '@/lib/sarvam/numbers';
import { soundFor } from '@/lib/script';
import { splitSpeakers } from '@/lib/split-speakers';

/* Each of these is something the real models sent back, word for word. */
describe('what live answers taught us', () => {
  it.each([
    ['kn-IN', '1 tea ಕೊಡಿ.', 'ಒಂದು tea ಕೊಡಿ.'],
    ['mr-IN', '1 चहा द्या.', 'एक चहा द्या.'],
    ['gu-IN', '1 ચા આપો.', 'એક ચા આપો.'],
    ['pa-IN', '1 ਚਾਹ ਦਿਓ।', 'ਇੱਕ ਚਾਹ ਦਿਓ।'],
  ] as const)('puts the word for one back (%s)', (language, heard, line) => {
    expect(wordForOne(heard, language)).toBe(line);
  });

  it.each(['₹1 ಕೊಡಿ', '₹ 1 ಕೊಡಿ', '1.5 ಕಿಲೋ', '10 ರೂಪಾಯಿ', '98 1 ಫೋನ್', '1', '1:30 ಗಂಟೆ'])('leaves other numbers alone: %s', (line) => {
    expect(wordForOne(line, 'kn-IN')).toBe(line);
  });

  it('never blames a number that was said right', () => {
    const missed = (target: string, heard: string) =>
      alignParts(target, heard, 'kn-IN', false).filter((part) => !part.hit).map((part) => part.target);
    expect(missed('ಒಂದು ಟೀ ಕೊಡಿ', '1 tea')).toEqual(['ಕೊಡಿ']);
    expect(missed('ಎರಡು ಟೀ ಕೊಡಿ', '2 tea')).toEqual(['ಕೊಡಿ']);
    expect(missed('ಎರಡು ಟೀ ಕೊಡಿ', '1 tea ಕೊಡಿ')).toEqual(['ಎರಡು']);
  });

  it('turns down a spelling that changes a word', () => {
    expect(soundLinesAgree('matte bere enaadru beka?', '"Mattare bere enaadru beka?"')).toBe(false);
    expect(soundLinesAgree('ondu kaaphi kodi', 'Okku coffee thoda')).toBe(false);
    expect(soundLinesAgree('swalpa haaki', 'Swalp haki')).toBe(false);
    expect(soundLinesAgree('swalpa haaki', 'svalpa haki')).toBe(true);
  });

  it('keeps English words hard in Tamil', () => {
    expect(soundFor('ஸ்டேஷனுக்கு', 'ta-IN', 'en-IN')).toMatch(/^st/);
  });

  it('mends one stray letter in a Hindi word, so a dish is not lost from a menu', () => {
    const sent = 'इഡ്ली वड़े, ₹45';
    expect(isMeaningFor(sent, 'hi-IN')).toBe(false);
    expect(mendMeaning(sent, 'hi-IN')).toBe('इड्ली वड़े, ₹45');
    expect(mendMeaning('ಇಡ್ಲಿ ವಡೆ', 'hi-IN')).toBe('ಇಡ್ಲಿ ವಡೆ');
    expect(mendMeaning('Idli', 'en-IN')).toBe('Idli');
  });
});

describe('two people in one recording', () => {
  it.each([
    ['What time do you close today? ರಾತ್ರಿ 9:30-ವರೆಗೆ ಅಂಗಡಿ ಮುಚ್ತೀವಿ ಅಮ್ಮ.', 'What time do you close today?', 'ರಾತ್ರಿ 9:30-ವರೆಗೆ ಅಂಗಡಿ ಮುಚ್ತೀವಿ ಅಮ್ಮ.'],
    ['Where can I buy milk? ಪಕ್ಕದ ಅಂಗಡಿಯಲ್ಲಿ ಸಿಗುತ್ತೆ, liter-ಗೆ ₹52.', 'Where can I buy milk?', 'ಪಕ್ಕದ ಅಂಗಡಿಯಲ್ಲಿ ಸಿಗುತ್ತೆ, liter-ಗೆ ₹52.'],
  ])('gives each their own words: %s', (heard, you, them) => {
    expect(splitSpeakers(heard, 'kn-IN', 'en-IN')).toEqual([{ who: 'you', text: you }, { who: 'them', text: them }]);
  });

  it.each([
    'ಆಯಿತು, 5 ನಿಮಿಷ ಕಾಯಿರಿ. Coffee ₹15, Tea ₹10.',
    'ಸರಿ ಅಮ್ಮ, 2 tea, 1 coffee ಎಲ್ಲ ಸೇರಿ ₹25.',
    'ಆಯ್ತು. Thank you.',
    'One coffee please, with less sugar.',
    'I live near Indiranagar. Is it far?',
  ])('leaves one person alone: %s', (heard) => {
    expect(splitSpeakers(heard, 'kn-IN', 'en-IN')).toBeNull();
  });

  it('does not trust Hindi that came back in English letters', () => {
    const heard = '100 so bahut zyada hai. ₹100 mein chalo. ₹100 ரொம்ப கம்மிங்க. 120 கொடுங்க, போலாம்.';
    expect(splitSpeakers(heard, 'ta-IN', 'hi-IN')).toBe('muddled');
    expect(splitSpeakers('meter எல்லாம் ஓடாதும்மா 130 கொடுங்க.', 'ta-IN', 'hi-IN')).toBeNull();
    expect(splitSpeakers('भैया, T Nagar bus stand चलोगे? कितना लोगे?', 'ta-IN', 'hi-IN')).toBeNull();
  });

  it('works for a Hindi reader, except where the scripts are the same', () => {
    expect(splitSpeakers('दूध कहाँ मिलेगा? ಪಕ್ಕದ ಅಂಗಡಿಯಲ್ಲಿ. ₹52.', 'kn-IN', 'hi-IN')).toEqual([
      { who: 'you', text: 'दूध कहाँ मिलेगा?' },
      { who: 'them', text: 'ಪಕ್ಕದ ಅಂಗಡಿಯಲ್ಲಿ. ₹52.' },
    ]);
    expect(splitSpeakers('दूध कहाँ मिलेगा? बाजूला मिळेल.', 'mr-IN', 'hi-IN')).toBeNull();
  });
});
