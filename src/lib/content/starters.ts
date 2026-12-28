import type { Bi, LanguageCode, PersonKind } from '@/types/diary';
import { PACKS } from '@/lib/i18n/packs';

export interface StarterLine {
  who: 'you' | 'them';
  native: string;
  /** en = Latin letters, hi = Devanagari. A final short a that is spoken is written ा. Other readers' scripts are derived. */
  sound: { en: string; hi: string };
  /** In all 11 reader languages (the nine beyond en/hi come from `src/lib/i18n/lang/*`). */
  meaning: Bi & { en: string; hi: string };
}

export interface StarterPerson {
  kind: PersonKind;
  lines: StarterLine[];
}

type Meaning = readonly [en: string, hi: string];

export const STARTER_MEANINGS = {
  tea: ['One tea, please', 'एक चाय दीजिए'],
  sugar: ['Shall I add sugar?', 'चीनी डालूँ?'],
  aLittle: ['Add a little', 'थोड़ी डालिए'],
  justALittle: ['Just a little', 'बस थोड़ी'],
  total: ['How much?', 'कितना हुआ?'],
  price: ['How much?', 'कितना?'],
  fifteen: ['Fifteen rupees', 'पंद्रह रुपये'],
  change: ['Do you have change?', 'छुट्टे हैं?'],
  noChange: ['I don’t have change', 'छुट्टे नहीं हैं'],
  station: ['Will you go to the station?', 'स्टेशन चलेंगे?'],
  where: ['Where do you need to go?', 'कहाँ जाना है?'],
  toStation: ['I need to go to the station', 'स्टेशन जाना है'],
  lower: ['Please reduce it a little', 'थोड़ा कम कीजिए'],
  meter: ['Put the meter on, please', 'मीटर चला दीजिए'],
  left: ['Go left', 'बाएँ चलिए'],
  right: ['Go right', 'दाएँ चलिए'],
  stop: ['Stop here', 'यहाँ रोकिए'],
  halfKilo: ['Half a kilo, please', 'आधा किलो दीजिए'],
  enough: ['That’s enough', 'बस, काफ़ी है'],
  willYouEat: ['Will you eat?', 'खाना खाएँगे?'],
  meal: ['One meal, please', 'एक थाली दीजिए'],
  thanksALot: ['Thank you very much', 'बहुत धन्यवाद'],
  hello: ['Hello', 'नमस्ते'],
  rent: ['How much is the rent?', 'किराया कितना है?'],
  water: ['Does the water come?', 'पानी आता है?'],
  tomorrow: ['I’ll come tomorrow', 'कल मिलते हैं'],
  seeYou: ['See you tomorrow', 'कल मिलते हैं'],
  slowly: ['A little slowly, please', 'थोड़ा धीरे'],
  dontKnow: ['I don’t know', 'मुझे नहीं पता'],
  thanks: ['Thank you', 'धन्यवाद'],
} satisfies Record<string, Meaning>;

const MEANINGS = STARTER_MEANINGS;
type MeaningKey = keyof typeof MEANINGS;

/** One starter meaning in every reader language. Not yet checked by native readers. */
function meaningIn(key: MeaningKey): Bi & { en: string; hi: string } {
  const out: Bi & { en: string; hi: string } = { en: MEANINGS[key][0], hi: MEANINGS[key][1] };
  for (const [lang, pack] of Object.entries(PACKS)) {
    const text = pack?.meanings[key];
    if (text) out[lang as keyof Bi] = text;
  }
  return out;
}

const line =
  (who: StarterLine['who']) =>
  (key: MeaningKey, native: string, en: string, hi: string = native): StarterLine => ({
    who,
    native,
    sound: { en, hi },
    meaning: meaningIn(key),
  });

const you = line('you');
const them = line('them');

/**
 * First lines for the people met most often. Not yet checked by native readers.
 * Forms that would give away the speaker's gender are avoided.
 */
export const STARTERS: Record<LanguageCode, StarterPerson[]> = {
  'kn-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'ಒಂದು ಟೀ ಕೊಡಿ', 'ondu tea kodi', 'ओंदु टी कोडि'),
        them('sugar', 'ಸಕ್ಕರೆ ಹಾಕ್ಲಾ?', 'sakkare haakla?', 'सक्करे हाक्ला?'),
        you('aLittle', 'ಸ್ವಲ್ಪ ಹಾಕಿ', 'swalpa haaki', 'स्वल्पा हाकि'),
        you('total', 'ಎಷ್ಟು?', 'eshtu?', 'एष्टु?'),
        them('fifteen', 'ಹದಿನೈದು ರೂಪಾಯಿ', 'hadinaidu roopaayi', 'हदिनैदु रूपायि'),
        them('change', 'ಚಿಲ್ಲರೆ ಇದೆಯಾ?', 'chillare ideya?', 'चिल्लरे इदेया?'),
        you('noChange', 'ಚಿಲ್ಲರೆ ಇಲ್ಲ', 'chillare illa', 'चिल्लरे इल्ला'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'ಸ್ಟೇಷನ್‌ಗೆ ಬರ್ತೀರಾ?', 'station-ge barteera?', 'स्टेशन-गे बर्तीरा?'),
        them('where', 'ಎಲ್ಲಿಗೆ ಹೋಗ್ಬೇಕು?', 'ellige hogbeku?', 'एल्लिगे होग्बेकु?'),
        you('toStation', 'ಸ್ಟೇಷನ್‌ಗೆ ಹೋಗ್ಬೇಕು', 'station-ge hogbeku', 'स्टेशन-गे होग्बेकु'),
        you('price', 'ಎಷ್ಟು?', 'eshtu?', 'एष्टु?'),
        you('lower', 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ', 'swalpa kadime maadi', 'स्वल्पा कडिमे माडि'),
        you('meter', 'ಮೀಟರ್ ಹಾಕಿ', 'meter haaki', 'मीटर हाकि'),
        you('left', 'ಎಡಕ್ಕೆ ಹೋಗಿ', 'edakke hogi', 'एडक्के होगि'),
        you('right', 'ಬಲಕ್ಕೆ ಹೋಗಿ', 'balakke hogi', 'बलक्के होगि'),
        you('stop', 'ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ', 'illi nillisi', 'इल्लि निल्लिसि'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'ಎಷ್ಟು?', 'eshtu?', 'एष्टु?'),
        you('halfKilo', 'ಅರ್ಧ ಕಿಲೋ ಕೊಡಿ', 'ardha kilo kodi', 'अर्धा किलो कोडि'),
        you('enough', 'ಸಾಕು', 'saaku', 'साकु'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'ನಮಸ್ಕಾರ', 'namaskaara', 'नमस्कारा'),
        you('rent', 'ಬಾಡಿಗೆ ಎಷ್ಟು?', 'baadige eshtu?', 'बाडिगे एष्टु?'),
        you('water', 'ನೀರು ಬರುತ್ತಾ?', 'neeru barutta?', 'नीरु बरुत्ता?'),
        you('tomorrow', 'ನಾಳೆ ಬರ್ತೀನಿ', 'naale barteeni', 'नाळे बर्तीनि'),
      ],
    },
  ],
  'ta-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'ஒரு டீ குடுங்க', 'oru tea kudunga', 'ओरु टी कुडुंगा'),
        them('sugar', 'சக்கரை போடவா?', 'sakkarai podava?', 'सक्करै पोडवा?'),
        you('aLittle', 'கொஞ்சம் போடுங்க', 'konjam podunga', 'कोंजम पोडुंगा'),
        you('total', 'எவ்ளோ?', 'evlo?', 'एव्ळो?'),
        them('fifteen', 'பதினஞ்சு ரூபா', 'padhinanju rooba', 'पदिनंजु रूबा'),
        them('change', 'சில்லறை இருக்கா?', 'sillarai irukka?', 'सिल्लरै इरुक्का?'),
        you('noChange', 'சில்லறை இல்ல', 'sillarai illa', 'सिल्लरै इल्ला'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'ஸ்டேஷனுக்கு வருவீங்களா?', 'station-ukku varuveengala?', 'स्टेशन-उक्कु वरुवींगळा?'),
        them('where', 'எங்க போகணும்?', 'enga poganum?', 'एंगा पोगणुम?'),
        you('toStation', 'ஸ்டேஷன் போகணும்', 'station poganum', 'स्टेशन पोगणुम'),
        you('price', 'எவ்ளோ?', 'evlo?', 'एव्ळो?'),
        you('lower', 'கொஞ்சம் குறைங்க', 'konjam korainga', 'कोंजम कोरैंगा'),
        you('meter', 'மீட்டர் போடுங்க', 'meter podunga', 'मीटर पोडुंगा'),
        you('left', 'இடது பக்கம் போங்க', 'idadhu pakkam ponga', 'इडदु पक्कम पोंगा'),
        you('right', 'வலது பக்கம் போங்க', 'valadhu pakkam ponga', 'वलदु पक्कम पोंगा'),
        you('stop', 'இங்க நிறுத்துங்க', 'inga niruthunga', 'इंगा निरुत्तुंगा'),
      ],
    },
    {
      kind: 'food',
      lines: [
        them('willYouEat', 'சாப்பிடுறீங்களா?', 'saappidureengala?', 'साप्पिडुरींगळा?'),
        you('meal', 'ஒரு மீல்ஸ் குடுங்க', 'oru meals kudunga', 'ओरु मील्स कुडुंगा'),
        you('enough', 'போதும்', 'podhum', 'पोदुम'),
        you('total', 'எவ்ளோ?', 'evlo?', 'एव्ळो?'),
        you('thanksALot', 'ரொம்ப நன்றி', 'romba nandri', 'रोम्बा नन्द्रि'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'வணக்கம்', 'vanakkam', 'वणक्कम'),
        you('rent', 'வாடகை எவ்ளோ?', 'vaadagai evlo?', 'वाडगै एव्ळो?'),
        you('water', 'தண்ணி வருமா?', 'thanni varuma?', 'तण्णि वरुमा?'),
        you('tomorrow', 'நாளைக்கு வரேன்', 'naalaikku varen', 'नाळैक्कु वरेन'),
      ],
    },
  ],
  'mr-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'एक चहा द्या', 'ek chaha dya'),
        them('sugar', 'साखर घालू का?', 'saakhar ghaalu ka?'),
        you('aLittle', 'थोडी घाला', 'thodi ghaala'),
        you('total', 'किती झाले?', 'kiti jhaale?'),
        them('fifteen', 'पंधरा रुपये', 'pandhra rupaye'),
        them('change', 'सुट्टे आहेत का?', 'sutte aahet ka?'),
        you('noChange', 'सुट्टे नाहीत', 'sutte naaheet'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'स्टेशनला येणार का?', 'station-la yenaar ka?'),
        them('where', 'कुठे जायचं आहे?', 'kuthe jaaycha aahe?'),
        you('toStation', 'स्टेशनला जायचं आहे', 'stationla jaaycha aahe', 'स्टेशनला जायचं आहे'),
        you('price', 'कितीला आहे?', 'kitila aahe?', 'कितीला आहे?'),
        you('lower', 'थोडं कमी करा', 'thoda kami kara', 'थोडं कमी करा'),
        you('meter', 'मीटर चालू करा', 'meter chaalu kara'),
        you('left', 'डावीकडे घ्या', 'daavikade ghya'),
        you('right', 'उजवीकडे घ्या', 'ujvikade ghya'),
        you('stop', 'इथे थांबवा', 'ithe thaambva'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'कितीला आहे?', 'kitila aahe?'),
        you('halfKilo', 'अर्धा किलो द्या', 'ardha kilo dya'),
        you('enough', 'एवढं पुरे', 'evdha purey'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'नमस्कार', 'namaskaar'),
        you('rent', 'भाडं किती आहे?', 'bhaada kiti aahe?'),
        you('water', 'पाणी येतं का?', 'paani yeta ka?'),
        you('tomorrow', 'उद्या येईन', 'udya yeein'),
      ],
    },
  ],
  'te-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'ఒక టీ ఇవ్వండి', 'oka tea ivvandi', 'ओका टी इव्वंडि'),
        them('sugar', 'చక్కెర వేయాలా?', 'chakkera veyaala?', 'चक्केरा वेयाला?'),
        you('aLittle', 'కొంచెం వేయండి', 'konchem veyandi', 'कोंचेम वेयंडि'),
        you('total', 'ఎంతండి?', 'enthandi?', 'एंतंडि?'),
        them('fifteen', 'పదిహేను రూపాయలు', 'padihenu roopaayalu', 'पदिहेनु रूपायलु'),
        them('change', 'చిల్లర ఉందా?', 'chillara unda?', 'चिल्लरा उंदा?'),
        you('noChange', 'చిల్లర లేదండి', 'chillara ledandi', 'चिल्लरा लेदंडि'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'స్టేషన్‌కి వస్తారా?', 'station-ki vastaara?', 'स्टेशन-कि वस्तारा?'),
        them('where', 'ఎక్కడికి వెళ్ళాలి?', 'ekkadiki vellaali?', 'एक्कडिकि वेळ्ळालि?'),
        you('toStation', 'స్టేషన్‌కి వెళ్ళాలి', 'station-ki vellaali', 'स्टेशन-कि वेळ्ळालि'),
        you('price', 'ఎంతండి?', 'enthandi?', 'एंतंडि?'),
        you('lower', 'కొంచెం తగ్గించండి', 'konchem tagginchandi', 'कोंचेम तग्गिंचंडि'),
        you('meter', 'మీటర్ వేయండి', 'meter veyandi', 'मीटर वेयंडि'),
        you('left', 'ఎడమ వైపు వెళ్ళండి', 'edama vaipu vellandi', 'एडमा वैपु वेळ्ळंडि'),
        you('right', 'కుడి వైపు వెళ్ళండి', 'kudi vaipu vellandi', 'कुडि वैपु वेळ्ळंडि'),
        you('stop', 'ఇక్కడ ఆపండి', 'ikkada aapandi', 'इक्कडा आपंडि'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'ఎంతండి?', 'enthandi?', 'एंतंडि?'),
        you('halfKilo', 'అర కిలో ఇవ్వండి', 'ara kilo ivvandi', 'अरा किलो इव्वंडि'),
        you('enough', 'చాలండి', 'chaalandi', 'चालंडि'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'నమస్కారం', 'namaskaaram', 'नमस्कारम'),
        you('rent', 'అద్దె ఎంతండి?', 'adde enthandi?', 'अद्दे एंतंडि?'),
        you('water', 'నీళ్ళు వస్తాయా?', 'neellu vastaaya?', 'नीळ्ळु वस्ताया?'),
        you('tomorrow', 'రేపు వస్తాను', 'repu vastaanu', 'रेपु वस्तानु'),
      ],
    },
  ],
  'hi-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'एक चाय दीजिए', 'ek chai dijiye'),
        them('sugar', 'चीनी डालूँ?', 'cheeni daaloon?'),
        you('aLittle', 'थोड़ी डालिए', 'thodi daaliye'),
        you('total', 'कितना हुआ?', 'kitna hua?'),
        them('fifteen', 'पंद्रह रुपये', 'pandrah rupaye'),
        them('change', 'छुट्टे हैं?', 'chhutte hain?'),
        you('noChange', 'छुट्टे नहीं हैं', 'chhutte nahin hain'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'स्टेशन चलेंगे?', 'station chalenge?'),
        them('where', 'कहाँ जाना है?', 'kahaan jaana hai?'),
        you('toStation', 'स्टेशन जाना है', 'station jaana hai', 'स्टेशन जाना है'),
        you('price', 'कितने का है?', 'kitne ka hai?', 'कितने का है?'),
        you('lower', 'थोड़ा कम कीजिए', 'thoda kam keejiye', 'थोड़ा कम कीजिए'),
        you('meter', 'मीटर चला दीजिए', 'meter chala dijiye'),
        you('left', 'बाएँ चलिए', 'baayen chaliye'),
        you('right', 'दाएँ चलिए', 'daayen chaliye'),
        you('stop', 'यहाँ रोकिए', 'yahaan rokiye'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'कितने का है?', 'kitne ka hai?'),
        you('halfKilo', 'आधा किलो दीजिए', 'aadha kilo dijiye'),
        you('enough', 'बस, काफ़ी है', 'bas, kaafi hai'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'नमस्ते', 'namaste'),
        you('rent', 'किराया कितना है?', 'kiraaya kitna hai?'),
        you('water', 'पानी आता है?', 'paani aata hai?'),
        you('seeYou', 'कल मिलते हैं', 'kal milte hain'),
      ],
    },
  ],
  'bn-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'একটা চা দিন', 'ekta cha din', 'ऐकटा चा दिन'),
        them('sugar', 'চিনি দেব?', 'chini debo?', 'चिनि देबो?'),
        you('aLittle', 'একটু দিন', 'ektu din', 'एकटु दिन'),
        you('total', 'কত হল?', 'koto holo?', 'कोतो होलो?'),
        them('fifteen', 'পনেরো টাকা', 'ponero taaka', 'पोनेरो टाका'),
        them('change', 'খুচরো আছে?', 'khuchro aachhe?', 'खुचरो आछे?'),
        you('noChange', 'খুচরো নেই', 'khuchro nei', 'खुचरो नेइ'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'স্টেশন যাবেন?', 'station jaaben?', 'स्टेशन जाबेन?'),
        them('where', 'কোথায় যাবেন?', 'kothaay jaaben?', 'कोथाय जाबेन?'),
        you('toStation', 'স্টেশন যাব', 'station jaabo', 'स्टेशन जाबो'),
        you('price', 'কত করে?', 'koto kore?', 'कोतो कोरे?'),
        you('lower', 'একটু কম করুন', 'ektu kom korun', 'एकटु कोम कोरुन'),
        you('meter', 'মিটারটা চালু করুন', 'meter-ta chaalu korun', 'मिटार-टा चालु कोरुन'),
        you('left', 'বাঁ দিকে চলুন', 'baan deeke cholun', 'बां दिके चोलुन'),
        you('right', 'ডান দিকে চলুন', 'daan deeke cholun', 'डान दिके चोलुन'),
        you('stop', 'এখানে থামান', 'ekhaane thaamaan', 'एखाने थामान'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'কত করে?', 'koto kore?', 'कोतो कोरे?'),
        you('halfKilo', 'আধ কিলো দিন', 'aadh kilo din', 'आध किलो दिन'),
        you('enough', 'এতেই হবে', 'etei hobe', 'एतेइ होबे'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'নমস্কার', 'nomoshkaar', 'नोमोश्कार'),
        you('rent', 'ভাড়া কত?', 'bhaara koto?', 'भाड़ा कोतो?'),
        you('water', 'জল আসে?', 'jol aashe?', 'जोल आशे?'),
        you('tomorrow', 'কাল আসব', 'kaal aashbo', 'काल आशबो'),
      ],
    },
  ],
  'ml-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'ഒരു ചായ തരുമോ?', 'oru chaaya tharumo?', 'ओरु चाया तरुमो?'),
        them('sugar', 'പഞ്ചസാര ഇടട്ടെ?', 'panjasaara idatte?', 'पंजसारा इडट्टे?'),
        you('justALittle', 'കുറച്ച് മതി', 'kurachu mathi', 'कुरच्चु मति'),
        you('total', 'എത്രയായി?', 'ethrayaayi?', 'एत्रयायि?'),
        them('fifteen', 'പതിനഞ്ച് രൂപ', 'pathinanju roopa', 'पतिनंजु रूपा'),
        them('change', 'ചില്ലറ ഉണ്ടോ?', 'chillara undoh?', 'चिल्लरा उंडो?'),
        you('noChange', 'ചില്ലറ ഇല്ല', 'chillara illa', 'चिल्लरा इल्ला'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'സ്റ്റേഷനിൽ പോകുമോ?', 'station-il pokumo?', 'स्टेशन-इल पोकुमो?'),
        them('where', 'എവിടെ പോകണം?', 'evide pokanam?', 'एविडे पोकणम?'),
        you('toStation', 'സ്റ്റേഷനിൽ പോകണം', 'stationil pokanam', 'स्टेषनिल पोकणम'),
        you('price', 'എത്രയാണ്?', 'ethrayaanu?', 'एत्रयाणु?'),
        you('lower', 'കുറച്ച് കുറയ്ക്കൂ', 'kuracchu kuraykku', 'कुरच्चु कुरय्क्कू'),
        you('meter', 'മീറ്റർ ഇടാമോ?', 'meter idaamo?', 'मीटर इडामो?'),
        you('left', 'ഇടത്തോട്ട് പോകാം', 'idathottu pokaam', 'इडत्तोट्टु पोकाम'),
        you('right', 'വലത്തോട്ട് പോകാം', 'valathottu pokaam', 'वलत्तोट्टु पोकाम'),
        you('stop', 'ഇവിടെ നിർത്താമോ?', 'ivide nirthaamo?', 'इविडे निर्त्तामो?'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'എത്രയാണ്?', 'ethrayaanu?', 'एत्रयाणु?'),
        you('halfKilo', 'അര കിലോ തരുമോ?', 'ara kilo tharumo?', 'अरा किलो तरुमो?'),
        you('enough', 'മതി', 'mathi', 'मति'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'നമസ്കാരം', 'namaskaaram', 'नमस्कारम'),
        you('rent', 'വാടക എത്രയാണ്?', 'vaadaka ethrayaanu?', 'वाडका एत्रयाणु?'),
        you('water', 'വെള്ളം വരുമോ?', 'vellam varumo?', 'वेळ्ळम वरुमो?'),
        you('tomorrow', 'നാളെ വരാം', 'naale varaam', 'नाळे वराम'),
      ],
    },
  ],
  'gu-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'એક ચા આપજો', 'ek cha aapjo', 'एक चा आपजो'),
        them('sugar', 'ખાંડ નાખું?', 'khaand naakhu?', 'खांड नाखुं?'),
        you('aLittle', 'થોડી નાખજો', 'thodi naakhjo', 'थोड़ी नाखजो'),
        you('total', 'કેટલા થયા?', 'ketla thaya?', 'केटला थया?'),
        them('fifteen', 'પંદર રૂપિયા', 'pandar rupiya', 'पंदर रूपिया'),
        them('change', 'છૂટા છે?', 'chhoota che?', 'छूटा छे?'),
        you('noChange', 'છૂટા નથી', 'chhoota nathi', 'छूटा नथी'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'સ્ટેશન આવશો?', 'station aavsho?', 'स्टेशन आवशो?'),
        them('where', 'ક્યાં જવું છે?', 'kyaan javu che?', 'क्यां जवुं छे?'),
        you('toStation', 'સ્ટેશન જવું છે', 'station javu chhe', 'स्टेशन जवुं छे'),
        you('price', 'શું ભાવ છે?', 'shu bhaav che?', 'शुं भाव छे?'),
        you('lower', 'થોડું ઓછું કરો', 'thodu ochhu karo', 'थोडुं ओछुं करो'),
        you('meter', 'મીટર ચાલુ કરજો', 'meter chaalu karjo', 'मीटर चालु करजो'),
        you('left', 'ડાબી બાજુ લેજો', 'daabi baaju lejo', 'डाबी बाजु लेजो'),
        you('right', 'જમણી બાજુ લેજો', 'jamni baaju lejo', 'जमणी बाजु लेजो'),
        you('stop', 'અહીં ઊભી રાખજો', 'aheen oobhi raakhjo', 'अहीं ऊभी राखजो'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'શું ભાવ છે?', 'shu bhaav che?', 'शुं भाव छे?'),
        you('halfKilo', 'અડધો કિલો આપજો', 'addho kilo aapjo', 'अड़धो किलो आपजो'),
        you('enough', 'બસ, ચાલશે', 'bas, chaalshe', 'बस, चालशे'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'નમસ્તે', 'namaste', 'नमस्ते'),
        you('rent', 'ભાડું કેટલું છે?', 'bhaadu ketlu che?', 'भाड़ुं केटलुं छे?'),
        you('water', 'પાણી આવે છે?', 'paani aave che?', 'पाणी आवे छे?'),
        you('tomorrow', 'કાલે આવીશ', 'kaale aaveesh', 'काले आवीश'),
      ],
    },
  ],
  'pa-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'ਇੱਕ ਚਾਹ ਦਿਓ ਜੀ', 'ikk cha dio ji', 'इक्क चा दिओ जी'),
        them('sugar', 'ਖੰਡ ਪਾਵਾਂ ਜੀ?', 'khand paavaan ji?', 'खंड पावां जी?'),
        you('aLittle', 'ਥੋੜ੍ਹੀ ਪਾ ਦਿਓ ਜੀ', 'thodi paa dio ji', 'थोड़ी पा दिओ जी'),
        you('total', 'ਕਿੰਨੇ ਹੋਏ ਜੀ?', 'kinne hoye ji?', 'किन्ने होए जी?'),
        them('fifteen', 'ਪੰਦਰਾਂ ਰੁਪਏ', 'pandraan rupaye', 'पंदरां रुपए'),
        them('change', 'ਖੁੱਲ੍ਹੇ ਪੈਸੇ ਹਨ ਜੀ?', 'khulle paise han ji?', 'खुल्ले पैसे हन जी?'),
        you('noChange', 'ਖੁੱਲ੍ਹੇ ਪੈਸੇ ਨਹੀਂ ਹਨ ਜੀ', 'khulle paise nahin han ji', 'खुल्ले पैसे नहीं हन जी'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'ਸਟੇਸ਼ਨ ਚੱਲੋਗੇ ਜੀ?', 'station challoge ji?', 'स्टेशन चल्लोगे जी?'),
        them('where', 'ਕਿੱਥੇ ਜਾਣਾ ਹੈ ਜੀ?', 'kitthe jaana hai ji?', 'कित्थे जाणा है जी?'),
        you('toStation', 'ਸਟੇਸ਼ਨ ਜਾਣਾ ਹੈ', 'station jaana hai', 'स्टेशन जाणा है'),
        you('price', 'ਕਿੰਨੇ ਦਾ ਹੈ ਜੀ?', 'kinne da hai ji?', 'किन्ने दा है जी?'),
        you('lower', 'ਥੋੜ੍ਹਾ ਘੱਟ ਕਰੋ ਜੀ', 'thorha ghatt karo ji', 'थोड़्हा घट्ट करो जी'),
        you('meter', 'ਮੀਟਰ ਚਲਾ ਦਿਓ ਜੀ', 'meter chala dio ji', 'मीटर चला दिओ जी'),
        you('left', 'ਖੱਬੇ ਪਾਸੇ ਚੱਲੋ ਜੀ', 'khabbe paase challo ji', 'खब्बे पासे चल्लो जी'),
        you('right', 'ਸੱਜੇ ਪਾਸੇ ਚੱਲੋ ਜੀ', 'sajje paase challo ji', 'सज्जे पासे चल्लो जी'),
        you('stop', 'ਇੱਥੇ ਰੋਕ ਦਿਓ ਜੀ', 'itthe rok dio ji', 'इत्थे रोक दिओ जी'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'ਕਿੰਨੇ ਦਾ ਹੈ ਜੀ?', 'kinne da hai ji?', 'किन्ने दा है जी?'),
        you('halfKilo', 'ਅੱਧਾ ਕਿਲੋ ਦਿਓ ਜੀ', 'addha kilo dio ji', 'अद्धा किलो दिओ जी'),
        you('enough', 'ਬਸ ਜੀ, ਕਾਫ਼ੀ ਹੈ', 'bas ji, kaafi hai', 'बस जी, काफ़ी है'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਜੀ', 'sat sri akaal ji', 'सत श्री अकाल जी'),
        you('rent', 'ਕਿਰਾਇਆ ਕਿੰਨਾ ਹੈ ਜੀ?', 'kiraaya kinna hai ji?', 'किराया किन्ना है जी?'),
        you('water', 'ਪਾਣੀ ਆਉਂਦਾ ਹੈ ਜੀ?', 'paani aunda hai ji?', 'पाणी आउंदा है जी?'),
        you('seeYou', 'ਕੱਲ੍ਹ ਮਿਲਦੇ ਹਾਂ ਜੀ', 'kall milde haan ji', 'कल्ल मिलदे हां जी'),
      ],
    },
  ],
  'od-IN': [
    {
      kind: 'tea',
      lines: [
        you('tea', 'ଗୋଟେ ଚା ଦିଅନ୍ତୁ', 'gote cha diantu', 'गोटे चा दिअंतु'),
        them('sugar', 'ଚିନି ଦେବି?', 'chini debi?', 'चिनि देबि?'),
        you('aLittle', 'ଟିକେ ଦିଅନ୍ତୁ', 'tike diantu', 'टिके दिअंतु'),
        you('total', 'କେତେ ହେଲା?', 'kete hela?', 'केते हेला?'),
        them('fifteen', 'ପନ୍ଦର ଟଙ୍କା', 'pandara tanka', 'पंदरा टंका'),
        them('change', 'ଖୁଚୁରା ଅଛି?', 'khuchura achhi?', 'खुचुरा अछि?'),
        you('noChange', 'ଖୁଚୁରା ନାହିଁ', 'khuchura naahin', 'खुचुरा नाहिं'),
      ],
    },
    {
      kind: 'auto',
      lines: [
        you('station', 'ଷ୍ଟେସନ ଯିବେ କି?', 'station jibe ki?', 'स्टेशन जिबे कि?'),
        them('where', 'କୁଆଡ଼େ ଯିବେ?', 'kuaade jibe?', 'कुआड़े जिबे?'),
        you('toStation', 'ଷ୍ଟେସନ ଯିବାର ଅଛି', 'station jibaara achhi', 'स्टेशन जिबारा अछि'),
        you('price', 'ଦାମ କେତେ?', 'daama kete?', 'दामा केते?'),
        you('lower', 'ଟିକେ କମ୍ କରନ୍ତୁ', 'tike kam karantu', 'टिके कम करन्तु'),
        you('meter', 'ମିଟର ଚାଲୁ କରନ୍ତୁ', 'meter chaalu karantu', 'मीटर चालु करंतु'),
        you('left', 'ବାଁ ପଟେ ଯାଆନ୍ତୁ', 'baan pate jaa-antu', 'बां पटे जाआंतु'),
        you('right', 'ଡାହାଣ ପଟେ ଯାଆନ୍ତୁ', 'daahaana pate jaa-antu', 'डाहाणा पटे जाआंतु'),
        you('stop', 'ଏଠି ରଖନ୍ତୁ', 'ethi rakhantu', 'एठि रखंतु'),
      ],
    },
    {
      kind: 'veg',
      lines: [
        you('price', 'ଦାମ କେତେ?', 'daama kete?', 'दामा केते?'),
        you('halfKilo', 'ଅଧା କିଲୋ ଦିଅନ୍ତୁ', 'adha kilo diantu', 'अधा किलो दिअंतु'),
        you('enough', 'ଏତିକି ହେବ', 'etiki heba', 'एतिकि हेबा'),
      ],
    },
    {
      kind: 'landlord',
      lines: [
        you('hello', 'ନମସ୍କାର', 'namaskaara', 'नमस्कारा'),
        you('rent', 'ଘର ଭଡ଼ା କେତେ?', 'ghara bhada kete?', 'घरा भड़ा केते?'),
        you('water', 'ପାଣି ଆସେ କି?', 'paani aase ki?', 'पाणि आसे कि?'),
        you('tomorrow', 'କାଲି ଆସିବି', 'kaali aasibi', 'कालि आसिबि'),
      ],
    },
  ],
};

/** Lines that suit anyone, for a person the app has nothing on yet. */
export const ANYONE: Record<LanguageCode, StarterLine[]> = {
  'kn-IN': [
    you('hello', 'ನಮಸ್ಕಾರ', 'namaskaara', 'नमस्कारा'),
    you('slowly', 'ಸ್ವಲ್ಪ ನಿಧಾನ', 'swalpa nidhaana', 'स्वल्पा निधाना'),
    you('dontKnow', 'ಗೊತ್ತಿಲ್ಲ', 'gottilla', 'गोत्तिल्ला'),
    you('thanks', 'ಧನ್ಯವಾದ', 'dhanyavaada', 'धन्यवादा'),
  ],
  'ta-IN': [
    you('hello', 'வணக்கம்', 'vanakkam', 'वणक्कम'),
    you('slowly', 'கொஞ்சம் மெதுவா', 'konjam medhuva', 'कोंजम मेदुवा'),
    you('dontKnow', 'தெரியாது', 'theriyaadhu', 'तेरियादु'),
    you('thanks', 'நன்றி', 'nandri', 'नन्द्रि'),
  ],
  'mr-IN': [
    you('hello', 'नमस्कार', 'namaskaar'),
    you('slowly', 'थोडं हळू बोला ना', 'thoda halu bola na'),
    you('dontKnow', 'मला माहीत नाही', 'mala maaheet naahi'),
    you('thanks', 'धन्यवाद', 'dhanyavaad'),
  ],
  'te-IN': [
    you('hello', 'నమస్కారం', 'namaskaaram', 'नमस्कारम'),
    you('slowly', 'కొంచెం నెమ్మదిగా చెప్పండి', 'konchem nemmadiga cheppandi', 'कोंचेम नेम्मदिगा चेप्पंडि'),
    you('dontKnow', 'నాకు తెలియదండి', 'naaku teliyadandi', 'नाकु तेलियदंडि'),
    you('thanks', 'ధన్యవాదాలు', 'dhanyavaadaalu', 'धन्यवादालु'),
  ],
  'hi-IN': [
    you('hello', 'नमस्ते', 'namaste'),
    you('slowly', 'थोड़ा धीरे बोलिए', 'thoda dheere boliye'),
    you('dontKnow', 'मुझे नहीं पता', 'mujhe nahin pata'),
    you('thanks', 'धन्यवाद', 'dhanyavaad'),
  ],
  'bn-IN': [
    you('hello', 'নমস্কার', 'nomoshkaar', 'नोमोश्कार'),
    you('slowly', 'একটু আস্তে বলুন', 'ektu aaste bolun', 'एकटु आस्ते बोलुन'),
    you('dontKnow', 'আমি জানি না', 'aami jaani na', 'आमि जानि ना'),
    you('thanks', 'ধন্যবাদ', 'dhonnobaad', 'धोन्नोबाद'),
  ],
  'ml-IN': [
    you('hello', 'നമസ്കാരം', 'namaskaaram', 'नमस्कारम'),
    you('slowly', 'കുറച്ച് പതുക്കെ പറയാമോ?', 'kurachu pathukke parayaamo?', 'कुरच्चु पतुक्के परयामो?'),
    you('dontKnow', 'എനിക്ക് അറിയില്ല', 'enikku ariyilla', 'एनिक्कु अरियिल्ला'),
    you('thanks', 'നന്ദി', 'nandi', 'नन्दि'),
  ],
  'gu-IN': [
    you('hello', 'નમસ્તે', 'namaste', 'नमस्ते'),
    you('slowly', 'થોડું ધીમે બોલજો', 'thodu dheeme boljo', 'थोड़ुं धीमे बोलजो'),
    you('dontKnow', 'મને ખબર નથી', 'mane khabar nathi', 'मने खबर नथी'),
    you('thanks', 'આભાર', 'aabhaar', 'आभार'),
  ],
  'pa-IN': [
    you('hello', 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਜੀ', 'sat sri akaal ji', 'सत श्री अकाल जी'),
    you('slowly', 'ਥੋੜ੍ਹਾ ਹੌਲੀ ਬੋਲੋ ਜੀ', 'thoda hauli bolo ji', 'थोड़ा हौली बोलो जी'),
    you('dontKnow', 'ਮੈਨੂੰ ਨਹੀਂ ਪਤਾ ਜੀ', 'mainoo nahin pata ji', 'मैनूं नहीं पता जी'),
    you('thanks', 'ਧੰਨਵਾਦ ਜੀ', 'dhannvaad ji', 'धन्नवाद जी'),
  ],
  'od-IN': [
    you('hello', 'ନମସ୍କାର', 'namaskaara', 'नमस्कारा'),
    you('slowly', 'ଟିକେ ଧୀରେ କୁହନ୍ତୁ', 'tike dheere kuhantu', 'टिके धीरे कुहंतु'),
    you('dontKnow', 'ମୋତେ ଜଣା ନାହିଁ', 'mote jana naahin', 'मोते जणा नाहिं'),
    you('thanks', 'ଧନ୍ୟବାଦ', 'dhanyabaada', 'धन्यबादा'),
  ],
};
