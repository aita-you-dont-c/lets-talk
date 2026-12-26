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
  SignDocumentType,
  SignScanResponse,
  SimulateStrangerRequest,
  SimulateStrangerResponse,
  SttResponse,
  TtsRequest,
  TtsResponse,
} from '@/types';
import { getExpressiveTtsPublicLabel } from './env';
import { getGuardrailStatus } from './guardrails';

interface LanguageSample {
  city: string;
  languageName: string;
  greetingNative: string;
  greetingRomanized: string;
  greetingEnglish: string;
  politeReplyNative: string;
  politeReplyRomanized: string;
  politeReplyEnglish: string;
  autoNative: string;
  autoRomanized: string;
  autoEnglish: string;
  foodNative: string;
  foodRomanized: string;
  foodEnglish: string;
  culturalTip: string;
  cityNoteTitle: string;
  cityNoteContent: string;
}

const LANGUAGE_SAMPLES: Record<LanguageCode, LanguageSample> = {
  'kn-IN': {
    city: 'Bengaluru',
    languageName: 'Kannada',
    greetingNative: 'ನಮಸ್ಕಾರ, ಹೇಗಿದ್ದೀರಾ?',
    greetingRomanized: 'Namaskāra, hēgiddīrā?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ, ಧನ್ಯವಾದಗಳು.',
    politeReplyRomanized: 'Dayaviṭṭu svalpa kaḍime māḍi, dhanyavādagaḷu.',
    politeReplyEnglish: 'Please make it a little less, thank you.',
    autoNative: 'ಇಂದಿರಾನಗರಕ್ಕೆ ಮೀಟರ್ ಮೇಲೆ ಬರ್ತೀರಾ?',
    autoRomanized: 'Indiranagar-akke meter mēle bartīrā?',
    autoEnglish: 'Will you come to Indiranagar by the meter?',
    foodNative: 'ಒಂದು ಫಿಲ್ಟರ್ ಕಾಫಿ ಕೊಡಿ, ಸಕ್ಕರೆ ಕಡಿಮೆ.',
    foodRomanized: 'Ondu filter coffee koḍi, sakkare kaḍime.',
    foodEnglish: 'Give me one filter coffee, less sugar.',
    culturalTip: 'Adding "-ri" or "Dayaviṭṭu" softens requests warmly in Bengaluru.',
    cityNoteTitle: 'Bengaluru Auto Etiquette',
    cityNoteContent: 'Ask politely with "meter mēle bartīrā?" and offer exact UPI change when possible.',
  },
  'ta-IN': {
    city: 'Chennai',
    languageName: 'Tamil',
    greetingNative: 'வணக்கம், எப்படி இருக்கீங்க?',
    greetingRomanized: 'Vaṇakkam, eppaḍi irukkīṅga?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'தயவுசெய்து கொஞ்சம் மெதுவா பேசுங்க, நன்றி.',
    politeReplyRomanized: 'Dayavuseydhu konjam medhuvā pēsuṅga, naṉṟi.',
    politeReplyEnglish: 'Please speak a little slowly, thank you.',
    autoNative: 'மயிலாப்பூருக்கு எவ்வளவு ஆகும் அண்ணா?',
    autoRomanized: 'Mylapore-ukku evvaḷavu āgum aṇṇā?',
    autoEnglish: 'How much will it be to Mylapore, brother?',
    foodNative: 'ஒரு சூடான ஃபில்டர் காபி கொடுங்க.',
    foodRomanized: 'Oru sūḍāṉa filter coffee koḍuṅga.',
    foodEnglish: 'Please give me one hot filter coffee.',
    culturalTip: 'Addressing elders or drivers as "Aṇṇā" (brother) or "Akkā" (sister) builds instant warmth.',
    cityNoteTitle: 'Chennai Street Politeness',
    cityNoteContent: 'Adding "-ṅga" at the end of verbs makes any Tamil request immediately respectful.',
  },
  'mr-IN': {
    city: 'Mumbai',
    languageName: 'Marathi',
    greetingNative: 'नमस्कार, कसे आहात?',
    greetingRomanized: 'Namaskār, kase āhāt?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'कृपया जरा हळू बोला, धन्यवाद.',
    politeReplyRomanized: 'Kṛpayā jarā haḷū bolā, dhanyavād.',
    politeReplyEnglish: 'Please speak a bit slowly, thank you.',
    autoNative: 'दादर स्टेशनला मीटरने चलाल का?',
    autoRomanized: 'Dadar station-lā meter-ne chalāl kā?',
    autoEnglish: 'Will you go to Dadar station by meter?',
    foodNative: 'एक कटिंग चहा आणि वडापाव द्या.',
    foodRomanized: 'Ek cutting chahā āṇi vaḍāpāv dyā.',
    foodEnglish: 'Please give one cutting chai and vada pav.',
    culturalTip: 'Using "Kākā" or "Dādā" with Mumbai kaali-peeli and rickshaw drivers feels friendly and local.',
    cityNoteTitle: 'Mumbai Meter Culture',
    cityNoteContent: 'Kaali-peeli taxis and suburban autos strictly follow meter fare cards in Mumbai.',
  },
  'te-IN': {
    city: 'Hyderabad',
    languageName: 'Telugu',
    greetingNative: 'నమస్కారం, ఎలా ఉన్నారు?',
    greetingRomanized: 'Namaskāram, elā unnāru?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'దయచేసి కొంచెం నెమ్మదిగా చెప్పండి, ధన్యవాదాలు.',
    politeReplyRomanized: 'Dayachēsi konchem nemmadigā cheppaṇḍi, dhanyavādālu.',
    politeReplyEnglish: 'Please tell me a little slowly, thank you.',
    autoNative: 'బంజారా హిల్స్‌కి ఎంత అవుతుంది అన్నా?',
    autoRomanized: 'Banjara Hills-ki enta avutundi annā?',
    autoEnglish: 'How much will it cost to Banjara Hills, brother?',
    foodNative: 'ఒక ఇరానీ చాయ్ ఇవ్వండి.',
    foodRomanized: 'Oka Irani chai ivvaṇḍi.',
    foodEnglish: 'Please give one Irani chai.',
    culturalTip: 'Ending Telugu verbs with "-aṇḍi" is the universal respectful marker in Hyderabad.',
    cityNoteTitle: 'Hyderabad Deccani Warmth',
    cityNoteContent: 'Both Telugu "-aṇḍi" forms and Hyderabadi "Bhai/Anna" greetings work seamlessly across the city.',
  },
  'hi-IN': {
    city: 'Delhi',
    languageName: 'Hindi',
    greetingNative: 'नमस्ते, कैसे हैं आप?',
    greetingRomanized: 'Namaste, kaise hain āp?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'कृपया थोड़ा धीरे बोलिए, धन्यवाद।',
    politeReplyRomanized: 'Kṛpayā thoḍā dhīre boliye, dhanyavād.',
    politeReplyEnglish: 'Please speak a little slowly, thank you.',
    autoNative: 'मेट्रो स्टेशन तक कितना लगेगा भैया?',
    autoRomanized: 'Metro station tak kitnā lagegā bhaiyā?',
    autoEnglish: 'How much to the metro station, brother?',
    foodNative: 'एक मसाला चाय देना, कम चीनी।',
    foodRomanized: 'Ek masālā chāy denā, kam chīnī.',
    foodEnglish: 'Please give one masala chai, less sugar.',
    culturalTip: 'Using "Āp" and "-iye" verb endings keeps every conversation gracious.',
    cityNoteTitle: 'Delhi Transit Tip',
    cityNoteContent: 'Agree on the auto fare or ask for meter before boarding near busy metro gates.',
  },
  'bn-IN': {
    city: 'Kolkata',
    languageName: 'Bengali',
    greetingNative: 'নমস্কার, কেমন আছেন?',
    greetingRomanized: 'Nomoshkār, kemon āchhen?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'দয়া করে একটু আস্তে বলুন, ধন্যবাদ।',
    politeReplyRomanized: 'Doyā kore ekṭu āste bolun, dhonyobād.',
    politeReplyEnglish: 'Please speak a little slowly, thank you.',
    autoNative: 'পার্ক স্ট্রিট পর্যন্ত কত ভাড়া হবে দাদা?',
    autoRomanized: 'Park Street porjonto koto bhāṛā hobe dādā?',
    autoEnglish: 'How much will the fare be to Park Street, brother?',
    foodNative: 'এক কাপ দুধ চা আর মিষ্টি দিন।',
    foodRomanized: 'Ek cup dudh chā ār mishṭi din.',
    foodEnglish: 'Please give a cup of milk tea and sweets.',
    culturalTip: 'Addressing locals as "Dādā" (brother) or "Didi" (sister) is deeply appreciated in Kolkata.',
    cityNoteTitle: 'Kolkata Cha Culture',
    cityNoteContent: 'Roadside clay-cup ("bhāṛ") tea stalls are great places for friendly local chats.',
  },
  'ml-IN': {
    city: 'Kochi',
    languageName: 'Malayalam',
    greetingNative: 'നമസ്കാരം, സുഖമാണോ?',
    greetingRomanized: 'Namaskāram, sukhamāṇō?',
    greetingEnglish: 'Hello, are you doing well?',
    politeReplyNative: 'ദയവായി കുറച്ച് പതുക്കെ പറയൂ, നന്ദി.',
    politeReplyRomanized: 'Dayavāyi kuṟachchu patukke paṟayū, nandi.',
    politeReplyEnglish: 'Please speak a little slowly, thank you.',
    autoNative: 'ഫോർട്ട് കൊച്ചിയിലേക്ക് എത്ര രൂപയാകും ചേട്ടാ?',
    autoRomanized: 'Fort Kochi-yilēkku etra rūpayākum chēṭṭā?',
    autoEnglish: 'How many rupees to Fort Kochi, brother?',
    foodNative: 'ഒരു ചൂട് ചായയും പഴംപൊരിയും തരാമോ?',
    foodRomanized: 'Oru chūḍu chāyayum paḻamporiyum tarāmō?',
    foodEnglish: 'Can you give one hot tea and banana fritter?',
    culturalTip: 'Calling someone "Chēṭṭā" (brother) or "Chēchī" (sister) sounds warm and natural in Kerala.',
    cityNoteTitle: 'Kochi Ferry & Auto Note',
    cityNoteContent: 'Water Metro ferries and meter autos make Fort Kochi crossings easy and affordable.',
  },
  'gu-IN': {
    city: 'Ahmedabad',
    languageName: 'Gujarati',
    greetingNative: 'નમસ્તે, કેમ છો?',
    greetingRomanized: 'Namaste, kem chho?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'મહેરબાની કરીને થોડું ધીમે બોલો, આભાર.',
    politeReplyRomanized: 'Maherbānī karīne thoḍuṁ dhīme bolo, ābhār.',
    politeReplyEnglish: 'Please speak a bit slowly, thank you.',
    autoNative: 'રિવરફ્રન્ટ સુધી કેટલા રૂપિયા થશે ભાઈ?',
    autoRomanized: 'Riverfront sudhī keṭlā rūpiyā thashe bhāī?',
    autoEnglish: 'How many rupees to the Riverfront, brother?',
    foodNative: 'એક કપ ચા અને ફાફડા આપો ને.',
    foodRomanized: 'Ek cup chā ane phāphḍā āpo ne.',
    foodEnglish: 'Please give a cup of tea and fafda.',
    culturalTip: 'Adding "ne" at the end of a Gujarati request adds a gentle, friendly tone.',
    cityNoteTitle: 'Ahmedabad Hospitality',
    cityNoteContent: '"Kem chho?" followed by "Majāmā" (all good) opens almost every local conversation.',
  },
  'pa-IN': {
    city: 'Chandigarh',
    languageName: 'Punjabi',
    greetingNative: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ, ਕੀ ਹਾਲ ਹੈ?',
    greetingRomanized: 'Sat srī akāl, kī hāl hai?',
    greetingEnglish: 'Greetings, how are you?',
    politeReplyNative: 'ਕਿਰਪਾ ਕਰਕੇ ਹੌਲੀ ਬੋਲੋ ਜੀ, ਧੰਨਵਾਦ।',
    politeReplyRomanized: 'Kirpā karke haulī bolo jī, dhanvād.',
    politeReplyEnglish: 'Please speak slowly, thank you.',
    autoNative: 'ਸੈਕਟਰ 17 ਜਾਣ ਦੇ ਕਿੰਨੇ ਪੈਸੇ ਲੱਗਣਗੇ ਵੀਰ ਜੀ?',
    autoRomanized: 'Sector 17 jāṇ de kinne paise laggaṇge vīr jī?',
    autoEnglish: 'How much will it cost to go to Sector 17, brother?',
    foodNative: 'ਇੱਕ ਗਲਾਸ ਮਿੱਠੀ ਲੱਸੀ ਦੇਣਾ ਜੀ।',
    foodRomanized: 'Ikk galās miṭṭhī lassī deṇā jī.',
    foodEnglish: 'Please give one glass of sweet lassi.',
    culturalTip: 'Adding "jī" after words shows warm respect in Punjabi.',
    cityNoteTitle: 'Chandigarh Sector Tip',
    cityNoteContent: 'Locals navigate by Sector numbers—just say the number plus "jī".',
  },
  'od-IN': {
    city: 'Bhubaneswar',
    languageName: 'Odia',
    greetingNative: 'ନମସ୍କାର, କେମିତି ଅଛନ୍ତି?',
    greetingRomanized: 'Namaskār, kemiti achhanti?',
    greetingEnglish: 'Hello, how are you?',
    politeReplyNative: 'ଦୟାକରି ଟିକେ ଧୀରେ କୁହନ୍ତୁ, ଧନ୍ୟବାଦ।',
    politeReplyRomanized: 'Dayākari ṭike dhīre kuhantu, dhanyabād.',
    politeReplyEnglish: 'Please speak a little slowly, thank you.',
    autoNative: 'ଲିଙ୍ଗରାଜ ମନ୍ଦିରକୁ କେତେ ଭଡ଼ା ହେବ ଭାଇ?',
    autoRomanized: 'Lingaraj mandiraku kete bhaḍā heba bhāi?',
    autoEnglish: 'How much fare to Lingaraj temple, brother?',
    foodNative: 'ଗୋଟେ କପ୍ ଚା ଆଉ ଛେନାପୋଡ଼ ଦିଅନ୍ତୁ।',
    foodRomanized: 'Goṭe kap chā āu chhenāpoḍa diantu.',
    foodEnglish: 'Please give one cup of tea and chhena poda.',
    culturalTip: 'Ending verbs with "-ntu" keeps Odia requests polite and gracious.',
    cityNoteTitle: 'Bhubaneswar Temple Route',
    cityNoteContent: 'Morning visits to Old Town temples are easiest by shared auto or Mo Bus.',
  },
};

interface LocalReplyTemplate {
  nativeScript: string;
  romanized: string;
  english: string;
  suggestedUserReplies?: string[];
}

interface LocalStrangerReplySet {
  fare: LocalReplyTemplate;
  meter: LocalReplyTemplate;
  discount: LocalReplyTemplate;
  stop: LocalReplyTemplate;
  food: LocalReplyTemplate;
  directions: LocalReplyTemplate;
  thanks: LocalReplyTemplate;
  greeting: LocalReplyTemplate;
}

const LOCAL_STRANGER_REPLIES: Record<LanguageCode, LocalStrangerReplySet> = {
  'kn-IN': {
    fare: {
      nativeScript: 'ಇಂದಿರಾನಗರಕ್ಕೆ ನೂರಾ ಇಪ್ಪತ್ತು ರೂಪಾಯಿ ಆಗುತ್ತೆ ಸರ್, ಬನ್ನಿ.',
      romanized: 'Indiranagar-akke nooraa ippattu roopaayi aagutte sir, banni.',
      english: 'It will be 120 rupees to Indiranagar, sir—come hop in.',
      suggestedUserReplies: [
        'Can you please put the meter on?',
        'Okay, let us go! Please stop near the Metro station.',
      ],
    },
    meter: {
      nativeScript: 'ಸರಿ ಸರ್, ಮೀಟರ್ ಹಾಕ್ತೀನಿ, ಕೂತ್ಕೊಳ್ಳಿ.',
      romanized: 'Sari sir, meter haakthini, koothkolli.',
      english: 'Sure sir, I will turn on the meter—please sit down.',
      suggestedUserReplies: [
        'Thank you! Please take the main road.',
        'Please stop near the coffee shop corner.',
      ],
    },
    discount: {
      nativeScript: 'ಸರಿ ಅಣ್ಣ, ನೂರು ರೂಪಾಯಿ ಕೊಡಿ, ಹೋಗೋಣ.',
      romanized: 'Sari anna, nooru roopaayi kodi, hogona.',
      english: 'Alright brother, pay 100 rupees and let us go.',
      suggestedUserReplies: [
        'Sounds good, thank you! Let us go.',
        'Do you accept UPI at the drop-off?',
      ],
    },
    stop: {
      nativeScript: 'ಸರಿ ಸರ್, ಇಲ್ಲೇ ಎಡಕ್ಕೆ ನಿಲ್ಲಿಸ್ತೀನಿ.',
      romanized: 'Sari sir, ille edakke nillisthini.',
      english: 'Sure sir, I will stop right here on the left.',
      suggestedUserReplies: [
        'Thank you very much! Here is the UPI payment.',
        'Keep the change, have a good day!',
      ],
    },
    food: {
      nativeScript: 'ಆಯ್ತು ಸರ್, ಬಿಸಿ ಬಿಸಿ ಫಿಲ್ಟರ್ ಕಾಫಿ ಈಗಲೇ ಕೊಡ್ತೀನಿ.',
      romanized: 'Aaytu sir, bisi bisi filter coffee eegale kodthini.',
      english: 'Got it sir, I will get you a hot filter coffee right away.',
      suggestedUserReplies: [
        'Less sugar in the coffee, please.',
        'How much is the total?',
      ],
    },
    directions: {
      nativeScript: 'ನೇರವಾಗಿ ಹೋಗಿ ಬಲಕ್ಕೆ ತಿರುಗಿ, ಹತ್ತಿರದಲ್ಲೇ ಇದೆ.',
      romanized: 'Neravaagi hogi balakke thirugi, hattiradalle ide.',
      english: 'Go straight and turn right—it is very close by.',
      suggestedUserReplies: [
        'Thank you! Is it walkable from here?',
        'Could you repeat that a little slowly?',
      ],
    },
    thanks: {
      nativeScript: 'ತುಂಬಾ ಧನ್ಯವಾದಗಳು ಸರ್, ಶುಭ ದಿನ!',
      romanized: 'Tumba dhanyavaadagalu sir, shubha dina!',
      english: 'Thank you very much sir, have a good day!',
      suggestedUserReplies: [
        'Thank you, take care!',
        'See you around!',
      ],
    },
    greeting: {
      nativeScript: 'ನಮಸ್ಕಾರ ಸರ್! ಬನ್ನಿ, ಎಲ್ಲಿಗೆ ಹೋಗಬೇಕು?',
      romanized: 'Namaskara sir! Banni, ellige hogabeku?',
      english: 'Hello sir! Come on in—where do you need to go?',
      suggestedUserReplies: [
        'How much to Indiranagar by auto?',
        'Please give me one filter coffee.',
      ],
    },
  },
  'ta-IN': {
    fare: {
      nativeScript: 'மயிலாப்பூருக்கு நூறு ரூபாய் ஆகும் சார், ஏறுங்க.',
      romanized: 'Mylapore-ukku nooru roobaai aagum sir, yerunga.',
      english: 'It will be 100 rupees to Mylapore, sir—please hop in.',
      suggestedUserReplies: [
        'Can you make it 80 rupees, brother?',
        'Okay, let us go! Please stop near the temple tank.',
      ],
    },
    meter: {
      nativeScript: 'சரி சார், மீட்டர் போட்டுடுறேன், ஏறுங்க.',
      romanized: 'Sari sir, meter pottuduren, yerunga.',
      english: 'Sure sir, I will turn on the meter—please hop in.',
      suggestedUserReplies: [
        'Thank you! Please drop me near Luz Corner.',
        'Please stop at the next left.',
      ],
    },
    discount: {
      nativeScript: 'சரி அண்ணா, எண்பது ரூபாய் கொடுங்க, போயிடலாம்.',
      romanized: 'Sari anna, enbadhu roobaai kodunga, poyidalaam.',
      english: 'Alright brother, pay 80 rupees and let us head out.',
      suggestedUserReplies: [
        'Great, thank you! Let us go.',
        'Do you take UPI payment?',
      ],
    },
    stop: {
      nativeScript: 'சரி சார், இதோ இங்கே ஓரமா நிறுத்துறேன்.',
      romanized: 'Sari sir, idho inge oramaa nirutthuren.',
      english: 'Sure sir, I will pull over right here on the side.',
      suggestedUserReplies: [
        'Thank you very much! Here is the payment.',
        'Have a good day, brother!',
      ],
    },
    food: {
      nativeScript: 'சரி சார், உடனே சூடா ஃபில்டர் காபி கொண்டு வரேன்.',
      romanized: 'Sari sir, udane soodaa filter coffee kondu varen.',
      english: 'Sure sir, I will bring a hot filter coffee right away.',
      suggestedUserReplies: [
        'Less sugar, please.',
        'How much is the bill?',
      ],
    },
    directions: {
      nativeScript: 'நேரா போய் இடது பக்கம் திரும்புங்க, அங்கேயே இருக்கு.',
      romanized: 'Neraa poi idadhu pakkam thirumbunga, angeye irukku.',
      english: 'Go straight and turn left—it is right there.',
      suggestedUserReplies: [
        'Thank you! Is it close by?',
        'Could you please say that once more slowly?',
      ],
    },
    thanks: {
      nativeScript: 'ரொம்ப நன்றி சார், நல்ல நாள் அமையட்டும்!',
      romanized: 'Romba nandri sir, nalla naal amaiyattum!',
      english: 'Thank you very much sir, have a wonderful day!',
      suggestedUserReplies: [
        'Thank you too!',
        'Take care, brother!',
      ],
    },
    greeting: {
      nativeScript: 'வணக்கம் சார்! வாங்க, என்ன வேணும் சொல்லுங்க.',
      romanized: 'Vanakkam sir! Vaanga, enna venum sollunga.',
      english: 'Hello sir! Welcome, tell me what you need.',
      suggestedUserReplies: [
        'How much to Mylapore, brother?',
        'One strong degree coffee, please.',
      ],
    },
  },
  'mr-IN': {
    fare: {
      nativeScript: 'दादर स्टेशनला मीटरप्रमाणे सुमारे नव्वद रुपये होतील, बसा.',
      romanized: 'Dadar station-laa meter-pramaane sumaare navvad rupaye hotil, basaa.',
      english: 'By meter it will be around 90 rupees to Dadar station—hop in.',
      suggestedUserReplies: [
        'Yes please, let us go by meter.',
        'Please drop me near the flower market.',
      ],
    },
    meter: {
      nativeScript: 'हो साहेब, मी मीटर चालू करतो, चला.',
      romanized: 'Ho saheb, mi meter chaalu karto, chalaa.',
      english: 'Yes sir, I am turning on the meter—let us go.',
      suggestedUserReplies: [
        'Thank you, please take the main road.',
        'Stop just after the bridge, please.',
      ],
    },
    discount: {
      nativeScript: 'ठीक आहे दादा, ऐंशी रुपये द्या, चलूया.',
      romanized: 'Theek aahe dada, ainshi rupaye dyaa, chaluyaa.',
      english: 'Okay brother, pay 80 rupees and let us go.',
      suggestedUserReplies: [
        'Sounds good, thank you!',
        'UPI works at the end, right?',
      ],
    },
    stop: {
      nativeScript: 'हो साहेब, इथेच बाजूला थांबवतो.',
      romanized: 'Ho saheb, ithech baajulaa thaambavto.',
      english: 'Sure sir, I will stop right here on the side.',
      suggestedUserReplies: [
        'Thank you very much! Here is UPI.',
        'Have a great day!',
      ],
    },
    food: {
      nativeScript: 'लगेच देतो साहेब, गरम कटिंग चहा आणि वडापाव.',
      romanized: 'Lagech deto saheb, garam cutting chahaa aani vadaapaav.',
      english: 'Coming right up sir—hot cutting chai and vada pav.',
      suggestedUserReplies: [
        'Please keep it less spicy.',
        'How much altogether?',
      ],
    },
    directions: {
      nativeScript: 'सरळ जाऊन उजवीकडे वळा, तिथेच समोर आहे.',
      romanized: 'Saral jaaoon ujvikade valaa, tithech samor aahe.',
      english: 'Go straight and turn right—it is right ahead.',
      suggestedUserReplies: [
        'Thanks! Is it a short walk?',
        'Please say that a bit slowly.',
      ],
    },
    thanks: {
      nativeScript: 'धन्यवाद साहेब, पुन्हा या!',
      romanized: 'Dhanyavaad saheb, punhaa yaa!',
      english: 'Thank you sir, come again!',
      suggestedUserReplies: [
        'Thank you, have a good day!',
        'Take care!',
      ],
    },
    greeting: {
      nativeScript: 'नमस्कार साहेब! बोला, कुठे जायचं आहे?',
      romanized: 'Namaskaar saheb! Bolaa, kuthe jaaycha aahe?',
      english: 'Hello sir! Tell me, where would you like to go?',
      suggestedUserReplies: [
        'Please go to Dadar station by meter.',
        'One cutting chai and vada pav, please.',
      ],
    },
  },
  'te-IN': {
    fare: {
      nativeScript: 'బంజారా హిల్స్‌కి నూట ఇరవై రూపాయలు అవుతుందండీ, ఎక్కండి.',
      romanized: 'Banjara Hills-ki noota iravai roopaayalu avutundandi, ekkandi.',
      english: 'It will be 120 rupees to Banjara Hills—please hop in.',
      suggestedUserReplies: [
        'Can we make it 100 rupees please?',
        'Okay, let us go to Banjara Hills.',
      ],
    },
    meter: {
      nativeScript: 'సరే అండీ, మీటర్ వేస్తాను, కూర్చోండి.',
      romanized: 'Sare andi, meter vesthaanu, koorchondi.',
      english: 'Sure, I will put the meter on—please have a seat.',
      suggestedUserReplies: [
        'Thank you! Stop near the metro gate.',
        'Please go steadily.',
      ],
    },
    discount: {
      nativeScript: 'సరే అన్నా, వంద రూపాయలు ఇవ్వండి, వెళ్దాం.',
      romanized: 'Sare anna, vanda roopaayalu ivvandi, veldaam.',
      english: 'Alright brother, give 100 rupees and let us go.',
      suggestedUserReplies: [
        'Perfect, thank you!',
        'Can I pay by UPI?',
      ],
    },
    stop: {
      nativeScript: 'సరే అండీ, ఇక్కడే పక్కన ఆపుతాను.',
      romanized: 'Sare andi, ikkade pakkana aaputhaanu.',
      english: 'Sure, I will stop right here on the side.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Here is the UPI payment.',
      ],
    },
    food: {
      nativeScript: 'తప్పకుండా అండీ, వేడి వేడి ఇరానీ చాయ్ ఇప్పుడే ఇస్తాను.',
      romanized: 'Tappakundaa andi, vedi vedi Irani chai ippude isthaanu.',
      english: 'Of course, I will serve hot Irani chai right now.',
      suggestedUserReplies: [
        'Add two Osmania biscuits too, please.',
        'How much is the total?',
      ],
    },
    directions: {
      nativeScript: 'నేరుగా వెళ్లి కుడివైపు తిరగండి, దగ్గరలోనే ఉంది.',
      romanized: 'Nerugaa velli kudivaipu thiragandi, daggaralone undi.',
      english: 'Go straight and turn right—it is close by.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Could you repeat that slowly?',
      ],
    },
    thanks: {
      nativeScript: 'చాలా ధన్యవాదాలండీ, మంచి రోజు కావాలి!',
      romanized: 'Chaala dhanyavaadaalandi, manchi roju kaavaali!',
      english: 'Thank you very much, have a lovely day!',
      suggestedUserReplies: [
        'Thank you, take care!',
        'See you next time!',
      ],
    },
    greeting: {
      nativeScript: 'నమస్కారం అండీ! రండి, ఏం కావాలి?',
      romanized: 'Namaskaaram andi! Randi, yem kaavaali?',
      english: 'Hello! Welcome in, what would you like?',
      suggestedUserReplies: [
        'How much to Banjara Hills?',
        'One Irani chai, please.',
      ],
    },
  },
  'hi-IN': {
    fare: {
      nativeScript: 'मेट्रो स्टेशन तक अस्सी रुपये लगेंगे भैया जी, बैठ जाइए।',
      romanized: 'Metro station tak assi rupaye lagenge bhaiya ji, baith jaaiye.',
      english: 'It will be 80 rupees to the metro station, brother—please hop in.',
      suggestedUserReplies: [
        'Can you make it 60 rupees please?',
        'Okay, please drop me at Gate 2.',
      ],
    },
    meter: {
      nativeScript: 'ठीक है जी, मीटर चालू कर देता हूँ, बैठिए।',
      romanized: 'Theek hai ji, meter chaalu kar detaa hoon, baithiye.',
      english: 'Alright, I will start the meter—please sit down.',
      suggestedUserReplies: [
        'Thank you, please take the main road.',
        'Please stop near Gate 2.',
      ],
    },
    discount: {
      nativeScript: 'चलिए भैया, साठ रुपये दे दीजिए, चलते हैं।',
      romanized: 'Chaliye bhaiya, saath rupaye de dijiye, chalte hain.',
      english: 'Alright brother, pay 60 rupees and let us go.',
      suggestedUserReplies: [
        'Great, thank you! Let us go.',
        'Do you take UPI?',
      ],
    },
    stop: {
      nativeScript: 'जी, यहीं किनारे रोक देता हूँ।',
      romanized: 'Ji, yahin kinaare rok detaa hoon.',
      english: 'Sure, I will pull over right here by the side.',
      suggestedUserReplies: [
        'Thank you very much! Here is the UPI.',
        'Have a good day!',
      ],
    },
    food: {
      nativeScript: 'जी सर, अभी गरमागरम मसाला चाय बना रहा हूँ।',
      romanized: 'Ji sir, abhi garmagaram masala chai banaa rahaa hoon.',
      english: 'Yes sir, I am making hot masala chai right now.',
      suggestedUserReplies: [
        'Less sugar, please.',
        'How much altogether?',
      ],
    },
    directions: {
      nativeScript: 'सीधे जाकर बाएँ मुड़ जाइए, वहीं पास में है।',
      romanized: 'Seedhe jaakar baayen mud jaaiye, wahin paas mein hai.',
      english: 'Go straight and turn left—it is right nearby.',
      suggestedUserReplies: [
        'Thank you! Is it walkable?',
        'Could you say that once more slowly?',
      ],
    },
    thanks: {
      nativeScript: 'बहुत धन्यवाद जी, आपका दिन शुभ हो!',
      romanized: 'Bahut dhanyavaad ji, aapkaa din shubh ho!',
      english: 'Thank you very much, have a wonderful day!',
      suggestedUserReplies: [
        'Thank you too!',
        'Take care!',
      ],
    },
    greeting: {
      nativeScript: 'नमस्ते जी! बताइए, कहाँ चलना है या क्या चाहिए?',
      romanized: 'Namaste ji! Bataaiye, kahaan chalnaa hai yaa kyaa chaahiye?',
      english: 'Hello! Tell me, where are we going or what would you like?',
      suggestedUserReplies: [
        'How much to the metro station?',
        'One masala chai, less sugar please.',
      ],
    },
  },
  'bn-IN': {
    fare: {
      nativeScript: 'পার্ক স্ট্রিট পর্যন্ত একশো টাকা পড়বে দাদা, উঠুন।',
      romanized: 'Park Street porjonto eksho taka porbe dada, uthun.',
      english: 'It will be 100 rupees to Park Street, brother—hop in.',
      suggestedUserReplies: [
        'Can we go by meter please?',
        'Okay, let us go to Park Street.',
      ],
    },
    meter: {
      nativeScript: 'নিশ্চয়ই দাদা, মিটার চালু করে দিচ্ছি।',
      romanized: 'Nishchoyi dada, meter chaalu kore dichhi.',
      english: 'Of course brother, I am starting the meter.',
      suggestedUserReplies: [
        'Thank you! Drop me near the crossing.',
        'Please stop on the left.',
      ],
    },
    discount: {
      nativeScript: 'ঠিক আছে দাদা, আশি টাকা দিন, চলুন।',
      romanized: 'Thik achhe dada, ashi taka din, cholun.',
      english: 'Okay brother, pay 80 rupees and let us go.',
      suggestedUserReplies: [
        'Sounds good, thank you!',
        'Can I pay by UPI?',
      ],
    },
    stop: {
      nativeScript: 'হ্যাঁ দাদা, এইখানেই পাশে দাঁড় করাচ্ছি।',
      romanized: 'Hyaan dada, eikhanei paashe daanr korachhi.',
      english: 'Yes brother, I am pulling over right here.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Have a good day!',
      ],
    },
    food: {
      nativeScript: 'একদম দাদা, এখনই গরম মাটির ভাঁড়ে চা দিচ্ছি।',
      romanized: 'Ekdom dada, ekhoni gorom maatir bhaare cha dichhi.',
      english: 'Right away brother, serving hot clay-cup tea now.',
      suggestedUserReplies: [
        'Less sugar, please.',
        'How much is it?',
      ],
    },
    directions: {
      nativeScript: 'সোজা গিয়ে বাঁদিকে ঘুরুন, ওখানেই আছে।',
      romanized: 'Sojaa giye baandike ghurun, okhanei achhe.',
      english: 'Go straight and turn left—it is right there.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Please repeat that slowly.',
      ],
    },
    thanks: {
      nativeScript: 'অনেক ধন্যবাদ দাদা, ভালো থাকবেন!',
      romanized: 'Onek dhonnobad dada, bhalo thakben!',
      english: 'Thank you very much brother, take care!',
      suggestedUserReplies: [
        'Thank you too!',
        'Have a lovely day!',
      ],
    },
    greeting: {
      nativeScript: 'নমস্কার দাদা! আসুন, কী সাহায্য করতে পারি?',
      romanized: 'Nomoshkar dada! Ashun, ki shaahaajjo korte paari?',
      english: 'Hello brother! Come in, how can I help?',
      suggestedUserReplies: [
        'How much to Park Street?',
        'One clay-cup tea, please.',
      ],
    },
  },
  'ml-IN': {
    fare: {
      nativeScript: 'ഫോർട്ട് കൊച്ചിയിലേക്ക് എൺപത് രൂപയാകും ചേട്ടാ, കയറൂ.',
      romanized: 'Fort Kochi-yilekku enpathu roopayaakum chettaa, kayaroo.',
      english: 'It will be 80 rupees to Fort Kochi, brother—hop in.',
      suggestedUserReplies: [
        'Can you please put the meter on?',
        'Okay, please drop me near the jetty.',
      ],
    },
    meter: {
      nativeScript: 'ശരി ചേട്ടാ, മീറ്റർ ഇടാം, കയറിക്കോ.',
      romanized: 'Shari chettaa, meter idaam, kayarikko.',
      english: 'Sure brother, I will turn on the meter—get in.',
      suggestedUserReplies: [
        'Thank you! Stop near the boat jetty.',
        'Take the quieter lane please.',
      ],
    },
    discount: {
      nativeScript: 'ശരി, എഴുപത് രൂപ തരൂ, പോകാം.',
      romanized: 'Shari, ezhupathu roopa tharoo, pokaam.',
      english: 'Alright, give 70 rupees and let us go.',
      suggestedUserReplies: [
        'Great, thank you!',
        'Is UPI okay?',
      ],
    },
    stop: {
      nativeScript: 'ശരി, ഇവിടെ സൈഡിൽ നിർത്താം.',
      romanized: 'Shari, ivide side-il nirtthaam.',
      english: 'Sure, I will stop right here on the side.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Have a nice day!',
      ],
    },
    food: {
      nativeScript: 'തീർച്ചയായും, ചൂടുള്ള ചായയും പഴംപൊരിയും ഇപ്പോൾ തരാം.',
      romanized: 'Theerchayaayum, choodulla chaayayum pazhamporiyum ippol tharaam.',
      english: 'Certainly, I will bring hot tea and banana fritters now.',
      suggestedUserReplies: [
        'Less sugar in the tea, please.',
        'How much is the total?',
      ],
    },
    directions: {
      nativeScript: 'നേരെ പോയി വലത്തോട്ട് തിരിയൂ, അടുത്തു തന്നെയാണ്.',
      romanized: 'Nere poi valathottu thiriyoo, aduthu thanneyaanu.',
      english: 'Go straight and turn right—it is close by.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Please say that a little slowly.',
      ],
    },
    thanks: {
      nativeScript: 'വളരെ നന്ദി, നല്ലൊരു ദിവസം ആശംസിക്കുന്നു!',
      romanized: 'Valare nandi, nalloru divasam aashamsikkunnu!',
      english: 'Thank you very much, wishing you a lovely day!',
      suggestedUserReplies: [
        'Thank you too!',
        'See you again!',
      ],
    },
    greeting: {
      nativeScript: 'നമസ്കാരം! എന്താ വേണ്ടത് പറയൂ?',
      romanized: 'Namaskaaram! Entha vendathu parayoo?',
      english: 'Hello! Tell me what you need?',
      suggestedUserReplies: [
        'How much to Fort Kochi?',
        'One black tea and banana fritter please.',
      ],
    },
  },
  'gu-IN': {
    fare: {
      nativeScript: 'રિવરફ્રન્ટ સુધી સિત્તેર રૂપિયા થશે ભાઈ, બેસી જાઓ.',
      romanized: 'Riverfront sudhi sitter rupiyaa thashe bhaai, besi jaao.',
      english: 'It will be 70 rupees to the Riverfront, brother—hop in.',
      suggestedUserReplies: [
        'Can you make it 60 rupees please?',
        'Okay, let us go!',
      ],
    },
    meter: {
      nativeScript: 'હા ભાઈ, મીટર ચાલુ કરી દઉં છું, બેસો.',
      romanized: 'Haa bhaai, meter chaalu kari daun chhu, beso.',
      english: 'Yes brother, I am starting the meter—have a seat.',
      suggestedUserReplies: [
        'Thank you! Drop me near the entrance.',
        'Please stop on the left.',
      ],
    },
    discount: {
      nativeScript: 'સારું ભાઈ, સાઠ રૂપિયા આપજો, ચાલો.',
      romanized: 'Saaru bhaai, saath rupiyaa aapjo, chaalo.',
      english: 'Alright brother, pay 60 rupees and let us go.',
      suggestedUserReplies: [
        'Sounds good, thank you!',
        'Do you accept UPI?',
      ],
    },
    stop: {
      nativeScript: 'હા, અહીં જ બાજુમાં ઊભી રાખું છું.',
      romanized: 'Haa, ahin ja baajumaa ubhi raakhu chhu.',
      english: 'Yes, I will pull over right here on the side.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Have a good day!',
      ],
    },
    food: {
      nativeScript: 'ચોક્કસ, ગરમાગરમ ચા અને ફાફડા હમણાં આપું છું.',
      romanized: 'Chokkas, garmagaram cha ane faafdaa hamnaa aapu chhu.',
      english: 'Of course, serving hot tea and fafda right away.',
      suggestedUserReplies: [
        'Extra green chutney please.',
        'How much is the bill?',
      ],
    },
    directions: {
      nativeScript: 'સીધા જઈને ડાબી બાજુ વળજો, ત્યાં જ છે.',
      romanized: 'Seedhaa jaine daabi baaju valjo, tyaa ja che.',
      english: 'Go straight and turn left—it is right there.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Could you repeat that slowly?',
      ],
    },
    thanks: {
      nativeScript: 'ખૂબ ખૂબ આભાર ભાઈ, ફરી આવજો!',
      romanized: 'Khub khub aabhaar bhaai, fari aavjo!',
      english: 'Thank you very much brother, come again!',
      suggestedUserReplies: [
        'Thank you too!',
        'Take care!',
      ],
    },
    greeting: {
      nativeScript: 'નમસ્તે, કેમ છો? બોલો શું કામ હતું?',
      romanized: 'Namaste, kem cho? Bolo shu kaam hatu?',
      english: 'Hello, how are you? Tell me how I can help.',
      suggestedUserReplies: [
        'I am doing great! How much to Riverfront?',
        'One cup of tea and fafda please.',
      ],
    },
  },
  'pa-IN': {
    fare: {
      nativeScript: 'ਸੈਕਟਰ 17 ਦੇ ਸੱਤਰ ਰੁਪਏ ਲੱਗਣਗੇ ਵੀਰ ਜੀ, ਬੈਠ ਜਾਓ।',
      romanized: 'Sector 17 de sattar rupaye lagange veer ji, baith jaao.',
      english: 'It will be 70 rupees to Sector 17, brother—hop in.',
      suggestedUserReplies: [
        'Can you make it 60 rupees please?',
        'Okay, let us go to Sector 17.',
      ],
    },
    meter: {
      nativeScript: 'ਹਾਂਜੀ ਵੀਰ ਜੀ, ਮੀਟਰ ਲਾ ਦਿੰਦਾ ਹਾਂ, ਬੈਠੋ।',
      romanized: 'Haanji veer ji, meter laa dindaa haan, baitho.',
      english: 'Yes brother, I will put the meter on—sit down.',
      suggestedUserReplies: [
        'Thank you! Drop me near the plaza.',
        'Please stop at the corner.',
      ],
    },
    discount: {
      nativeScript: 'ਚਲੋ ਠੀਕ ਹੈ ਜੀ, ਸੱਠ ਰੁਪਏ ਦੇ ਦਿਓ।',
      romanized: 'Chalo theek hai ji, satth rupaye de dio.',
      english: 'Alright, pay 60 rupees and let us go.',
      suggestedUserReplies: [
        'Great, thank you!',
        'Is UPI okay?',
      ],
    },
    stop: {
      nativeScript: 'ਹਾਂਜੀ, ਇੱਥੇ ਹੀ ਸਾਈਡ ਤੇ ਰੋਕ ਦਿੰਦਾ ਹਾਂ।',
      romanized: 'Haanji, itthe hi side te rok dindaa haan.',
      english: 'Yes, I will pull over right here on the side.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Have a good day!',
      ],
    },
    food: {
      nativeScript: 'ਬਿਲਕੁਲ ਜੀ, ਹੁਣੇ ਠੰਢੀ ਮਿੱਠੀ ਲੱਸੀ ਲੈ ਕੇ ਆਇਆ।',
      romanized: 'Bilkul ji, hune thandhi mitthi lassi lai ke aayaa.',
      english: 'Of course, bringing chilled sweet lassi right now.',
      suggestedUserReplies: [
        'Less sweet please.',
        'How much altogether?',
      ],
    },
    directions: {
      nativeScript: 'ਸਿੱਧੇ ਜਾ ਕੇ ਸੱਜੇ ਮੁੜ ਜਾਓ ਜੀ, ਸਾਹਮਣੇ ਹੀ ਹੈ।',
      romanized: 'Siddhe jaa ke sajje mud jaao ji, saahmne hi hai.',
      english: 'Go straight and turn right—it is right in front.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Please repeat slowly.',
      ],
    },
    thanks: {
      nativeScript: 'ਬਹੁਤ ਧੰਨਵਾਦ ਜੀ, ਤੁਹਾਡਾ ਦਿਨ ਚੰਗਾ ਰਹੇ!',
      romanized: 'Bahut dhannvaad ji, tuhaadaa din changaa rahe!',
      english: 'Thank you very much, have a great day!',
      suggestedUserReplies: [
        'Thank you too!',
        'Take care!',
      ],
    },
    greeting: {
      nativeScript: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਜੀ! ਦੱਸੋ ਕੀ ਸੇਵਾ ਕਰੀਏ?',
      romanized: 'Sat sri akaal ji! Dasso ki sevaa kariye?',
      english: 'Greetings! Tell me how I can help you.',
      suggestedUserReplies: [
        'How much to Sector 17?',
        'One sweet lassi please.',
      ],
    },
  },
  'od-IN': {
    fare: {
      nativeScript: 'ଲିଙ୍ଗରାଜ ମନ୍ଦିରକୁ ଅଶୀ ଟଙ୍କା ହେବ ଭାଇ, ବସନ୍ତୁ।',
      romanized: 'Lingaraj mandiraku ashi tankaa heba bhaai, basantu.',
      english: 'It will be 80 rupees to Lingaraj temple, brother—hop in.',
      suggestedUserReplies: [
        'Can you make it 60 rupees please?',
        'Okay, let us go to the temple.',
      ],
    },
    meter: {
      nativeScript: 'ହଁ ଭାଇ, ମିଟର ଲଗାଇ ଦେଉଛି, ବସନ୍ତୁ।',
      romanized: 'Haan bhaai, meter lagaai deuchhi, basantu.',
      english: 'Yes brother, I am starting the meter—please sit.',
      suggestedUserReplies: [
        'Thank you! Drop me at the main gate.',
        'Please stop near the corner.',
      ],
    },
    discount: {
      nativeScript: 'ଠିକ୍ ଅଛି ଭାଇ, ସତୁରି ଟଙ୍କା ଦିଅନ୍ତୁ, ଚାଲନ୍ତୁ।',
      romanized: 'Thik achhi bhaai, saturi tankaa diantu, chaalantu.',
      english: 'Alright brother, give 70 rupees and let us go.',
      suggestedUserReplies: [
        'Great, thank you!',
        'Do you accept UPI?',
      ],
    },
    stop: {
      nativeScript: 'ହଁ, ଏଇଠି ପାଖରେ ଅଟକାଇ ଦେଉଛି।',
      romanized: 'Haan, eithi paakhare atakaai deuchhi.',
      english: 'Yes, I will pull over right here.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Have a good day!',
      ],
    },
    food: {
      nativeScript: 'ନିଶ୍ଚୟ, ଗରମ ଚା ଆଉ ଛେନାପୋଡ଼ ଏବେ ଦେଉଛି।',
      romanized: 'Nishchaya, gorama chaa aau chhenapoda ebe deuchhi.',
      english: 'Certainly, serving hot tea and chhena poda right now.',
      suggestedUserReplies: [
        'Less sugar in the tea, please.',
        'How much is the total?',
      ],
    },
    directions: {
      nativeScript: 'ସିଧା ଯାଇ ଡାହାଣକୁ ବୁଲନ୍ତୁ, ପାଖରେ ହିଁ ଅଛି।',
      romanized: 'Sidhaa jaai daahaanaku bulantu, paakhare hin achhi.',
      english: 'Go straight and turn right—it is right nearby.',
      suggestedUserReplies: [
        'Thank you very much!',
        'Please say that slowly.',
      ],
    },
    thanks: {
      nativeScript: 'ବହୁତ ଧନ୍ୟବାଦ ଭାଇ, ଭଲରେ ରୁହନ୍ତୁ!',
      romanized: 'Bahuta dhanyabaada bhaai, bhalare ruhantu!',
      english: 'Thank you very much brother, take care!',
      suggestedUserReplies: [
        'Thank you too!',
        'Have a nice day!',
      ],
    },
    greeting: {
      nativeScript: 'ନମସ୍କାର ଭାଇ! କୁହନ୍ତୁ, କଣ ସାହାଯ୍ୟ କରିବି?',
      romanized: 'Namaskaar bhaai! Kuhantu, kana saahaajya karibi?',
      english: 'Hello brother! Tell me, how can I help?',
      suggestedUserReplies: [
        'How much to Lingaraj temple?',
        'One cup of tea and chhena poda please.',
      ],
    },
  },
};

const INDIC_REGEX = /[\u0900-\u0D7F]/;

function hasIndic(text: string): boolean {
  return INDIC_REGEX.test(text);
}

function normEq(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function getLanguageSample(code: LanguageCode): LanguageSample {
  return LANGUAGE_SAMPLES[code] ?? LANGUAGE_SAMPLES['kn-IN'];
}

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

function makeMockRequestId(prefix: string): string {
  return `mock_${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function mockBridgeTurn(req: BridgeTurnRequest): BridgeTurnResponse {
  const sample = getLanguageSample(req.languageCode);
  const lower = req.text.toLowerCase();

  const isTransit =
    lower.includes('meter') ||
    lower.includes('auto') ||
    lower.includes('station') ||
    lower.includes('fare') ||
    lower.includes('mylapore') ||
    lower.includes('indiranagar') ||
    lower.includes('go');
  const isFood =
    lower.includes('coffee') ||
    lower.includes('chai') ||
    lower.includes('tea') ||
    lower.includes('dosa') ||
    lower.includes('food');
  const isGreeting =
    lower.includes('hello') || lower.includes('hi') || lower.includes('namask') || lower.includes('vanakkam');

  let nativeScript = sample.politeReplyNative;
  let romanized = sample.politeReplyRomanized;
  let sampleEnglish = sample.politeReplyEnglish;

  if (isTransit) {
    nativeScript = sample.autoNative;
    romanized = sample.autoRomanized;
    sampleEnglish = sample.autoEnglish;
  } else if (isFood) {
    nativeScript = sample.foodNative;
    romanized = sample.foodRomanized;
    sampleEnglish = sample.foodEnglish;
  } else if (isGreeting) {
    nativeScript = sample.greetingNative;
    romanized = sample.greetingRomanized;
    sampleEnglish = sample.greetingEnglish;
  }

  const trimmedReq = req.text.trim();
  let englishMeaning =
    req.speaker === 'user' && trimmedReq && !hasIndic(trimmedReq)
      ? trimmedReq
      : sampleEnglish;

  // Guarantee nativeScript, romanized, and englishMeaning are 3 distinct, non-Indic-for-meaning values
  if (hasIndic(englishMeaning) || normEq(englishMeaning, nativeScript) || normEq(englishMeaning, romanized)) {
    englishMeaning = sampleEnglish;
  }
  if (normEq(englishMeaning, nativeScript) || normEq(englishMeaning, romanized)) {
    englishMeaning = `Polite ${req.languageName} phrase for ${req.city}`;
  }

  const translatedText = req.speaker === 'user' ? nativeScript : englishMeaning;

  return {
    translatedText,
    englishMeaning,
    nativeScript,
    romanized,
    setuIntermediaryNote: sample.culturalTip,
    politenessScore: 88,
    extractedVocab: [
      {
        nativeScript,
        romanized,
        english: englishMeaning,
        culturalNote: sample.culturalTip,
      },
    ],
    extractedCityNotes: [
      {
        title: sample.cityNoteTitle,
        content: sample.cityNoteContent,
        category: isFood ? 'food' : 'transit',
      },
    ],
    requestId: makeMockRequestId('bridge'),
    latencyMs: 42,
    cached: false,
    mocked: true,
    warnings: null,
    guardrailStatus: getGuardrailStatus(req.sessionId),
  };
}

export function mockSimulateStranger(
  req: SimulateStrangerRequest
): SimulateStrangerResponse {
  const sample = getLanguageSample(req.languageCode);
  const replies = LOCAL_STRANGER_REPLIES[req.languageCode] ?? LOCAL_STRANGER_REPLIES['kn-IN'];
  const lower = req.userMessageEnglish.toLowerCase();

  let chosen: LocalReplyTemplate;
  let noteCategory: 'food' | 'transit' | 'place' | 'etiquette' = 'etiquette';

  if (
    lower.includes('coffee') ||
    lower.includes('chai') ||
    lower.includes('tea') ||
    lower.includes('sugar') ||
    lower.includes('food') ||
    lower.includes('dosa') ||
    lower.includes('pongal') ||
    lower.includes('vadai') ||
    lower.includes('vada') ||
    lower.includes('sambar') ||
    lower.includes('lassi') ||
    lower.includes('biscuit') ||
    lower.includes('khaman')
  ) {
    chosen = replies.food;
    noteCategory = 'food';
  } else if (
    lower.includes('meter')
  ) {
    chosen = replies.meter;
    noteCategory = 'transit';
  } else if (
    lower.includes('reduce') ||
    lower.includes('less') ||
    lower.includes('discount') ||
    lower.includes('cheap') ||
    /\b(60|70|80|90|100|110)\b/.test(lower)
  ) {
    chosen = replies.discount;
    noteCategory = 'transit';
  } else if (
    lower.includes('stop') ||
    lower.includes('drop') ||
    lower.includes('pull over') ||
    lower.includes('right here') ||
    lower.includes('corner') ||
    lower.includes('gate')
  ) {
    chosen = replies.stop;
    noteCategory = 'transit';
  } else if (
    lower.includes('where') ||
    lower.includes('way') ||
    lower.includes('direction') ||
    lower.includes('left') ||
    lower.includes('right') ||
    lower.includes('near') ||
    lower.includes('far') ||
    lower.includes('walk')
  ) {
    chosen = replies.directions;
    noteCategory = 'place';
  } else if (
    lower.includes('how much') ||
    lower.includes('fare') ||
    lower.includes('price') ||
    lower.includes('cost') ||
    lower.includes('rupee') ||
    lower.includes('auto') ||
    lower.includes('taxi') ||
    lower.includes('mylapore') ||
    lower.includes('indiranagar') ||
    lower.includes('dadar') ||
    lower.includes('station')
  ) {
    chosen = replies.fare;
    noteCategory = 'transit';
  } else if (
    lower.includes('thank') ||
    lower.includes('upi') ||
    lower.includes('pay') ||
    lower.includes('change') ||
    lower.includes('bye')
  ) {
    chosen = replies.thanks;
    noteCategory = 'etiquette';
  } else {
    chosen = replies.greeting;
    noteCategory = 'etiquette';
  }

  return {
    localNativeScript: chosen.nativeScript,
    localRomanized: chosen.romanized,
    englishMeaning: chosen.english,
    setuCulturalNote: sample.culturalTip,
    extractedVocab: [
      {
        nativeScript: chosen.nativeScript,
        romanized: chosen.romanized,
        english: chosen.english,
        culturalNote: sample.culturalTip,
      },
    ],
    extractedCityNotes: [
      {
        title: sample.cityNoteTitle,
        content: sample.cityNoteContent,
        category: noteCategory,
      },
    ],
    suggestedUserReplies: chosen.suggestedUserReplies ?? [
      'Thank you! Could you please say that once more slowly?',
      'That works for me—here is the UPI payment.',
    ],
    requestId: makeMockRequestId('sim'),
    latencyMs: 38,
    cached: false,
    mocked: true,
    warnings: null,
    guardrailStatus: getGuardrailStatus(req.sessionId),
  };
}

export function mockTts(req: TtsRequest, cached = false): TtsResponse {
  const slow = (req.pace ?? 1.0) < 0.9;
  const audioBase64 = generateMockWavBase64(req.text, slow);
  const modelLabel =
    req.mode === 'expressive' ? getExpressiveTtsPublicLabel() : 'Bulbul v4 Flash';

  return {
    audioBase64,
    mimeType: 'audio/wav',
    cached,
    mocked: true,
    modelLabel,
    requestId: makeMockRequestId('tts'),
    latencyMs: 18,
    warnings: null,
    guardrailStatus: getGuardrailStatus(req.sessionId),
  };
}

export function mockStt(languageCode: LanguageCode | string, sessionId?: string): SttResponse {
  const code = (languageCode in LANGUAGE_SAMPLES ? languageCode : 'kn-IN') as LanguageCode;
  const sample = getLanguageSample(code);

  return {
    transcript: `${sample.greetingNative} (${sample.greetingRomanized})`,
    languageCode: code,
    cached: false,
    mocked: true,
    requestId: makeMockRequestId('stt'),
    latencyMs: 35,
    warnings: null,
    guardrailStatus: getGuardrailStatus(sessionId),
  };
}

export function mockPrepPack(req: PrepPackRequest, cached = false): PrepPackResponse {
  const sample = getLanguageSample(req.languageCode);

  return {
    phrases: [
      {
        category: req.category,
        english: sample.greetingEnglish,
        nativeScript: sample.greetingNative,
        romanized: sample.greetingRomanized,
        culturalTip: sample.culturalTip,
      },
      {
        category: 'polite',
        english: sample.politeReplyEnglish,
        nativeScript: sample.politeReplyNative,
        romanized: sample.politeReplyRomanized,
        culturalTip: `Locals in ${req.city} appreciate a warm smile with polite endings.`,
      },
      {
        category: 'transit',
        english: sample.autoEnglish,
        nativeScript: sample.autoNative,
        romanized: sample.autoRomanized,
        culturalTip: sample.cityNoteContent,
      },
      {
        category: 'food',
        english: sample.foodEnglish,
        nativeScript: sample.foodNative,
        romanized: sample.foodRomanized,
        culturalTip: `Great for ordering quickly at a neighborhood stall in ${req.city}.`,
      },
    ],
    cached,
    mocked: true,
    requestId: makeMockRequestId('prep'),
    latencyMs: 32,
    warnings: null,
    guardrailStatus: getGuardrailStatus(req.sessionId),
  };
}

function tokenOverlapScore(target: string, spoken: string): number {
  const clean = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);

  const targetTokens = clean(target);
  const spokenTokens = new Set(clean(spoken));
  if (targetTokens.length === 0 || spokenTokens.size === 0) return 0.35;

  let hits = 0;
  for (const t of targetTokens) {
    if (spokenTokens.has(t)) hits += 1;
  }
  const ratio = hits / targetTokens.length;
  return Math.max(0.32, Math.min(0.96, 0.35 + ratio * 0.61));
}

export function mockPracticeEval(req: PracticeEvalRequest): PracticeEvalResponse {
  const combinedTarget = `${req.targetNative} ${req.targetRomanized} ${req.targetEnglish}`;
  const masteryProbability = Number(
    tokenOverlapScore(combinedTarget, req.spokenTranscript).toFixed(2)
  );
  const politenessProbability = Number(
    Math.min(0.95, Math.max(0.55, masteryProbability + 0.08)).toFixed(2)
  );

  let verdict: PracticeVerdict = 'keep_practicing';
  if (masteryProbability >= 0.78) {
    verdict = 'mastered';
  } else if (masteryProbability >= 0.52) {
    verdict = 'close';
  }

  const feedbackTip =
    verdict === 'mastered'
      ? `Crisp and natural! Your ${req.languageName} cadence sounds confident for ${req.city}.`
      : verdict === 'close'
        ? `Good attempt! Play the slow audio once and lean into the stressed syllables in "${req.targetRomanized}".`
        : `Keep practicing! Listen slowly first, then echo "${req.targetRomanized}" phrase by phrase.`;

  return {
    masteryProbability,
    politenessProbability,
    verdict,
    feedbackTip,
    naturalAlternative: req.targetNative,
    requestId: makeMockRequestId('prism'),
    latencyMs: 28,
    cached: false,
    mocked: true,
    warnings: null,
    guardrailStatus: getGuardrailStatus(req.sessionId),
  };
}

interface MockSignTemplate {
  documentType: SignDocumentType;
  headlineEnglish: string;
  navigationTip: string;
  rawExtractedText: string;
  items: SignScanResponse['items'];
  suggestedCityNote: NonNullable<SignScanResponse['suggestedCityNote']>;
}

const MOCK_SIGN_SCANS: Record<LanguageCode, MockSignTemplate> = {
  'kn-IN': {
    documentType: 'menu',
    headlineEnglish: 'Darshini breakfast board: Masala Dosa ₹60, Idli-Vada ₹45, Filter Coffee ₹20 — pay at token counter first.',
    navigationTip: 'Pay at the cash desk first and hand the printed token to the tiffin counter; say "By-two coffee" to split one cup.',
    rawExtractedText: 'ಮಸಾಲೆ ದೋಸೆ ₹60\nಇಡ್ಲಿ ವಡೆ ₹45\nಫಿಲ್ಟರ್ ಕಾಫಿ ₹20\nಮೊದಲು ಟೋಕನ್ ತೆಗೆದುಕೊಳ್ಳಿ',
    items: [
      { english: 'Masala Dosa (₹60)', romanized: 'Masaale Dose', nativeScript: 'ಮಸಾಲೆ ದೋಸೆ', note: 'Crispy spiced potato crepe' },
      { english: 'Idli Vada (₹45)', romanized: 'Idli Vade', nativeScript: 'ಇಡ್ಲಿ ವಡೆ', note: 'Steamed rice cake + crisp lentil donut' },
      { english: 'Filter Coffee (₹20)', romanized: 'Filter Kaafi', nativeScript: 'ಫಿಲ್ಟರ್ ಕಾಫಿ', note: 'Ask for "Sakkare kammi" for less sugar' },
      { english: 'Take a token first', romanized: 'Modalu token tegedukolli', nativeScript: 'ಮೊದಲು ಟೋಕನ್ ತೆಗೆದುಕೊಳ್ಳಿ', note: 'Self-service counter rule' },
    ],
    suggestedCityNote: {
      title: 'Darshini token-first ordering',
      content: 'At Bengaluru standing darshinis, pay at the cash counter first ("Modalu token tegedukolli"), then hand the slip to the kitchen window.',
      category: 'food',
    },
  },
  'ta-IN': {
    documentType: 'transit',
    headlineEnglish: 'MTC Bus Board: Route 21G to Mylapore Tank via Luz Corner — board from the rear door.',
    navigationTip: 'Tell the conductor "Mylapore Tank onnu" (one ticket to Mylapore Tank) and keep small change handy.',
    rawExtractedText: 'வழி 21G · மயிலாப்பூர் குளம்\nலஸ் கார்னர் வழியாக\nபின்புறம் ஏறவும்',
    items: [
      { english: 'Mylapore Temple Tank', romanized: 'Mylapore Kulam', nativeScript: 'மயிலாப்பூர் குளம்', note: 'Final stop on route 21G' },
      { english: 'Via Luz Corner', romanized: 'Luz Corner vazhiyaaga', nativeScript: 'லஸ் கார்னர் வழியாக', note: 'Major junction stop' },
      { english: 'Board from the rear door', romanized: 'Pinpuram eravum', nativeScript: 'பின்புறம் ஏறவும்', note: 'Standard MTC boarding rule' },
    ],
    suggestedCityNote: {
      title: 'MTC bus boarding & stop callout',
      content: 'Board Chennai MTC buses from the rear door ("Pinpuram eravum") and tell the conductor your destination plus "onnu" (one).',
      category: 'transit',
    },
  },
  'mr-IN': {
    documentType: 'menu',
    headlineEnglish: 'Street snack counter: Vada Pav ₹20, Cutting Chai ₹15, Kanda Poha ₹30 — fresh batch every 10 minutes.',
    navigationTip: 'Ask for "Ek vada pav, tikhat kam" if you want mild chilli chutney, and pay right at the stall.',
    rawExtractedText: 'वडा पाव ₹20\nकटिंग चहा ₹15\nकांदा पोहे ₹30\nगरमागरम तयार आहे',
    items: [
      { english: 'Vada Pav (₹20)', romanized: 'Vada Pav', nativeScript: 'वडा पाव', note: 'Spiced potato fritter in soft bun' },
      { english: 'Cutting Chai (₹15)', romanized: 'Cutting Chaha', nativeScript: 'कटिंग चहा', note: 'Half-glass strong spiced tea' },
      { english: 'Onion Poha (₹30)', romanized: 'Kanda Pohe', nativeScript: 'कांदा पोहे', note: 'Light morning flattened-rice snack' },
    ],
    suggestedCityNote: {
      title: 'Mumbai street stall snack prices',
      content: 'Classic quick bites near railway stations: Vada Pav (~₹20), Cutting Chaha (~₹15), and Kanda Pohe (~₹30).',
      category: 'food',
    },
  },
  'te-IN': {
    documentType: 'menu',
    headlineEnglish: 'Irani Cafe Board: Irani Chai ₹25, Osmania Biscuit ₹10, Bun Maska ₹35.',
    navigationTip: 'Order directly from the marble-top table or cash counter; say "Chai oka cup ivvandi" politely.',
    rawExtractedText: 'ఇరానీ చాయ్ ₹25\nఉస్మానియా బిస్కెట్ ₹10\nబన్ మస్కా ₹35',
    items: [
      { english: 'Irani Chai (₹25)', romanized: 'Irani Chai', nativeScript: 'ఇరానీ చాయ్', note: 'Rich slow-reduced milk tea' },
      { english: 'Osmania Biscuit (₹10)', romanized: 'Osmania Bisket', nativeScript: 'ఉస్మానియా బిస్కెట్', note: 'Sweet-salty tea biscuit' },
      { english: 'Bun Maska (₹35)', romanized: 'Bun Maska', nativeScript: 'బన్ మస్కా', note: 'Soft buttered sweet bun' },
    ],
    suggestedCityNote: {
      title: 'Hyderabad Irani cafe pairing',
      content: 'Pair Irani Chai with crisp Osmania biscuits at heritage cafes around Charminar and Abids.',
      category: 'food',
    },
  },
  'hi-IN': {
    documentType: 'transit',
    headlineEnglish: 'Metro & Auto Stand Notice: Exit Gate 2 for Chandni Chowk Market; prepaid auto booth on the left.',
    navigationTip: 'Use the prepaid booth ("Prepaid auto") near Gate 2 so the fare is fixed before boarding.',
    rawExtractedText: 'गेट 2 · चाँदनी चौक बाज़ार\nप्रीपेड ऑटो बूथ बाईं ओर\nकृपया कतार में चलें',
    items: [
      { english: 'Gate 2: Chandni Chowk Market', romanized: 'Gate do · Chandni Chowk Bazaar', nativeScript: 'गेट 2 · चाँदनी चौक बाज़ार', note: 'Closest market exit' },
      { english: 'Prepaid auto booth on the left', romanized: 'Prepaid auto booth baayin or', nativeScript: 'प्रीपेड ऑटो बूथ बाईं ओर', note: 'Fixed-fare receipt counter' },
      { english: 'Please walk in queue', romanized: 'Kripya kataar mein chalein', nativeScript: 'कृपया कतार में चलें', note: 'Station exit guidance' },
    ],
    suggestedCityNote: {
      title: 'Chandni Chowk Metro Gate 2 exit',
      content: 'Exit via Gate 2 for Chandni Chowk Bazaar and look left for the fixed-fare prepaid auto booth.',
      category: 'transit',
    },
  },
  'bn-IN': {
    documentType: 'signboard',
    headlineEnglish: 'College Street Book Alley & Tea Stall: Fresh clay-cup tea ₹15, Books Lane straight ahead.',
    navigationTip: 'Say "Dada, ek cup bhaar-er cha din" for hot tea served in a traditional earthen clay cup.',
    rawExtractedText: 'কলেজ স্ট্রিট বইপাড়া\nভাঁড়ের চা ₹15\nসোজা এগিয়ে যান',
    items: [
      { english: 'College Street Book Quarter', romanized: 'College Street Boipara', nativeScript: 'কলেজ স্ট্রিট বইপাড়া', note: 'Famous street book stalls' },
      { english: 'Clay-cup tea (₹15)', romanized: 'Bhaar-er cha', nativeScript: 'ভাঁড়ের চা', note: 'Traditional Kolkata earthen cup' },
      { english: 'Go straight ahead', romanized: 'Soja egiye jaan', nativeScript: 'সোজা এগিয়ে যান', note: 'Walking direction' },
    ],
    suggestedCityNote: {
      title: 'Boipara & Bhaar-er Cha on College Street',
      content: 'Look for "Boipara" signs around College Street and ask for "Bhaar-er cha" to get tea in a traditional clay cup.',
      category: 'place',
    },
  },
  'ml-IN': {
    documentType: 'transit',
    headlineEnglish: 'Water Metro / Ferry Jetty Board: Fort Kochi Boat every 20 minutes — Ticket Counter ₹6.',
    navigationTip: 'Buy the paper ticket at the jetty window before lining up; say "Fort Kochi oru ticket".',
    rawExtractedText: 'ഫോർട്ട് കൊച്ചി ബോട്ട് ജെട്ടി\nടിക്കറ്റ് നിരക്ക് ₹6\nഓരോ 20 മിനിറ്റിലും ബോട്ട്',
    items: [
      { english: 'Fort Kochi Boat Jetty', romanized: 'Fort Kochi Boat Jetty', nativeScript: 'ഫോർട്ട് കൊച്ചി ബോട്ട് ജെട്ടി', note: 'Public ferry pier' },
      { english: 'Ticket fare ₹6', romanized: 'Tikkat nirakku aaru roopa', nativeScript: 'ടിക്കറ്റ് നിരക്ക് ₹6', note: 'Keep coins or small notes' },
      { english: 'Boat every 20 minutes', romanized: 'Oro irupathu minittilum boat', nativeScript: 'ഓരോ 20 മിനിറ്റിലും ബോട്ട്', note: 'Frequent crossings' },
    ],
    suggestedCityNote: {
      title: 'Kochi public ferry jetty timing',
      content: 'Fort Kochi ferries run roughly every 20 minutes for a nominal ticket bought right at the jetty counter.',
      category: 'transit',
    },
  },
  'gu-IN': {
    documentType: 'menu',
    headlineEnglish: 'Farsan Shop Rate Board: Nylon Khaman ₹60 (250g), Fafda-Jalebi ₹90, Masala Chaas ₹20.',
    navigationTip: 'Order farsan by weight ("So gram" = 100g, "Adhi so gram" = 250g) and ask for fresh green chutney.',
    rawExtractedText: 'નાયલોન ખમણ ₹60 (250 ગ્રામ)\nફાફડા જલેબી ₹90\nમસાલા છાશ ₹20',
    items: [
      { english: 'Nylon Khaman — 250g (₹60)', romanized: 'Nylon Khaman', nativeScript: 'નાયલોન ખમણ', note: 'Soft steamed gram-flour snack' },
      { english: 'Fafda & Jalebi (₹90)', romanized: 'Fafda Jalebi', nativeScript: 'ફાફડા જલેબી', note: 'Classic sweet-and-savoury breakfast' },
      { english: 'Spiced Buttermilk (₹20)', romanized: 'Masaala Chhaash', nativeScript: 'મસાલા છાશ', note: 'Cooling accompaniment' },
    ],
    suggestedCityNote: {
      title: 'Ordering Ahmedabad farsan by weight',
      content: 'Farsan rate boards quote per 250g or 500g; ask for "So gram" (100g) if you want a quick tasting portion.',
      category: 'food',
    },
  },
  'pa-IN': {
    documentType: 'signboard',
    headlineEnglish: 'Heritage Street & Dhaba Board: Darbar Sahib 300m ahead; Amritsari Kulcha ₹80, Sweet Lassi ₹50.',
    navigationTip: 'Headphones/shoes go at the free Joda Ghar counter before entering Darbar Sahib; cover your head with a scarf.',
    rawExtractedText: 'ਦਰਬਾਰ ਸਾਹਿਬ 300 ਮੀਟਰ ਅੱਗੇ\nਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚਾ ₹80\nਮਿੱਠੀ ਲੱਸੀ ₹50',
    items: [
      { english: 'Darbar Sahib 300m ahead', romanized: 'Darbar Sahib tin sau meter agge', nativeScript: 'ਦਰਬਾਰ ਸਾਹਿਬ 300 ਮੀਟਰ ਅੱਗੇ', note: 'Pedestrian Heritage Street' },
      { english: 'Amritsari Kulcha (₹80)', romanized: 'Amritsari Kulcha', nativeScript: 'ਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚਾ', note: 'Served with spiced chole & chutney' },
      { english: 'Sweet Lassi (₹50)', romanized: 'Mitthi Lassi', nativeScript: 'ਮਿੱਠੀ ਲੱਸੀ', note: 'Thick clay-cup buttermilk' },
    ],
    suggestedCityNote: {
      title: 'Darbar Sahib Heritage Street walk',
      content: 'Follow signs for "Darbar Sahib" down pedestrian Heritage Street; keep a head-covering scarf handy for entry.',
      category: 'place',
    },
  },
  'od-IN': {
    documentType: 'signboard',
    headlineEnglish: 'Old Town Sign & Cart Board: Lingaraj Temple East Gate ahead; Dahibara Aloodum ₹40 per plate.',
    navigationTip: 'Leave footwear at the East Gate stand before temple entry and ask the cart vendor for "tike kam raga" (less spicy).',
    rawExtractedText: 'ଲିଙ୍ଗରାଜ ମନ୍ଦିର ପୂର୍ବ ଦ୍ୱାର\nଦହିବରା ଆଳୁଦମ ₹40\nଏକାମ୍ର କ୍ଷେତ୍ର',
    items: [
      { english: 'Lingaraj Temple East Gate', romanized: 'Lingaraj Mandira Purba Dwaara', nativeScript: 'ଲିଙ୍ଗରାଜ ମନ୍ଦିର ପୂର୍ବ ଦ୍ୱାର', note: 'Main visitor entrance' },
      { english: 'Dahibara Aloodum (₹40)', romanized: 'Dahibara Aloodum', nativeScript: 'ଦହିବରା ଆଳୁଦମ', note: 'Signature Bhubaneswar street breakfast' },
      { english: 'Ekamra Heritage Zone', romanized: 'Ekamra Kshetra', nativeScript: 'ଏକାମ୍ର କ୍ଷେତ୍ର', note: 'Old Town temple quarter' },
    ],
    suggestedCityNote: {
      title: 'Lingaraj Temple East Gate & Ekamra Kshetra',
      content: 'Look for "Purba Dwaara" (East Gate) signage in Old Town (Ekamra Kshetra), with morning dahibara carts right outside.',
      category: 'place',
    },
  },
};

export function mockScanDocument(input: {
  city: string;
  languageName: string;
  languageCode: LanguageCode;
  sessionId?: string;
}): SignScanResponse {
  const tpl = MOCK_SIGN_SCANS[input.languageCode] ?? MOCK_SIGN_SCANS['kn-IN'];
  const jobId = makeMockRequestId('docai');
  return {
    documentType: tpl.documentType,
    headlineEnglish: tpl.headlineEnglish,
    navigationTip: tpl.navigationTip,
    rawExtractedText: tpl.rawExtractedText,
    items: tpl.items,
    suggestedCityNote: tpl.suggestedCityNote,
    pageCount: 1,
    blockCount: tpl.items.length,
    jobId,
    requestId: jobId,
    latencyMs: 65,
    cached: false,
    mocked: true,
    warnings: null,
    guardrailStatus: getGuardrailStatus(input.sessionId),
  };
}
