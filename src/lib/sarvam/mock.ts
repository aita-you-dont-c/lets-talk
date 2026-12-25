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

  let nativeScript = sample.politeReplyNative;
  let romanized = sample.politeReplyRomanized;
  let translatedText =
    req.speaker === 'user' ? sample.politeReplyNative : sample.politeReplyEnglish;

  if (lower.includes('meter') || lower.includes('auto') || lower.includes('station') || lower.includes('go')) {
    nativeScript = sample.autoNative;
    romanized = sample.autoRomanized;
    translatedText = req.speaker === 'user' ? sample.autoNative : sample.autoEnglish;
  } else if (lower.includes('coffee') || lower.includes('chai') || lower.includes('tea') || lower.includes('food')) {
    nativeScript = sample.foodNative;
    romanized = sample.foodRomanized;
    translatedText = req.speaker === 'user' ? sample.foodNative : sample.foodEnglish;
  } else if (lower.includes('hello') || lower.includes('hi') || lower.includes('namask')) {
    nativeScript = sample.greetingNative;
    romanized = sample.greetingRomanized;
    translatedText = req.speaker === 'user' ? sample.greetingNative : sample.greetingEnglish;
  }

  const englishMeaning =
    lower.includes('meter') || lower.includes('auto')
      ? sample.autoEnglish
      : lower.includes('coffee') || lower.includes('chai')
        ? sample.foodEnglish
        : lower.includes('hello') || lower.includes('hi')
          ? sample.greetingEnglish
          : req.speaker === 'user'
            ? req.text
            : sample.politeReplyEnglish;

  return {
    translatedText,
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
        category: lower.includes('coffee') || lower.includes('chai') ? 'food' : 'transit',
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
  const lower = req.userMessageEnglish.toLowerCase();

  const isFood = lower.includes('coffee') || lower.includes('chai') || lower.includes('sugar') || lower.includes('food');
  const isPrice = lower.includes('much') || lower.includes('meter') || lower.includes('price') || lower.includes('auto');

  const localNativeScript = isFood
    ? sample.foodNative
    : isPrice
      ? sample.autoNative
      : sample.greetingNative;
  const localRomanized = isFood
    ? sample.foodRomanized
    : isPrice
      ? sample.autoRomanized
      : sample.greetingRomanized;
  const englishMeaning = isFood
    ? `Sure! ${sample.foodEnglish}`
    : isPrice
      ? `Yes, hop in—${sample.autoEnglish}`
      : `${sample.greetingEnglish} How can I help you today?`;

  return {
    localNativeScript,
    localRomanized,
    englishMeaning,
    setuCulturalNote: sample.culturalTip,
    extractedVocab: [
      {
        nativeScript: localNativeScript,
        romanized: localRomanized,
        english: englishMeaning,
        culturalNote: sample.culturalTip,
      },
    ],
    extractedCityNotes: [
      {
        title: sample.cityNoteTitle,
        content: sample.cityNoteContent,
        category: isFood ? 'food' : 'etiquette',
      },
    ],
    suggestedUserReplies: [
      'Thank you! Could you please say that once more slowly?',
      'That works for me—here is the UPI payment.',
    ],
    requestId: makeMockRequestId('sim'),
    latencyMs: 38,
    mocked: true,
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
    mocked: true,
    guardrailStatus: getGuardrailStatus(req.sessionId),
  };
}
