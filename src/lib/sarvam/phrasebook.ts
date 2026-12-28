import type { LanguageCode, SpokenLine, UserLanguage } from '@/types';
import { soundFor } from '@/lib/script';
import { biKey } from '@/lib/i18n/languages';
import { PACKS } from '@/lib/i18n/packs';

/* A small stock of street lines, the same ones in all ten languages. Sample mode is built on it, and
   a pretend chat falls back to it when the model's answer cannot be used.
   No native reader has checked these lines yet. */

export const STOCK_MEANINGS = {
  // The user says
  hello: ['Hello', 'नमस्ते'],
  howMuch: ['How much?', 'कितना हुआ?'],
  tea: ['One tea, please', 'एक चाय दीजिए'],
  stop: ['Stop here, please', 'यहाँ रोकिए'],
  slowly: ['A little slowly, please', 'थोड़ा धीरे'],
  thanks: ['Thank you', 'धन्यवाद'],
  noChange: ['I don’t have change', 'छुट्टे नहीं हैं'],
  little: ['Add a little', 'थोड़ी डालिए'],
  meter: ['Put the meter on, please', 'मीटर चला दीजिए'],
  again: ['Please say that again', 'फिर से बोलिए'],
  yes: ['Okay', 'ठीक है'],
  willGo: ['Will you go?', 'चलेंगे?'],
  station: ['I need to go to the station', 'स्टेशन जाना है'],
  lower: ['Please reduce it a little', 'थोड़ा कम कीजिए'],
  enough: ['That’s enough', 'बस, काफ़ी है'],
  // The local says
  whereTo: ['Where do you need to go?', 'कहाँ जाना है?'],
  fare: ['It’ll be ₹120', '₹120 होंगे'],
  sugar: ['Shall I add sugar?', 'चीनी डालूँ?'],
  price: ['₹15', '₹15'],
  change: ['Do you have change?', 'छुट्टे हैं?'],
  okay: ['Okay, that’s fine', 'ठीक है, चलेगा'],
  closes: ['We close at 8 at night', 'हम रात 8 बजे बंद करते हैं'],
  comeIn: ['Come in, tell me', 'आइए, बताइए'],
  bye: ['Thank you, come again', 'धन्यवाद, फिर आइएगा'],
} as const;

const MEANINGS = STOCK_MEANINGS;
export type StockLine = keyof typeof MEANINGS;

const NATIVE: Record<LanguageCode, Record<StockLine, string>> = {
  'kn-IN': {
    hello: 'ನಮಸ್ಕಾರ', howMuch: 'ಎಷ್ಟು?', tea: 'ಒಂದು ಟೀ ಕೊಡಿ', stop: 'ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ', slowly: 'ಸ್ವಲ್ಪ ನಿಧಾನ',
    thanks: 'ಧನ್ಯವಾದ', noChange: 'ಚಿಲ್ಲರೆ ಇಲ್ಲ', little: 'ಸ್ವಲ್ಪ ಹಾಕಿ', meter: 'ಮೀಟರ್ ಹಾಕಿ', again: 'ಇನ್ನೊಮ್ಮೆ ಹೇಳಿ',
    yes: 'ಸರಿ', willGo: 'ಬರ್ತೀರಾ?', station: 'ಸ್ಟೇಷನ್‌ಗೆ ಹೋಗ್ಬೇಕು', lower: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ', enough: 'ಸಾಕು',
    whereTo: 'ಎಲ್ಲಿಗೆ ಹೋಗ್ಬೇಕು?', fare: '120 ರೂಪಾಯಿ ಆಗುತ್ತೆ', sugar: 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?', price: '15 ರೂಪಾಯಿ',
    change: 'ಚಿಲ್ಲರೆ ಇದೆಯಾ?', okay: 'ಸರಿ, ಆಯ್ತು', closes: 'ರಾತ್ರಿ 8 ಗಂಟೆಗೆ ಮುಚ್ತೀವಿ', comeIn: 'ಬನ್ನಿ, ಹೇಳಿ', bye: 'ಧನ್ಯವಾದ, ಮತ್ತೆ ಬನ್ನಿ',
  },
  'ta-IN': {
    hello: 'வணக்கம்', howMuch: 'எவ்ளோ?', tea: 'ஒரு டீ குடுங்க', stop: 'இங்க நிறுத்துங்க', slowly: 'கொஞ்சம் மெதுவா',
    thanks: 'நன்றி', noChange: 'சில்லறை இல்ல', little: 'கொஞ்சம் போடுங்க', meter: 'மீட்டர் போடுங்க', again: 'திரும்ப சொல்லுங்க',
    yes: 'சரி', willGo: 'வருவீங்களா?', station: 'ஸ்டேஷன் போகணும்', lower: 'கொஞ்சம் குறைங்க', enough: 'போதும்',
    whereTo: 'எங்க போகணும்?', fare: '120 ரூபாய் ஆகும்', sugar: 'சர்க்கரை போடவா?', price: '15 ரூபாய்',
    change: 'சில்லறை இருக்கா?', okay: 'சரி, பரவாயில்ல', closes: 'ராத்திரி 8 மணிக்கு மூடிடுவோம்', comeIn: 'வாங்க, சொல்லுங்க', bye: 'நன்றி, மறுபடியும் வாங்க',
  },
  'mr-IN': {
    hello: 'नमस्कार', howMuch: 'किती झाले?', tea: 'एक चहा द्या', stop: 'इथे थांबा', slowly: 'जरा हळू',
    thanks: 'आभारी आहे', noChange: 'सुट्टे नाहीत', little: 'थोडी घाला', meter: 'मीटर चालू करा', again: 'पुन्हा सांगा',
    yes: 'बरं', willGo: 'येणार का?', station: 'स्टेशनला जायचं आहे', lower: 'थोडं कमी करा', enough: 'बस, पुरे',
    whereTo: 'कुठे जायचं आहे?', fare: '120 रुपये होतील', sugar: 'साखर घालू का?', price: '15 रुपये',
    change: 'सुट्टे आहेत का?', okay: 'ठीक आहे, चालेल', closes: 'आम्ही रात्री 8 वाजता बंद करतो', comeIn: 'या, सांगा', bye: 'धन्यवाद, पुन्हा या',
  },
  'te-IN': {
    hello: 'నమస్కారం', howMuch: 'ఎంత?', tea: 'ఒక టీ ఇవ్వండి', stop: 'ఇక్కడ ఆపండి', slowly: 'కొంచెం నెమ్మదిగా',
    thanks: 'ధన్యవాదాలు', noChange: 'చిల్లర లేదు', little: 'కొంచెం వేయండి', meter: 'మీటర్ వేయండి', again: 'మళ్ళీ చెప్పండి',
    yes: 'సరే', willGo: 'వస్తారా?', station: 'స్టేషన్‌కి వెళ్ళాలి', lower: 'కొంచెం తగ్గించండి', enough: 'చాలు',
    whereTo: 'ఎక్కడికి వెళ్ళాలి?', fare: '120 రూపాయలు అవుతుంది', sugar: 'చక్కెర వేయమంటారా?', price: '15 రూపాయలు',
    change: 'చిల్లర ఉందా?', okay: 'సరే అండి', closes: 'రాత్రి 8 గంటలకు మూసేస్తాం', comeIn: 'రండి, చెప్పండి', bye: 'ధన్యవాదాలు, మళ్ళీ రండి',
  },
  'hi-IN': {
    hello: 'नमस्ते', howMuch: 'कितना हुआ?', tea: 'एक चाय दीजिए', stop: 'यहाँ रोकिए', slowly: 'थोड़ा धीरे',
    thanks: 'धन्यवाद', noChange: 'छुट्टे नहीं हैं', little: 'थोड़ी डालिए', meter: 'मीटर चला दीजिए', again: 'फिर से बोलिए',
    yes: 'ठीक है', willGo: 'चलेंगे?', station: 'स्टेशन जाना है', lower: 'थोड़ा कम कीजिए', enough: 'बस, काफ़ी है',
    whereTo: 'कहाँ जाना है?', fare: '120 रुपये होंगे', sugar: 'चीनी डालूँ?', price: '15 रुपये',
    change: 'छुट्टे हैं?', okay: 'ठीक है, चलेगा', closes: 'हम रात 8 बजे बंद करते हैं', comeIn: 'आइए, बताइए', bye: 'धन्यवाद, फिर आइएगा',
  },
  'bn-IN': {
    hello: 'নমস্কার', howMuch: 'কত হল?', tea: 'একটা চা দিন', stop: 'এখানে থামুন', slowly: 'একটু আস্তে',
    thanks: 'ধন্যবাদ', noChange: 'খুচরো নেই', little: 'একটু দিন', meter: 'মিটারে চলুন', again: 'আবার বলুন',
    yes: 'ঠিক আছে', willGo: 'যাবেন?', station: 'স্টেশন যাব', lower: 'একটু কম করুন', enough: 'আর লাগবে না',
    whereTo: 'কোথায় যাবেন?', fare: '120 টাকা লাগবে', sugar: 'চিনি দেব?', price: '15 টাকা',
    change: 'খুচরো আছে?', okay: 'আচ্ছা, ঠিক আছে', closes: 'আমরা রাত 8 টায় বন্ধ করি', comeIn: 'আসুন, বলুন', bye: 'ধন্যবাদ, আবার আসবেন',
  },
  'ml-IN': {
    hello: 'നമസ്കാരം', howMuch: 'എത്രയായി?', tea: 'ഒരു ചായ തരൂ', stop: 'ഇവിടെ നിർത്തൂ', slowly: 'കുറച്ച് പതുക്കെ',
    thanks: 'നന്ദി', noChange: 'ചില്ലറയില്ല', little: 'കുറച്ച് ഇട്ടോളൂ', meter: 'മീറ്റർ ഇടൂ', again: 'ഒന്നുകൂടി പറയൂ',
    yes: 'ശരി', willGo: 'വരുമോ?', station: 'സ്റ്റേഷനിൽ പോകണം', lower: 'കുറച്ച് കുറയ്ക്കൂ', enough: 'മതി',
    whereTo: 'എവിടെ പോകണം?', fare: '120 രൂപയാകും', sugar: 'പഞ്ചസാര ഇടട്ടെ?', price: '15 രൂപ',
    change: 'ചില്ലറയുണ്ടോ?', okay: 'ശരി, ആയിക്കോട്ടെ', closes: 'ഞങ്ങൾ രാത്രി 8 മണിക്ക് അടയ്ക്കും', comeIn: 'വരൂ, പറയൂ', bye: 'നന്ദി, വീണ്ടും വരൂ',
  },
  'gu-IN': {
    hello: 'નમસ્તે', howMuch: 'કેટલા થયા?', tea: 'એક ચા આપો', stop: 'અહીં ઊભી રાખો', slowly: 'થોડું ધીમે',
    thanks: 'આભાર', noChange: 'છુટ્ટા નથી', little: 'થોડી નાખો', meter: 'મીટર ચાલુ કરો', again: 'ફરીથી કહો',
    yes: 'સારું', willGo: 'આવશો?', station: 'સ્ટેશન જવું છે', lower: 'થોડું ઓછું કરો', enough: 'બસ, પૂરતું છે',
    whereTo: 'ક્યાં જવું છે?', fare: '120 રૂપિયા થશે', sugar: 'ખાંડ નાખું?', price: '15 રૂપિયા',
    change: 'છુટ્ટા છે?', okay: 'સારું, ચાલશે', closes: 'અમે રાત્રે 8 વાગ્યે બંધ કરીએ છીએ', comeIn: 'આવો, બોલો', bye: 'આભાર, ફરી આવજો',
  },
  'pa-IN': {
    hello: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ', howMuch: 'ਕਿੰਨੇ ਹੋਏ?', tea: 'ਇੱਕ ਚਾਹ ਦਿਓ ਜੀ', stop: 'ਇੱਥੇ ਰੋਕੋ ਜੀ', slowly: 'ਥੋੜ੍ਹਾ ਹੌਲੀ',
    thanks: 'ਧੰਨਵਾਦ', noChange: 'ਖੁੱਲ੍ਹੇ ਨਹੀਂ ਹਨ', little: 'ਥੋੜ੍ਹੀ ਪਾਓ', meter: 'ਮੀਟਰ ਚਲਾਓ ਜੀ', again: 'ਫਿਰ ਦੱਸੋ ਜੀ',
    yes: 'ਠੀਕ ਹੈ', willGo: 'ਚੱਲੋਗੇ?', station: 'ਸਟੇਸ਼ਨ ਜਾਣਾ ਹੈ', lower: 'ਥੋੜ੍ਹਾ ਘੱਟ ਕਰੋ ਜੀ', enough: 'ਬੱਸ, ਕਾਫ਼ੀ ਹੈ',
    whereTo: 'ਕਿੱਥੇ ਜਾਣਾ ਹੈ?', fare: '120 ਰੁਪਏ ਲੱਗਣਗੇ', sugar: 'ਖੰਡ ਪਾਵਾਂ?', price: '15 ਰੁਪਏ',
    change: 'ਖੁੱਲ੍ਹੇ ਹਨ?', okay: 'ਠੀਕ ਹੈ ਜੀ', closes: 'ਅਸੀਂ ਰਾਤ 8 ਵਜੇ ਬੰਦ ਕਰਦੇ ਹਾਂ', comeIn: 'ਆਓ ਜੀ, ਦੱਸੋ', bye: 'ਧੰਨਵਾਦ ਜੀ, ਫਿਰ ਆਇਓ',
  },
  'od-IN': {
    hello: 'ନମସ୍କାର', howMuch: 'କେତେ ହେଲା?', tea: 'ଗୋଟେ ଚା ଦିଅନ୍ତୁ', stop: 'ଏଠି ରଖନ୍ତୁ', slowly: 'ଟିକେ ଧୀରେ',
    thanks: 'ଧନ୍ୟବାଦ', noChange: 'ଖୁଚୁରା ନାହିଁ', little: 'ଟିକେ ପକାନ୍ତୁ', meter: 'ମିଟର ଚଲାନ୍ତୁ', again: 'ଆଉ ଥରେ କୁହନ୍ତୁ',
    yes: 'ଠିକ୍ ଅଛି', willGo: 'ଯିବେ କି?', station: 'ଷ୍ଟେସନ ଯିବାର ଅଛି', lower: 'ଟିକେ କମ୍ କରନ୍ତୁ', enough: 'ବାସ୍, ହେଲା',
    whereTo: 'କେଉଁଠିକୁ ଯିବେ?', fare: '120 ଟଙ୍କା ହେବ', sugar: 'ଚିନି ପକାଇବି?', price: '15 ଟଙ୍କା',
    change: 'ଖୁଚୁରା ଅଛି କି?', okay: 'ହଁ, ଠିକ୍ ଅଛି', closes: 'ଆମେ ରାତି 8 ଟାରେ ବନ୍ଦ କରୁ', comeIn: 'ଆସନ୍ତୁ, କୁହନ୍ତୁ', bye: 'ଧନ୍ୟବାଦ, ପୁଣି ଆସିବେ',
  },
};

const LOCAL_LINES: StockLine[] = ['whereTo', 'fare', 'sugar', 'price', 'change', 'okay', 'closes', 'comeIn', 'bye'];
const USER_LINES = (Object.keys(MEANINGS) as StockLine[]).filter((id) => !LOCAL_LINES.includes(id));

/** What the user might say next. */
const ANSWERS: Partial<Record<StockLine, StockLine[]>> = {
  whereTo: ['station'],
  fare: ['meter', 'lower'],
  sugar: ['little', 'enough'],
  price: ['noChange', 'thanks'],
  change: ['noChange', 'yes'],
  okay: ['thanks'],
  closes: ['yes', 'thanks'],
  comeIn: ['howMuch', 'slowly'],
  bye: ['thanks'],
};

/** English, Hindi, and Hindi in Latin letters. The first match wins. */
const HEARD_AS: Array<[StockLine, RegExp]> = [
  ['thanks', /thank|धन्यवाद|शुक्रिया|dhanyav|shukriya/i],
  ['noChange', /(no|don.?t|not).*change|छुट्ट|खुल्ले|chh?utt[ae]/i],
  ['slowly', /slow|धीरे|dh(ee|i)re/i],
  ['little', /sugar|चीनी|cheeni/i],
  ['lower', /reduce|cheaper|lower|discount|\bless\b|कम |kam k/i],
  ['howMuch', /how much|price|cost|fare|कितन|kitn/i],
  ['meter', /\bmeter\b|मीटर/i],
  ['stop', /\bstop\b|\bdrop\b|रोक|रुक|\brok/i],
  ['willGo', /will you (go|come)|can you (go|come)|चलेंगे|चलोगे|chalenge/i],
  ['station', /station|स्टेशन|\bgo to\b|जाना/i],
  ['tea', /\btea\b|chai|coffee|चाय|कॉफ़ी/i],
  ['little', /\blittle\b|थोड़|thod/i],
  ['enough', /enough|काफ़ी|^बस/i],
  ['again', /again|repeat|फिर से|दोबारा|phir se/i],
  ['hello', /\b(hello|hi|hey|namaste|namaskar\w*|vanakkam)\b|नमस्ते|नमस्कार/i],
  ['yes', /\b(yes|ok|okay|sure|alright)\b|हाँ|ठीक/i],
];

/** The stock line's meaning for this reader (English if a reader's translation is missing). */
export const meaningOf = (id: StockLine, user: UserLanguage): string => {
  const key = biKey(user);
  if (key === 'en') return MEANINGS[id][0];
  if (key === 'hi') return MEANINGS[id][1];
  return PACKS[key]?.stock[id] || MEANINGS[id][0];
};

/** Every reader's wording of a stock line's meaning. */
const allMeanings = (id: StockLine): string[] => [
  ...MEANINGS[id],
  ...Object.values(PACKS).map((pack) => pack?.stock[id] ?? '').filter(Boolean),
];
export const nativeOf = (id: StockLine, lang: LanguageCode): string => (NATIVE[lang] ?? NATIVE['kn-IN'])[id];

export function stockLine(id: StockLine, lang: LanguageCode, user: UserLanguage): SpokenLine {
  const nativeScript = nativeOf(id, lang);
  return { nativeScript, sound: soundFor(nativeScript, lang, user), meaning: meaningOf(id, user) };
}

const bare = (text: string) => text.normalize('NFC').replace(/[\s\u200c\u200d.,?!।]/g, '');

/** The stock line with this local-language text. */
export function findNative(text: string, lang: LanguageCode): StockLine | undefined {
  return (Object.keys(MEANINGS) as StockLine[]).find((id) => bare(nativeOf(id, lang)) === bare(text));
}

/** The stock line for something the user said in English, Hindi or (exactly) any reader language. */
export function findMeaning(text: string): StockLine | undefined {
  const exact = USER_LINES.find((id) => allMeanings(id).some((meaning) => bare(meaning) === bare(text)));
  return exact ?? HEARD_AS.find(([, pattern]) => pattern.test(text))?.[0];
}

export const isTipLine = (id: StockLine | undefined): boolean => id === 'closes';

type Place = 'ride' | 'counter' | 'other';

const SCRIPTS: Record<Place, StockLine[]> = {
  ride: ['whereTo', 'fare', 'okay', 'bye'],
  counter: ['sugar', 'price', 'change', 'okay', 'closes', 'bye'],
  other: ['comeIn', 'okay', 'closes', 'bye'],
};

/** The next thing a pretend local says: it answers the user, and never repeats itself. */
export function pretendReply(input: {
  about: string;
  userSaid: string;
  recentTexts: string[];
  languageCode: LanguageCode;
}): StockLine {
  const { about, userSaid, recentTexts, languageCode } = input;
  const place: Place = /auto|taxi|cab|driver|rickshaw|metro|bus|ऑटो|टैक्सी/i.test(about)
    ? 'ride'
    : /tea|coffee|caf|food|mess|hotel|stall|shop|vendor|seller|waiter|server|market|darshini|dhaba|चाय|दुकान/i.test(about)
      ? 'counter'
      : 'other';
  const script = SCRIPTS[place];
  const said = new Set(recentTexts.map((text) => findNative(text, languageCode)));
  for (const text of recentTexts) {
    script.filter((id) => allMeanings(id).some((meaning) => meaning === text)).forEach((id) => said.add(id));
  }

  const heard = findNative(userSaid, languageCode) ?? findMeaning(userSaid);
  const answer: Partial<Record<StockLine, StockLine>> = {
    howMuch: place === 'ride' ? 'fare' : 'price',
    station: 'fare',
    thanks: 'bye',
    meter: 'okay',
    lower: 'okay',
    stop: 'okay',
    noChange: 'okay',
    ...(place === 'counter' ? { tea: 'sugar' as const, little: 'price' as const } : {}),
  };
  const direct = heard && answer[heard];
  if (direct && !said.has(direct)) return direct;
  return script.find((id) => !said.has(id)) ?? script[recentTexts.length % script.length];
}

export function repliesTo(id: StockLine, lang: LanguageCode, user: UserLanguage): SpokenLine[] {
  return (ANSWERS[id] ?? ['thanks']).map((reply) => stockLine(reply, lang, user));
}
