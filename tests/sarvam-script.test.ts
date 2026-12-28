import { describe, expect, it } from 'vitest';
import { soundFor, toDevanagari, toLatin } from '@/lib/script';
import { soundsAlike } from '@/lib/sarvam/align';
import type { LanguageCode } from '@/types';

/** Local script, how an English reader sees it, how a Hindi reader sees it. */
const WORDS: Partial<Record<LanguageCode, Array<[string, string, string]>>> = {
  'kn-IN': [
    ['ಒಂದು', 'ondu', 'ओंदु'],
    ['ಟೀ', 'tea', 'टी'],
    ['ಕೊಡಿ', 'kodi', 'कोडि'],
    ['ಸಕ್ಕರೆ', 'sakkare', 'सक्करे'],
    ['ಹಾಕ್ಲಾ', 'haakla', 'हाक्ला'],
    ['ಸ್ವಲ್ಪ', 'swalpa', 'स्वल्पा'],
    ['ಹಾಕಿ', 'haaki', 'हाकि'],
    ['ಎಷ್ಟು', 'eshtu', 'एष्टु'],
    ['ಹದಿನೈದು', 'hadinaidu', 'हदिनैदु'],
    ['ರೂಪಾಯಿ', 'roopaayi', 'रूपायि'],
    ['ಚಿಲ್ಲರೆ', 'chillare', 'चिल्लरे'],
    ['ಇದೆಯಾ', 'ideya', 'इदेया'],
    ['ಇಲ್ಲ', 'illa', 'इल्ला'],
    ['ಹೌದು', 'haudu', 'हौदु'],
    ['ಮಾಡಿ', 'maadi', 'माडि'],
    ['HSRಗೆ', 'HSR-ge', 'HSR-गे'],
    ['ಮೆಜೆಸ್ಟಿಕ್‌ಗೆ', 'Majestic-ge', 'मेजेस्टिक-गे'],
    ['ಕೋರಮಂಗಲಕ್ಕೆ', 'Koramangalakke', 'कोरमंगलक्के'],
    ['ಬರ್ತೀರಾ', 'barteera', 'बर्तीरा'],
    ['ಎಲ್ಲಿಗೆ', 'ellige', 'एल्लिगे'],
    ['ಹೋಗ್ಬೇಕು', 'hogbeku', 'होग्बेकु'],
    ['ಮೀಟರ್', 'meter', 'मीटर'],
    ['ಇಪ್ಪತ್ತು', 'ippattu', 'इप्पत्तु'],
    ['ಎಕ್ಸ್‌ಟ್ರಾ', 'extra', 'एक्स्ट्रा'],
    ['ನೂರ', 'noora', 'नूरा'],
    ['ಆಗುತ್ತೆ', 'aagutte', 'आगुत्ते'],
    ['ಸರಿ', 'sari', 'सरि'],
    ['ಬನ್ನಿ', 'banni', 'बन्नि'],
    ['ಎಡಕ್ಕೆ', 'edakke', 'एडक्के'],
    ['ಬಲಕ್ಕೆ', 'balakke', 'बलक्के'],
    ['ಹೋಗಿ', 'hogi', 'होगि'],
    ['ಇಲ್ಲಿ', 'illi', 'इल्लि'],
    ['ನಿಲ್ಲಿಸಿ', 'nillisi', 'निल्लिसि'],
    ['ಊಟ', 'oota', 'ऊटा'],
    ['ಆಯ್ತಾ', 'aayta', 'आय्ता'],
    ['ಆಯ್ತು', 'aaytu', 'आय्तु'],
    ['ನಿಮ್ದು', 'nimdu', 'निम्दु'],
    ['ನಮಸ್ಕಾರ', 'namaskaara', 'नमस्कारा'],
    ['ಪಾರ್ಸೆಲ್', 'parcel', 'पार्सल'],
    ['ಬಂದಿದೆ', 'bandide', 'बंदिदे'],
    ['ಅರ್ಧ', 'ardha', 'अर्धा'],
    ['ಕಿಲೋ', 'kilo', 'किलो'],
    ['ಸಾಕು', 'saaku', 'साकु'],
    ['ಬಾಡಿಗೆ', 'baadige', 'बाडिगे'],
    ['ನೀರು', 'neeru', 'नीरु'],
    ['ಬರುತ್ತಾ', 'barutta', 'बरुत्ता'],
    ['ಗೊತ್ತಿಲ್ಲ', 'gottilla', 'गोत्तिल्ला'],
    ['ನಿಧಾನ', 'nidhaana', 'निधाना'],
    ['ನಾಳೆ', 'naale', 'नाळे'],
    ['ಬರ್ತೀನಿ', 'barteeni', 'बर्तीनि'],
  ],
  'ta-IN': [
    ['மயிலாப்பூர்', 'Mylapore', 'मयिलापूर'],
    ['போகணும்', 'poganum', 'पोगणुम'],
    ['எங்க', 'enga', 'एंगा'],
    ['எவ்ளோ', 'evlo', 'एव्ळो'],
    ['கொஞ்சம்', 'konjam', 'कोंजम'],
    ['குறைங்க', 'korainga', 'कोरैंगा'],
    ['இங்க', 'inga', 'इंगा'],
    ['நிறுத்துங்க', 'niruthunga', 'निरुत्तुंगा'],
    ['நூத்தி', 'noothi', 'नूत्ति'],
    ['அம்பது', 'ambadhu', 'अम्बदु'],
    ['சரி', 'seri', 'सेरि'],
    ['வாங்க', 'vaanga', 'वांगा'],
    ['சாப்பிடுறீங்களா', 'saappidureengala', 'साप्पिडुरींगळा'],
    ['ஒரு', 'oru', 'ओरु'],
    ['மீல்ஸ்', 'meals', 'मील्स'],
    ['குடுங்க', 'kudunga', 'कुडुंगा'],
    ['வணக்கம்', 'vanakkam', 'वणक्कम'],
    ['தெரியாது', 'theriyaadhu', 'तेरियादु'],
    ['மெதுவா', 'medhuva', 'मेदुवा'],
    ['போதும்', 'podhum', 'पोदुम'],
    ['ரொம்ப', 'romba', 'रोम्बा'],
    ['நன்றி', 'nandri', 'नन्द्रि'],
  ],
};

describe('Sounds in the reader\'s own script', () => {
  it.each(Object.entries(WORDS))('writes everyday %s words the way the app shows them', (lang, words) => {
    for (const [native, latin, devanagari] of words) {
      expect(soundFor(native, lang as LanguageCode, 'en-IN')).toBe(latin);
      expect(soundFor(native, lang as LanguageCode, 'hi-IN').normalize('NFC')).toBe(devanagari.normalize('NFC'));
    }
  });

  it.each([
    ['hi-IN', 'कृपया थोड़ा धीरे बोलिए।', 'kripya thoda dheere boliye.'],
    ['mr-IN', 'कुठे जायचं आहे?', 'kuthe jaaycha aahe?'],
    ['bn-IN', 'ধন্যবাদ, যাওয়া', 'dhonnobaad, jaaowa'],
    ['te-IN', 'కొంచెం నెమ్మదిగా', 'konchem nemmadiga'],
    ['ml-IN', 'ഇവിടെ നിർത്തൂ', 'ivide nirthu'],
    ['gu-IN', 'થોડું ધીમે', 'thodu dheeme'],
    ['pa-IN', 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'sat sri akaal'],
    ['od-IN', 'ଟିକେ ଧୀରେ', 'tike dheere'],
  ] as Array<[LanguageCode, string, string]>)('reads %s aloud in Latin letters', (lang, native, latin) => {
    expect(soundFor(native, lang, 'en-IN')).toBe(latin);
  });

  it('says a pronounced final a for Hindi readers, and leaves Marathi and Hindi as they are written', () => {
    expect(soundFor('ಸ್ವಲ್ಪ', 'kn-IN', 'hi-IN')).toBe('स्वल्पा');
    expect(soundFor('थोडं कमी करा', 'mr-IN', 'hi-IN')).toBe('थोडं कमी करा');
    expect(soundFor('यहाँ रोकिए', 'hi-IN', 'hi-IN')).toBe('यहाँ रोकिए');
  });

  it('knows English words in any script, and does not mistake local ones for them', () => {
    for (const word of ['स्टेशन', 'స్టేషన్', 'ஸ்டேஷன்', 'স্টেশন', 'ਸਟੇਸ਼ਨ', 'ଷ୍ଟେସନ']) expect(toLatin(word)).toBe('station');
    expect(toLatin('സ്റ്റേഷനിൽ')).toBe('steshanil');
    expect(toLatin('कॉफ़ी')).toBe('coffee');
    expect(toLatin('काफ़ी')).toBe('kaafi');
    expect(toLatin('ती')).not.toBe('tea');
  });

  it('keeps numbers, punctuation and Latin words', () => {
    expect(toLatin('ಟೀ ೧೫')).toBe('tea 15');
    expect(toLatin('₹120 ಆಗುತ್ತೆ!')).toBe('₹120 aagutte!');
    expect(toDevanagari('Indiranagar-ಗೆ 150')).toBe('Indiranagar-गे 150');
    expect(toLatin('')).toBe('');
    expect(toLatin('Hello there')).toBe('Hello there');
  });

  it('never leaves a local letter behind', () => {
    for (const [lang, words] of Object.entries(WORDS)) {
      for (const [native] of words) {
        expect(soundFor(native, lang as LanguageCode, 'en-IN')).not.toMatch(/[\u0900-\u0D7F]/);
        expect(soundFor(native, lang as LanguageCode, 'hi-IN')).not.toMatch(/[\u0980-\u0D7F]/);
      }
    }
  });

  it('hears the same word across scripts and spellings', () => {
    expect(soundsAlike('ಹಾಕಿ', 'haki', 'kn-IN')).toBe(1);
    expect(soundsAlike('தும்ப', 'thumba', 'ta-IN')).toBeGreaterThan(0.7);
    expect(soundsAlike('ಹಾಕಿ', 'ನಿಲ್ಲಿಸಿ', 'kn-IN')).toBeLessThan(0.5);
  });
});
