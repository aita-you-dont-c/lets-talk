import type {
  CityNote,
  CityPreset,
  Diary,
  Encounter,
  LanguageCode,
  PrepPhrase,
  VocabItem,
} from '@/types';

const DEFAULT_SPEAKER_VOICE = 'shubh_enhi_ads';

export const CITY_PRESETS: CityPreset[] = [
  {
    id: 'bengaluru-kn',
    city: 'Bengaluru',
    stateRegion: 'Karnataka',
    languageName: 'Kannada',
    languageCode: 'kn-IN',
    scriptName: 'Kannada',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Filter coffee mornings, tree-lined lanes & auto-meter banter',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Good day (respectful)',
        nativeScript: 'ನಮಸ್ಕಾರ',
        romanized: 'Namaskara',
        culturalTip: 'Warm, respectful greeting for shopkeepers, auto drivers, and neighbours alike.',
      },
      {
        category: 'polite',
        english: 'Please reduce the fare a little',
        nativeScript: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ',
        romanized: 'Swalpa kadime maadi',
        culturalTip: '"Swalpa" (a little) + "maadi" (respectful please) keeps negotiations friendly.',
      },
      {
        category: 'numbers',
        english: 'One hundred rupees',
        nativeScript: 'ನೂರು ರೂಪಾಯಿ',
        romanized: 'Nooru roopayi',
        culturalTip: 'Useful for auto fares, tender coconuts, and fresh produce.',
      },
      {
        category: 'transit',
        english: 'Please stop right here',
        nativeScript: 'ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ',
        romanized: 'Illi nillisi',
        culturalTip: 'Say clearly 20 metres before your corner so your driver can pull over safely.',
      },
      {
        category: 'food',
        english: 'Please give one filter coffee',
        nativeScript: 'ಒಂದು ಫಿಲ್ಟರ್ ಕಾಫಿ ಕೊಡಿ',
        romanized: 'Ondu filter coffee kodi',
        culturalTip: 'At a Darshini counter, pay for a token first and hand it over with this phrase.',
      },
      {
        category: 'etiquette',
        english: 'Thank you very much',
        nativeScript: 'ತುಂಬಾ ಧನ್ಯವಾದಗಳು',
        romanized: 'Tumba dhanyavaadagalu',
        culturalTip: 'Adding "Tumba" makes your thanks feel heartfelt; a smile goes even further.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Auto meter & Indiranagar etiquette',
        content:
          'Starting with "Namaskara" and asking "Meter haakthira?" (Will you put the meter?) gently sets a respectful tone. Peak-hour rides near Indiranagar 100ft Road often add ₹20–₹30 over meter—agree before hopping in.',
        category: 'transit',
      },
      {
        title: 'Darshini standing filter coffee culture',
        content:
          'Neighbourhood Darshinis serve steaming steel-tumbler filter coffee and crispy masala dosa at standing counters. Buy a token at the cash desk first, then pass it to the brew counter.',
        category: 'food',
      },
    ],
    simulatedScenarios: [
      {
        id: 'blr-auto-indiranagar',
        title: 'Auto Ride to Indiranagar',
        locationLabel: 'MG Road Auto Stand',
        localRole: 'Auto-rickshaw driver',
        openingLocalNative: 'ಇಂದಿರಾನಗರ ನೂರು ಅಡಿ ರೋಡ್‌ಗೆ ನೂರೈವತ್ತು ರೂಪಾಯಿ ಆಗುತ್ತೆ ಸರ್.',
        openingLocalRomanized: 'Indiranagar nooru adi road-ge nooraivattu roopayi aagutte sir.',
        openingEnglish: 'It will be 150 rupees to Indiranagar 100 Feet Road, sir.',
        suggestedUserReplies: [
          'Hello, can you please put the meter?',
          'Please reduce it a little, is 110 rupees okay?',
          'Okay, please drop me near the Metro station.',
        ],
      },
      {
        id: 'blr-darshini-breakfast',
        title: 'Darshini Coffee & Dosa',
        locationLabel: 'Malleswaram Corner Darshini',
        localRole: 'Counter server',
        openingLocalNative: 'ಬನ್ನಿ ಸಾರ್, ಏನು ಬೇಕು? ಕಾಫಿ ಅಥವಾ ಮಸಾಲೆ ದೋಸೆ?',
        openingLocalRomanized: 'Banni sir, yenu beku? Coffee athava masaale dose?',
        openingEnglish: 'Come sir, what would you like? Coffee or masala dosa?',
        suggestedUserReplies: [
          'Please give me one masala dosa and one filter coffee.',
          'Less sugar in the coffee, please.',
          'How much is the total?',
        ],
      },
    ],
  },
  {
    id: 'chennai-ta',
    city: 'Chennai',
    stateRegion: 'Tamil Nadu',
    languageName: 'Tamil',
    languageCode: 'ta-IN',
    scriptName: 'Tamil',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Marina breezes, Mylapore temple streets & warm "Vanakkam"',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Respectful greeting',
        nativeScript: 'வணக்கம்',
        romanized: 'Vanakkam',
        culturalTip: 'Universal polite greeting across Chennai—appreciated immediately by locals.',
      },
      {
        category: 'polite',
        english: 'Please speak a little slowly',
        nativeScript: 'கொஞ்சம் மெதுவா பேசுங்க',
        romanized: 'Konjam medhuva pesunga',
        culturalTip: '"Konjam" (a little) softens any request politely.',
      },
      {
        category: 'numbers',
        english: 'Fifty rupees',
        nativeScript: 'ஐம்பது ரூபாய்',
        romanized: 'Aimbadhu roobaai',
        culturalTip: 'Useful at flower stalls, bus conductors, and tea kadai counters.',
      },
      {
        category: 'transit',
        english: 'How much to Mylapore?',
        nativeScript: 'மயிலாப்பூருக்கு எவ்வளவு?',
        romanized: 'Mylapore-ukku evvalavu?',
        culturalTip: 'Confirm auto fares upfront before stepping in.',
      },
      {
        category: 'food',
        english: 'One strong degree coffee, please',
        nativeScript: 'ஒரு ஸ்ட்ராங் டிகிரி காபி கொடுங்க',
        romanized: 'Oru strong degree coffee kodunga',
        culturalTip: 'Chennai filter coffee uses rich farm milk—locals love it frothy and hot.',
      },
      {
        category: 'etiquette',
        english: 'Thank you very much',
        nativeScript: 'ரொம்ப நன்றி',
        romanized: 'Romba nandri',
        culturalTip: 'Adding "Romba" conveys sincere warmth.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Mylapore morning walks & flower markets',
        content:
          'Around Kapaleeshwarar Temple between 6:30–8:30 AM, jasmine garlands are sold by the muzham (arm-length). Saying "Konjam kooda vekkunga" often earns a friendly extra sprig.',
        category: 'place',
      },
      {
        title: 'Respectful suffixes in Tamil',
        content:
          'Ending verbs with "-nga" (kodunga, vaanga, ponga) turns commands into polite requests—crucial when addressing elders and drivers.',
        category: 'etiquette',
      },
    ],
    simulatedScenarios: [
      {
        id: 'che-mylapore-auto',
        title: 'Auto to Kapaleeshwarar Temple',
        locationLabel: 'Luz Corner, Mylapore',
        localRole: 'Auto driver',
        openingLocalNative: 'வணக்கம் சார், எங்க போகணும்? கோயில் வாசலுக்கா?',
        openingLocalRomanized: 'Vanakkam sir, enga poganum? Koyil vaasalukkaa?',
        openingEnglish: 'Hello sir, where do you need to go? To the temple entrance?',
        suggestedUserReplies: [
          'Yes, near the temple tank please. How much?',
          'Can you reduce it slightly to 80 rupees?',
          'Please stop at the corner ahead.',
        ],
      },
      {
        id: 'che-sangeetha-tiffin',
        title: 'Evening Tiffin & Filter Coffee',
        locationLabel: 'T. Nagar Tiffin Hall',
        localRole: 'Waiter',
        openingLocalNative: 'வாங்க சார்! சுடச்சுட பொங்கல், வடை இருக்கு. என்ன கொண்டு வரட்டும்?',
        openingLocalRomanized: 'Vaanga sir! Sudachuda pongal, vadai irukku. Enna kondu varattum?',
        openingEnglish: 'Welcome sir! Hot pongal and vadai are ready. What shall I bring?',
        suggestedUserReplies: [
          'One pongal, one medu vadai, and filter coffee please.',
          'Can I get extra sambar on the side?',
          'Thank you, it was delicious!',
        ],
      },
    ],
  },
  {
    id: 'mumbai-mr',
    city: 'Mumbai',
    stateRegion: 'Maharashtra',
    languageName: 'Marathi',
    languageCode: 'mr-IN',
    scriptName: 'Devanagari',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Kaali-peeli meters, cutting chai & fast-paced warmth',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Greetings',
        nativeScript: 'नमस्कार',
        romanized: 'Namaskar',
        culturalTip: 'Polite and respectful greeting across Mumbai offices, shops, and homes.',
      },
      {
        category: 'polite',
        english: 'Please give me a moment / Excuse me',
        nativeScript: 'जरा एक मिनिट थांबा ना',
        romanized: 'Jara ek minit thamba na',
        culturalTip: '"Na" at the end adds a friendly, gentle Mumbai cadence.',
      },
      {
        category: 'numbers',
        english: 'Two cups',
        nativeScript: 'दोन कप',
        romanized: 'Don kap',
        culturalTip: 'Handy at Irani cafes and street chai stalls.',
      },
      {
        category: 'transit',
        english: 'Please go by the meter to Dadar',
        nativeScript: 'दादरला मीटरने चला ना',
        romanized: 'Dadarla meter-ne chala na',
        culturalTip: 'Mumbai kaali-peeli taxis and suburban autos almost always run strictly by meter.',
      },
      {
        category: 'food',
        english: 'Give one hot vada pav, less spicy',
        nativeScript: 'एक गरम वडापाव द्या, तिखट कमी ठेवा',
        romanized: 'Ek garam vada pav dya, tikhat kami theva',
        culturalTip: 'Ask for extra dry garlic chutney on the side if you want to control the heat.',
      },
      {
        category: 'etiquette',
        english: 'Thank you',
        nativeScript: 'धन्यवाद',
        romanized: 'Dhanyavaad',
        culturalTip: 'A crisp "Dhanyavaad" or "Aabhari aahe" brings instant smiles.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Kaali-peeli vs suburban rickshaws',
        content:
          'Black-and-yellow taxis serve South & Central Mumbai; auto-rickshaws operate from Bandra/Sion northwards. Both run on calibrated tariff cards.',
        category: 'transit',
      },
      {
        title: 'Saying "Chala na" with warmth',
        content:
          'Marathi speakers in Mumbai mix short, brisk phrases with polite endings like "-a" (dya, thamba, chala). Keep it concise and cheerful.',
        category: 'etiquette',
      },
    ],
    simulatedScenarios: [
      {
        id: 'mum-taxi-dadar',
        title: 'Kaali-Peeli to Dadar Flower Market',
        locationLabel: 'Lower Parel Taxi Stand',
        localRole: 'Taxi driver',
        openingLocalNative: 'बोला साहेब, कुठे जायचं आहे? दादर स्टेशनला का?',
        openingLocalRomanized: 'Bola saheb, kuthe jaaycha aahe? Dadar stationla kaa?',
        openingEnglish: 'Tell me sir, where are we going? To Dadar station?',
        suggestedUserReplies: [
          'Yes, Dadar West flower market by meter please.',
          'Can you stop right after the bridge?',
          'Here is UPI, thank you!',
        ],
      },
      {
        id: 'mum-vadapav-stall',
        title: 'Evening Vada Pav & Cutting Chai',
        locationLabel: 'Shivaji Park Corner Stall',
        localRole: 'Stall vendor',
        openingLocalNative: 'गरमागरम बटाटेवडे आत्ताच काढलेत! किती देऊ?',
        openingLocalRomanized: 'Garmagaram batatevade aattach kaadhlet! Kiti deu?',
        openingEnglish: 'Piping hot potato vadas just came out of the pan! How many should I give?',
        suggestedUserReplies: [
          'Two vada pavs, not too spicy please.',
          'One cutting chai along with it please.',
          'How much altogether?',
        ],
      },
    ],
  },
  {
    id: 'hyderabad-te',
    city: 'Hyderabad',
    stateRegion: 'Telangana',
    languageName: 'Telugu',
    languageCode: 'te-IN',
    scriptName: 'Telugu',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Irani chai corners, Charminar lanes & welcoming Telugu',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Respectful greeting',
        nativeScript: 'నమస్కారం',
        romanized: 'Namaskaaram',
        culturalTip: 'Adding "-andi" when speaking further shows gracious respect.',
      },
      {
        category: 'polite',
        english: 'Please wait a little',
        nativeScript: 'కొంచెం ఆగండి',
        romanized: 'Konchem aagandi',
        culturalTip: '"-andi" is the golden polite suffix in Telugu—use it with verbs and nouns.',
      },
      {
        category: 'numbers',
        english: 'Two hundred rupees',
        nativeScript: 'రెండు వందల రూపాయలు',
        romanized: 'Rendu vandala roopaayalu',
        culturalTip: 'Handy at Laad Bazaar bangle shops and craft markets.',
      },
      {
        category: 'transit',
        english: 'Please stop near the metro gate',
        nativeScript: 'మెట్రో గేట్ దగ్గర ఆపండి',
        romanized: 'Metro gate daggara aapandi',
        culturalTip: 'Clear landmarks work best around Jubilee Hills and Ameerpet.',
      },
      {
        category: 'food',
        english: 'One Irani chai and Osmania biscuit, please',
        nativeScript: 'ఒక ఇరానీ చాయ్, ఉస్మానియా బిస్కెట్ ఇవ్వండి',
        romanized: 'Oka Irani chai, Osmania biscuit ivvandi',
        culturalTip: 'Dipping warm salty-sweet Osmania biscuits into thick Irani chai is a ritual.',
      },
      {
        category: 'etiquette',
        english: 'Thank you very much',
        nativeScript: 'చాలా ధన్యవాదాలండి',
        romanized: 'Chaala dhanyavaadaalandi',
        culturalTip: 'Warm and courteous at every counter.',
      },
    ],
    starterCityNotes: [
      {
        title: 'The magic of "-andi" in Telugu',
        content:
          'Attaching "-andi" (ivvandi, aapandi, cheppandi) immediately elevates your phrasing to polite, respectful Hyderabadi Telugu.',
        category: 'etiquette',
      },
      {
        title: 'Old City Irani Chai cafes',
        content:
          'Iconic cafes around Charminar brew Irani chai slow and creamy, served with warm Osmania biscuits and tie-biscuits.',
        category: 'food',
      },
    ],
    simulatedScenarios: [
      {
        id: 'hyd-charminar-chai',
        title: 'Irani Chai Near Charminar',
        locationLabel: 'Laad Bazaar Corner Cafe',
        localRole: 'Cafe host',
        openingLocalNative: 'రండి అండీ! వేడి వేడి ఇరానీ చాయ్ రెడీగా ఉంది. ఎన్ని కప్పులు ఇవ్వమంటారు?',
        openingLocalRomanized: 'Randi andi! Vedi vedi Irani chai ready-ga undi. Enni kappulu ivvamantaaru?',
        openingEnglish: 'Please come in! Hot Irani chai is ready. How many cups shall I serve?',
        suggestedUserReplies: [
          'Two Irani chais and four Osmania biscuits please.',
          'Which way is the pearl market from here?',
          'Thank you very much, the chai is wonderful!',
        ],
      },
      {
        id: 'hyd-hitech-auto',
        title: 'Ride to Jubilee Hills Checkpost',
        locationLabel: 'Madhapur Metro Exit',
        localRole: 'Auto driver',
        openingLocalNative: 'జూబ్లీ హిల్స్ చెక్‌పోస్ట్‌కు నూట ఇరవై రూపాయలు అవుతుందండీ.',
        openingLocalRomanized: 'Jubilee Hills checkpost-ku noota iravai roopaayalu avutundandi.',
        openingEnglish: 'It will cost 120 rupees to Jubilee Hills Checkpost.',
        suggestedUserReplies: [
          'Can we make it 100 rupees please?',
          'Please take the quieter lane if possible.',
          'Please stop right at the corner.',
        ],
      },
    ],
  },
  {
    id: 'kolkata-bn',
    city: 'Kolkata',
    stateRegion: 'West Bengal',
    languageName: 'Bengali',
    languageCode: 'bn-IN',
    scriptName: 'Bengali',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Yellow taxis, College Street bookstalls & soulful adda',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Respectful greeting',
        nativeScript: 'নমস্কার',
        romanized: 'Nomoshkar',
        culturalTip: 'Notice the rounded "o" sound in Bengali—locals appreciate the effort.',
      },
      {
        category: 'polite',
        english: 'Excuse me, please listen',
        nativeScript: 'দাদা, একটু শুনবেন?',
        romanized: 'Dada, ektu shunben?',
        culturalTip: 'Addressing men as "Dada" (elder brother) and women as "Didi" builds instant rapport.',
      },
      {
        category: 'numbers',
        english: 'Two pieces',
        nativeScript: 'দু-পিস',
        romanized: 'Du-pis',
        culturalTip: 'Great for ordering rosogolla, mishti doi, or singara.',
      },
      {
        category: 'transit',
        english: 'Will you go to Park Street?',
        nativeScript: 'পার্ক স্ট্রিট যাবেন?',
        romanized: 'Park Street jaben?',
        culturalTip: 'Ask yellow cab drivers cheerfully before opening the door.',
      },
      {
        category: 'food',
        english: 'Please give one clay-cup tea',
        nativeScript: 'এক কাপ মাটির ভাঁড়ে চা দিন তো',
        romanized: 'Ek kap maatir bhaare cha din to',
        culturalTip: 'Tea in earthen clay cups (bhaar) adds an unmistakable earthy aroma.',
      },
      {
        category: 'etiquette',
        english: 'Thank you very much',
        nativeScript: 'অনেক ধন্যবাদ',
        romanized: 'Onek dhonnobad',
        culturalTip: 'Polite and literary; a warm smile seals every conversation.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Dada & Didi — Kolkata kinship warmth',
        content:
          'Starting requests with "Dada" or "Didi" makes every interaction feel neighbourly rather than transactional.',
        category: 'etiquette',
      },
      {
        title: 'Clay-cup cha & College Street',
        content:
          'Stalls around College Street serve spiced ginger cha in disposable terracotta bhaars alongside crispy singaras.',
        category: 'food',
      },
    ],
    simulatedScenarios: [
      {
        id: 'kol-college-street-tea',
        title: 'Clay-Cup Cha on College Street',
        locationLabel: 'College Street Boi Para',
        localRole: 'Tea stall owner',
        openingLocalNative: 'আসুন দাদা, গরম আদা চা আর সিঙাড়া আছে। কী দেব বলুন?',
        openingLocalRomanized: 'Aashun dada, gorom aada cha aar shingara achhe. Ki debo bolun?',
        openingEnglish: 'Come in brother, hot ginger tea and samosas are ready. What shall I serve?',
        suggestedUserReplies: [
          'One clay-cup tea with less sugar please.',
          'Can you recommend an old English bookshop nearby?',
          'Thank you, it was lovely!',
        ],
      },
      {
        id: 'kol-yellow-taxi',
        title: 'Yellow Cab to Victoria Memorial',
        locationLabel: 'Park Street Crossing',
        localRole: 'Yellow taxi driver',
        openingLocalNative: 'হ্যাঁ দাদা, ভিক্টোরিয়া যাবেন? মিটারে একশো টাকার মতো পড়বে।',
        openingLocalRomanized: 'Hyaan dada, Victoria jaben? Meter-e eksho takar moto porbe.',
        openingEnglish: 'Yes brother, going to Victoria? By meter it will be around 100 rupees.',
        suggestedUserReplies: [
          'Yes please, let us go by meter.',
          'Please stop near the North Gate.',
          'Keep the change, thank you!',
        ],
      },
    ],
  },
  {
    id: 'kochi-ml',
    city: 'Kochi',
    stateRegion: 'Kerala',
    languageName: 'Malayalam',
    languageCode: 'ml-IN',
    scriptName: 'Malayalam',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Fort Kochi ferries, spice lanes & gentle "Namaskaram"',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Greetings',
        nativeScript: 'നമസ്കാരം',
        romanized: 'Namaskaaram',
        culturalTip: 'Warm and respectful across Fort Kochi, Ernakulam, and Mattancherry.',
      },
      {
        category: 'polite',
        english: 'Please say that once more',
        nativeScript: 'ഒരിക്കൽ കൂടി പറയാമോ?',
        romanized: 'Orikkal koodi parayaamo?',
        culturalTip: 'Ending with "-aamo?" turns requests into gentle polite questions.',
      },
      {
        category: 'numbers',
        english: 'Ten rupees',
        nativeScript: 'പത്തു രൂപ',
        romanized: 'Patthu roopa',
        culturalTip: 'Useful for water-metro tickets and harbour ferries.',
      },
      {
        category: 'transit',
        english: 'Where is the Fort Kochi ferry?',
        nativeScript: 'ഫോർട്ട് കൊച്ചി ബോട്ട് ജെട്ടി എവിടെയാണ്?',
        romanized: 'Fort Kochi boat jetty evideyaanu?',
        culturalTip: 'Public ferries are scenic, breezy, and a few rupees across the backwaters.',
      },
      {
        category: 'food',
        english: 'One black tea and banana fry, please',
        nativeScript: 'ഒരു കട്ടൻ ചായയും പഴംപൊരിയും തരുമോ?',
        romanized: 'Oru kattan chaayayum pazhamporiyum tharumo?',
        culturalTip: 'Kattan chaya + crispy pazhampori is Kochi’s quintessential rainy-afternoon snack.',
      },
      {
        category: 'etiquette',
        english: 'Thank you',
        nativeScript: 'നന്ദി',
        romanized: 'Nandi',
        culturalTip: 'Simple, genuine, and universally appreciated.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Fort Kochi Water Metro & Jetty',
        content:
          'Public Ro-Ro ferries and the Kochi Water Metro link Ernakulam, Vypeen, and Fort Kochi effortlessly—arrive 5 minutes early for tickets.',
        category: 'transit',
      },
      {
        title: 'Chetta & Chechi friendliness',
        content:
          'Addressing elders or shopkeepers respectfully as "Chetta" (brother) or "Chechi" (sister) opens warm conversations.',
        category: 'etiquette',
      },
    ],
    simulatedScenarios: [
      {
        id: 'koc-ferry-tea',
        title: 'Chaya Kada Near Fort Kochi Jetty',
        locationLabel: 'Fort Kochi Boat Jetty',
        localRole: 'Tea shop owner',
        openingLocalNative: 'നമസ്കാരം! ചൂടുള്ള പഴംപൊരിയും കട്ടൻ ചായയും ഉണ്ട്. എന്താ വേണ്ടത്?',
        openingLocalRomanized: 'Namaskaaram! Choodulla pazhamporiyum kattan chaayayum undu. Enthaa vendathu?',
        openingEnglish: 'Hello! Hot banana fritters and black tea are ready. What would you like?',
        suggestedUserReplies: [
          'One kattan chaya and two pazhampori please.',
          'Which way is Princess Street from here?',
          'Thank you very much!',
        ],
      },
      {
        id: 'koc-auto-mattancherry',
        title: 'Auto to Mattancherry Spice Market',
        locationLabel: 'Princess Street Stand',
        localRole: 'Auto driver',
        openingLocalNative: 'മട്ടാഞ്ചേരിയിലേക്ക് എൺപത് രൂപയാകും ചേട്ടാ. മീറ്റർ ഇടാം.',
        openingLocalRomanized: 'Mattancherry-yilekku enpathu roopayaakum chettaa. Meter idaam.',
        openingEnglish: 'It will be around 80 rupees to Mattancherry. I will put the meter on.',
        suggestedUserReplies: [
          'Yes, please put the meter on.',
          'Can you stop near the spice shops?',
          'Thank you, here is 80 rupees.',
        ],
      },
    ],
  },
  {
    id: 'delhi-hi',
    city: 'Delhi',
    stateRegion: 'Delhi NCR',
    languageName: 'Hindi',
    languageCode: 'hi-IN',
    scriptName: 'Devanagari',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Metro hops, Old Delhi alleys & warm "Aap" etiquette',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello / Respectful greeting',
        nativeScript: 'नमस्ते जी',
        romanized: 'Namaste ji',
        culturalTip: 'Adding "ji" softens any greeting and signals politeness.',
      },
      {
        category: 'polite',
        english: 'Please tell me the way',
        nativeScript: 'कृपया रास्ता बता दीजिए',
        romanized: 'Kripaya raasta bata dijiye',
        culturalTip: 'Using "dijiye" / "kijiye" keeps the tone courteous and appreciative.',
      },
      {
        category: 'numbers',
        english: 'One plate',
        nativeScript: 'एक प्लेट',
        romanized: 'Ek plate',
        culturalTip: 'Essential for Old Delhi street food tastings.',
      },
      {
        category: 'transit',
        english: 'Please go to Hauz Khas Metro Gate 2',
        nativeScript: 'हौज़ खास मेट्रो गेट 2 चलिए',
        romanized: 'Hauz Khas Metro Gate 2 chaliye',
        culturalTip: 'Always specify the Metro gate number in Delhi—stations have exits far apart.',
      },
      {
        category: 'food',
        english: 'Make it mild spice, please',
        nativeScript: 'मिर्च थोड़ी कम रखिएगा',
        romanized: 'Mirch thodi kam rakhiyega',
        culturalTip: 'Chaat vendors happily customize tamarind and green chilli chutneys.',
      },
      {
        category: 'etiquette',
        english: 'Thank you very much',
        nativeScript: 'बहुत बहुत धन्यवाद',
        romanized: 'Bahut bahut dhanyavaad',
        culturalTip: 'Pair with a slight nod for sincere gratitude.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Specify Metro gate numbers',
        content:
          'Delhi Metro stations like Rajiv Chowk or Hauz Khas span wide intersections. Naming the exact Gate number saves a 10-minute walk.',
        category: 'transit',
      },
      {
        title: 'Use "Aap" & "-ji" with everyone',
        content:
          'In Delhi, addressing drivers and shopkeepers with "Bhaiya ji" and "Aap" keeps conversations warm and cooperative.',
        category: 'etiquette',
      },
    ],
    simulatedScenarios: [
      {
        id: 'del-chandni-chowk-chaat',
        title: 'Chaat Corner in Chandni Chowk',
        locationLabel: 'Chandni Chowk Lane',
        localRole: 'Chaat vendor',
        openingLocalNative: 'आइए सर जी! गरमागरम आलू टिक्की और दही भल्ला तैयार है। तीखा कैसा रखूँ?',
        openingLocalRomanized: 'Aaiye sir ji! Garmagaram aloo tikki aur dahi bhalla taiyaar hai. Teekha kaisa rakhoon?',
        openingEnglish: 'Welcome sir! Hot aloo tikki and dahi bhalla are ready. How spicy should I make it?',
        suggestedUserReplies: [
          'One plate aloo tikki with mild spice please.',
          'Extra sweet tamarind chutney please.',
          'How much is it? Thank you!',
        ],
      },
      {
        id: 'del-metro-auto',
        title: 'Last-Mile Auto from Metro Gate',
        locationLabel: 'Hauz Khas Metro Gate 2',
        localRole: 'Auto driver',
        openingLocalNative: 'कहाँ चलना है भैया जी? हौज़ खास विलेज के अस्सी रुपये लगेंगे।',
        openingLocalRomanized: 'Kahan chalna hai bhaiya ji? Hauz Khas Village ke assi rupaye lagenge.',
        openingEnglish: 'Where are we heading brother? It will be 80 rupees to Hauz Khas Village.',
        suggestedUserReplies: [
          'Can you make it 60 rupees please?',
          'Please drop me near the Deer Park entrance.',
          'Here is 60 rupees by UPI, thank you!',
        ],
      },
    ],
  },
  {
    id: 'ahmedabad-gu',
    city: 'Ahmedabad',
    stateRegion: 'Gujarat',
    languageName: 'Gujarati',
    languageCode: 'gu-IN',
    scriptName: 'Gujarati',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Heritage pols, evening farsan & joyful "Kem cho"',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello, how are you?',
        nativeScript: 'નમસ્તે, કેમ છો?',
        romanized: 'Namaste, kem cho?',
        culturalTip: 'The friendliest opener in Gujarat—the classic reply is "Majama!" (I am great!).',
      },
      {
        category: 'polite',
        english: 'I am doing well, thank you',
        nativeScript: 'મજામાં છું, આભાર',
        romanized: 'Majama chhu, aabhaar',
        culturalTip: 'Saying "Majama!" with a smile instantly connects with locals.',
      },
      {
        category: 'numbers',
        english: 'One hundred grams',
        nativeScript: 'સો ગ્રામ',
        romanized: 'So gram',
        culturalTip: 'Farsan snacks like khaman and fafda are bought by weight (100g or 250g).',
      },
      {
        category: 'transit',
        english: 'Please go to Manek Chowk',
        nativeScript: 'માણેક ચોક જવું છે',
        romanized: 'Manek Chowk javu che',
        culturalTip: 'Manek Chowk transforms into a lively open-air night food plaza after 8:30 PM.',
      },
      {
        category: 'food',
        english: 'Give fresh khaman dhokla, please',
        nativeScript: 'તાજા ખમણ ઢોકળા આપજો',
        romanized: 'Taaja khaman dhokla aapjo',
        culturalTip: 'Ending with "-jo" (aapjo, karjo) is signature polite Gujarati.',
      },
      {
        category: 'etiquette',
        english: 'Thank you very much',
        nativeScript: 'ખૂબ ખૂબ આભાર',
        romanized: 'Khub khub aabhaar',
        culturalTip: 'Warm and gracious at heritage pol walks and cafes.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Using "-ben" and "-bhai" warmly',
        content:
          'Adding "-bhai" for men or "-ben" for women alongside "Kem cho?" reflects Ahmedabad’s famously welcoming spirit.',
        category: 'etiquette',
      },
      {
        title: 'Morning fafda-jalebi & Manek Chowk nights',
        content:
          'Try warm nylon khaman with green chutney in the morning, and visit Manek Chowk after 9 PM for street food.',
        category: 'food',
      },
    ],
    simulatedScenarios: [
      {
        id: 'amd-farsan-morning',
        title: 'Morning Khaman & Jalebi Shop',
        locationLabel: 'Navrangpura Farsan Mart',
        localRole: 'Shopkeeper',
        openingLocalNative: 'આવો આવો, કેમ છો? ગરમાગરમ ખમણ અને ફાફડા તૈયાર છે. કેટલા આપું?',
        openingLocalRomanized: 'Aavo aavo, kem cho? Garmagaram khaman ane fafda taiyaar che. Ketla aapu?',
        openingEnglish: 'Welcome, how are you? Hot khaman and fafda are ready. How much shall I pack?',
        suggestedUserReplies: [
          'I am doing great! 250 grams of fresh khaman please.',
          'Can I have extra green chutney on the side?',
          'Thank you very much!',
        ],
      },
      {
        id: 'amd-manek-chowk-auto',
        title: 'Auto to Manek Chowk',
        locationLabel: 'Sabarmati Riverfront',
        localRole: 'Auto driver',
        openingLocalNative: 'માણેક ચોક જવું છે ભાઈ? સિત્તેર રૂપિયા થશે, ચાલો બેસી જાઓ.',
        openingLocalRomanized: 'Manek Chowk javu che bhai? Sitter rupiya thashe, chaalo besi jao.',
        openingEnglish: 'Going to Manek Chowk brother? It will be 70 rupees, come hop in.',
        suggestedUserReplies: [
          'Yes please, let us go to Manek Chowk.',
          'Could you drop me near the entrance arch?',
          'Here is 70 rupees, thank you!',
        ],
      },
    ],
  },
  {
    id: 'amritsar-pa',
    city: 'Amritsar',
    stateRegion: 'Punjab',
    languageName: 'Punjabi',
    languageCode: 'pa-IN',
    scriptName: 'Gurmukhi',
    speakerVoice: 'anand_pa_conversation',
    tagline: 'Golden Temple lanes, kulcha dhabas & hearty "Sat Sri Akal"',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello (respectful greeting)',
        nativeScript: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਜੀ',
        romanized: 'Sat Sri Akal ji',
        culturalTip: 'Warmest universal Punjabi greeting; adding "ji" shows instant respect to anyone.',
      },
      {
        category: 'polite',
        english: 'Thank you very much',
        nativeScript: 'ਬਹੁਤ ਧੰਨਵਾਦ ਜੀ',
        romanized: 'Bahut dhannvaad ji',
        culturalTip: 'Polite, heartfelt thanks at dhabas, auto stands, and heritage bazaars.',
      },
      {
        category: 'numbers',
        english: 'How much is this?',
        nativeScript: 'ਇਹ ਕਿੰਨੇ ਦਾ ਹੈ ਜੀ?',
        romanized: 'Eh kinne da hai ji?',
        culturalTip: 'Works naturally at Hall Bazaar, lassi stalls, and phulkari shops.',
      },
      {
        category: 'transit',
        english: 'Please take me to the Golden Temple',
        nativeScript: 'ਕਿਰਪਾ ਕਰਕੇ ਹਰਿਮੰਦਰ ਸਾਹਿਬ ਲੈ ਚੱਲੋ',
        romanized: 'Kirpa karke Harmandir Sahib lai challo',
        culturalTip: 'Locals call the Golden Temple "Darbar Sahib" or "Harmandir Sahib".',
      },
      {
        category: 'food',
        english: 'One Amritsari kulcha and sweet lassi, please',
        nativeScript: 'ਇੱਕ ਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚਾ ਤੇ ਮਿੱਠੀ ਲੱਸੀ ਦਿਓ ਜੀ',
        romanized: 'Ikk Amritsari kulcha te mitthi lassi dio ji',
        culturalTip: 'Classic morning order—mention "ghatt makkhan" if you prefer less butter.',
      },
      {
        category: 'etiquette',
        english: 'Please speak a little slowly',
        nativeScript: 'ਥੋੜ੍ਹਾ ਹੌਲੀ ਬੋਲੋ ਜੀ',
        romanized: 'Thoda hauli bolo ji',
        culturalTip: 'Locals will happily slow down and repeat with warmth.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Using "Paaji", "Bhenji" & "Ji"',
        content:
          'Calling older men "Paaji" (brother) and women "Bhenji" (sister) with "ji" at the end makes every Amritsar street chat feel warm and neighborly.',
        category: 'etiquette',
      },
      {
        title: 'Heritage Walk & Kulcha Mornings',
        content:
          'Head to the pedestrian Heritage Street before 9 AM for crisp tandoori kulchas and frothy clay-cup lassi before the midday rush.',
        category: 'food',
      },
    ],
    simulatedScenarios: [
      {
        id: 'asr-kulcha-dhaba',
        title: 'Morning Kulcha & Lassi Dhaba',
        locationLabel: 'Hall Bazaar Corner Dhaba',
        localRole: 'Dhaba host',
        openingLocalNative: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ ਜੀ! ਆਓ ਬੈਠੋ, ਗਰਮ ਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚਾ ਤੇ ਠੰਢੀ ਲੱਸੀ ਲਿਆਵਾਂ?',
        openingLocalRomanized: 'Sat Sri Akal ji! Aao baitho, garam Amritsari kulcha te thandhi lassi liaavaan?',
        openingEnglish: 'Sat Sri Akal ji! Come sit, shall I bring hot Amritsari kulcha and chilled lassi?',
        suggestedUserReplies: [
          'Sat Sri Akal ji! One kulcha with chole and one sweet lassi please.',
          'Please put a little less butter on top.',
          'How much is the bill? Thank you so much!',
        ],
      },
      {
        id: 'asr-e-rickshaw-darbar',
        title: 'E-Rickshaw to Darbar Sahib',
        locationLabel: 'Amritsar Junction',
        localRole: 'E-rickshaw driver',
        openingLocalNative: 'ਦਰਬਾਰ ਸਾਹਿਬ ਜਾਣਾ ਹੈ ਜੀ? ਪੰਜਾਹ ਰੁਪਏ ਲੱਗਣਗੇ, ਆਓ ਬੈਠ ਜਾਓ।',
        openingLocalRomanized: 'Darbar Sahib jaana hai ji? Panjaah rupaye lagange, aao baith jaao.',
        openingEnglish: 'Going to Darbar Sahib ji? It will be 50 rupees, come hop in.',
        suggestedUserReplies: [
          'Yes ji, please drop me near the Heritage Street entrance.',
          'Is there a luggage counter nearby?',
          'Here is 50 rupees, bahut dhannvaad ji!',
        ],
      },
    ],
  },
  {
    id: 'bhubaneswar-od',
    city: 'Bhubaneswar',
    stateRegion: 'Odisha',
    languageName: 'Odia',
    languageCode: 'od-IN',
    scriptName: 'Odia',
    speakerVoice: DEFAULT_SPEAKER_VOICE,
    tagline: 'Temple lanes, dahibara carts & gentle "Namaskar"',
    starterPhrases: [
      {
        category: 'greetings',
        english: 'Hello (respectful greeting)',
        nativeScript: 'ନମସ୍କାର, କେମିତି ଅଛନ୍ତି?',
        romanized: 'Namaskar, kemiti achhanti?',
        culturalTip: 'Polite Odia uses "-nti" verb endings (achhanti) for respect with strangers and elders.',
      },
      {
        category: 'polite',
        english: 'Thank you very much',
        nativeScript: 'ବହୁତ ଧନ୍ୟବାଦ',
        romanized: 'Bahut dhanyabaad',
        culturalTip: 'Warm, gracious thanks appreciated at temples, markets, and auto stands.',
      },
      {
        category: 'numbers',
        english: 'How much is this?',
        nativeScript: 'ଏହାର ଦାମ କେତେ?',
        romanized: 'Ehaara daama kete?',
        culturalTip: 'Clean, everyday question for street stalls, handloom shops, and fares.',
      },
      {
        category: 'transit',
        english: 'Please stop near Lingaraj Temple',
        nativeScript: 'ଦୟାକରି ଲିଙ୍ଗରାଜ ମନ୍ଦିର ପାଖରେ ଅଟକନ୍ତୁ',
        romanized: 'Dayakari Lingaraj Mandira paakhare atakantu',
        culturalTip: 'Using "Dayakari" (please) + "-ntu" verb ending sounds naturally courteous in Odia.',
      },
      {
        category: 'food',
        english: 'One plate of dahibara aloodum, please',
        nativeScript: 'ଗୋଟିଏ ପ୍ଲେଟ ଦହିବରା ଆଳୁଦମ ଦିଅନ୍ତୁ',
        romanized: 'Gotie plet dahibara aloodum diantu',
        culturalTip: 'Bhubaneswar’s beloved morning street breakfast—served in leaf bowls with ghugni.',
      },
      {
        category: 'etiquette',
        english: 'Please speak a little slowly',
        nativeScript: 'ଟିକେ ଧୀରେ କୁହନ୍ତୁ',
        romanized: 'Tike dhire kuhantu',
        culturalTip: '"Tike" (a little) softens any street request in Odisha.',
      },
    ],
    starterCityNotes: [
      {
        title: 'Using "Bhai" / "Apa" & polite "-ntu"',
        content:
          'Address vendors warmly as "Bhai" (brother) or "Apa" (elder sister) and pair requests with "tike" (a little) and "-ntu" endings.',
        category: 'etiquette',
      },
      {
        title: 'Old Town Temple Walk & Morning Dahibara',
        content:
          'Visit Ekamra Kshetra (Old Town) early in the morning when temple bells ring and dahibara aloodum carts are freshest.',
        category: 'food',
      },
    ],
    simulatedScenarios: [
      {
        id: 'bbi-dahibara-cart',
        title: 'Morning Dahibara Aloodum Cart',
        locationLabel: 'Old Town Bindu Sagar',
        localRole: 'Cart vendor',
        openingLocalNative: 'ନମସ୍କାର ଭାଇ! ଦହିବରା ଆଳୁଦମ ଖାଇବେ କି? ଗୋଟିଏ ପ୍ଲେଟ ଚାଳିଶ ଟଙ୍କା।',
        openingLocalRomanized: 'Namaskar bhai! Dahibara aloodum khaaibe ki? Gotie plet chaalisha tankaa.',
        openingEnglish: 'Namaskar brother! Would you like dahibara aloodum? One plate is 40 rupees.',
        suggestedUserReplies: [
          'Namaskar! Yes, one plate please with a little less spice.',
          'Can I also get a cup of dahi water?',
          'Delicious! Here is 40 rupees, bahut dhanyabaad.',
        ],
      },
      {
        id: 'bbi-auto-ekamra',
        title: 'Auto to Ekamra Haat',
        locationLabel: 'Master Canteen Square',
        localRole: 'Auto driver',
        openingLocalNative: 'ଏକାମ୍ର ହାଟ ଯିବେ କି? ଷାଠିଏ ଟଙ୍କା ହେବ, ଆସନ୍ତୁ ବସନ୍ତୁ।',
        openingLocalRomanized: 'Ekamra Haat jibe ki? Shaathie tankaa heba, aasantu basantu.',
        openingEnglish: 'Going to Ekamra Haat? It will be 60 rupees, please come sit.',
        suggestedUserReplies: [
          'Yes please, let us go to Ekamra Haat.',
          'Please stop right outside the main gate.',
          'Thank you very much!',
        ],
      },
    ],
  },
];

export function createSeededBengaluruDiary(): Diary {
  const preset = CITY_PRESETS[0];
  const now = '2026-12-24T09:30:00.000Z';
  const encounterId = 'enc-blr-auto-1';

  const prepPhrases: PrepPhrase[] = preset.starterPhrases.map((phrase, index) => ({
    ...phrase,
    id: `prep-blr-${index + 1}`,
    practicedCount: index === 0 ? 2 : index === 1 ? 1 : 0,
  }));

  const vocab: VocabItem[] = [
    {
      id: 'vocab-blr-1',
      nativeScript: 'ನಮಸ್ಕಾರ',
      romanized: 'Namaskara',
      english: 'Hello / Respectful greeting',
      context: 'Used to greet the auto driver warmly before discussing the fare.',
      culturalNote: 'Starting with Namaskara immediately softens a street negotiation.',
      masteryScore: 86,
      attempts: 2,
      lastPracticedAt: '2026-12-24T10:15:00.000Z',
      sourceEncounterId: encounterId,
      createdAt: '2026-12-24T09:35:00.000Z',
    },
    {
      id: 'vocab-blr-2',
      nativeScript: 'ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ',
      romanized: 'Swalpa kadime maadi',
      english: 'Please reduce it a little',
      context: 'Auto fare negotiation near MG Road.',
      culturalNote: '"Swalpa" keeps bargaining friendly without sounding confrontational.',
      masteryScore: 68,
      attempts: 1,
      lastPracticedAt: '2026-12-24T10:18:00.000Z',
      sourceEncounterId: encounterId,
      createdAt: '2026-12-24T09:37:00.000Z',
    },
    {
      id: 'vocab-blr-3',
      nativeScript: 'ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ',
      romanized: 'Illi nillisi',
      english: 'Please stop right here',
      context: 'Asking the auto driver to pull over near Indiranagar 100ft Road.',
      culturalNote: 'Clear, polite imperative ending with "-si".',
      masteryScore: 54,
      attempts: 1,
      sourceEncounterId: encounterId,
      createdAt: '2026-12-24T09:42:00.000Z',
    },
    {
      id: 'vocab-blr-4',
      nativeScript: 'ಒಂದು ಫಿಲ್ಟರ್ ಕಾಫಿ ಕೊಡಿ',
      romanized: 'Ondu filter coffee kodi',
      english: 'Please give one filter coffee',
      context: 'Ordering morning coffee at a Darshini after the ride.',
      culturalNote: 'Short, natural counter order used across Bengaluru.',
      masteryScore: 74,
      attempts: 1,
      sourceEncounterId: encounterId,
      createdAt: '2026-12-24T09:50:00.000Z',
    },
  ];

  const cityNotes: CityNote[] = [
    {
      id: 'note-blr-1',
      title: 'Auto meter & Indiranagar etiquette',
      content:
        'Starting with "Namaskara" and asking "Meter haakthira?" sets a warm tone. On busy evenings toward Indiranagar 100ft Road, drivers often ask ₹20–₹30 over meter—polite bargaining with "Swalpa kadime maadi" works well.',
      category: 'transit',
      sourceEncounterId: encounterId,
      createdAt: '2026-12-24T09:43:00.000Z',
    },
    {
      id: 'note-blr-2',
      title: 'Darshini standing filter coffee culture',
      content:
        'Bengaluru Darshinis serve crisp masala dosa and piping-hot steel-tumbler filter coffee at standing tables. Pick up a token at the cash counter first, then hand it to the coffee counter.',
      category: 'food',
      sourceEncounterId: encounterId,
      createdAt: '2026-12-24T09:51:00.000Z',
    },
  ];

  const seededEncounter: Encounter = {
    id: encounterId,
    title: 'Auto-rickshaw ride to Indiranagar 100ft Road',
    locationLabel: 'MG Road → Indiranagar 100ft Road',
    scenario: 'Negotiating an auto fare and stepping out at a corner cafe',
    isSimulated: false,
    startedAt: '2026-12-24T09:34:00.000Z',
    endedAt: '2026-12-24T09:43:00.000Z',
    summary:
      'Agreed on ₹120 with friendly Kannada greetings, stopped smoothly at 12th Main, and learned key negotiation & transit phrases.',
    turns: [
      {
        id: 'turn-blr-1',
        speaker: 'local',
        originalText: 'ಇಂದಿರಾನಗರ ನೂರು ಅಡಿ ರೋಡ್‌ಗೆ ನೂರೈವತ್ತು ರೂಪಾಯಿ ಆಗುತ್ತೆ.',
        originalLanguage: 'kn-IN',
        translatedText: 'It will be 150 rupees to Indiranagar 100 Feet Road.',
        englishMeaning: 'It will be 150 rupees to Indiranagar 100 Feet Road.',
        nativeScript: 'ಇಂದಿರಾನಗರ ನೂರು ಅಡಿ ರೋಡ್‌ಗೆ ನೂರೈವತ್ತು ರೂಪಾಯಿ ಆಗುತ್ತೆ.',
        romanized: 'Indiranagar nooru adi road-ge nooraivattu roopayi aagutte.',
        setuIntermediaryNote:
          'He quoted ₹150. Greet with "Namaskara" first and politely ask if ₹120 works.',
        politenessScore: 0.9,
        timestamp: '2026-12-24T09:34:30.000Z',
        latencyMs: 920,
        capturedCount: 1,
      },
      {
        id: 'turn-blr-2',
        speaker: 'user',
        originalText: 'Hello, can you please reduce it a little? Is 120 rupees okay?',
        originalLanguage: 'en-IN',
        translatedText: 'ನಮಸ್ಕಾರ, ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ. ನೂರ ಇಪ್ಪತ್ತು ರೂಪಾಯಿ ಪರವಾಗಿಲ್ಲವಾ?',
        englishMeaning: 'Hello, can you please reduce it a little? Is 120 rupees okay?',
        nativeScript: 'ನಮಸ್ಕಾರ, ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ. ನೂರ ಇಪ್ಪತ್ತು ರೂಪಾಯಿ ಪರವಾಗಿಲ್ಲವಾ?',
        romanized: 'Namaskara, swalpa kadime maadi. Noora ippattu roopayi paravaagillavaa?',
        setuIntermediaryNote:
          'Very polite phrasing! "Swalpa kadime maadi" is gentle and respectful.',
        politenessScore: 0.95,
        timestamp: '2026-12-24T09:36:10.000Z',
        latencyMs: 840,
        feedback: 'up',
        capturedCount: 1,
      },
      {
        id: 'turn-blr-3',
        speaker: 'user',
        originalText: 'Please stop right here at the coffee shop corner. Thank you!',
        originalLanguage: 'en-IN',
        translatedText: 'ಕಾಫಿ ಶಾಪ್ ಹತ್ತಿರ ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ. ತುಂಬಾ ಧನ್ಯವಾದಗಳು!',
        englishMeaning: 'Please stop right here at the coffee shop corner. Thank you!',
        nativeScript: 'ಕಾಫಿ ಶಾಪ್ ಹತ್ತಿರ ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ. ತುಂಬಾ ಧನ್ಯವಾದಗಳು!',
        romanized: 'Coffee shop hattira illi nillisi. Tumba dhanyavaadagalu!',
        setuIntermediaryNote:
          'Clean drop-off cue. You can also try ordering with "Ondu filter coffee kodi" inside.',
        politenessScore: 0.94,
        timestamp: '2026-12-24T09:42:15.000Z',
        latencyMs: 790,
        capturedCount: 2,
      },
    ],
    capturedVocabIds: vocab.map((v) => v.id),
    capturedNoteIds: cityNotes.map((n) => n.id),
  };

  return {
    id: 'diary-bengaluru-kn',
    city: preset.city,
    stateRegion: preset.stateRegion,
    languageName: preset.languageName,
    languageCode: preset.languageCode,
    scriptName: preset.scriptName,
    speakerVoice: preset.speakerVoice,
    tagline: preset.tagline,
    createdAt: now,
    updatedAt: now,
    lastVisitedAt: now,
    nativeScriptBadge: 'ಕನ್ನಡ',
    pinnedPhraseIds: ['prep-blr-1', 'prep-blr-2'],
    prepPhrases,
    encounters: [seededEncounter],
    vocab,
    cityNotes,
    practiceAttempts: [],
  };
}

export function createSeededDormantChennaiDiary(): Diary {
  const preset = CITY_PRESETS.find((p) => p.id === 'chennai-ta') ?? CITY_PRESETS[1];
  const sixWeeksAgo = '2026-11-12T09:00:00.000Z';
  const encounterId = 'enc-che-mylapore-1';

  const prepPhrases: PrepPhrase[] = preset.starterPhrases.map((phrase, index) => ({
    ...phrase,
    id: `prep-che-${index + 1}`,
    practicedCount: index === 0 ? 1 : 0,
  }));

  const vocab: VocabItem[] = [
    {
      id: 'vocab-che-1',
      nativeScript: 'வணக்கம்',
      romanized: 'Vanakkam',
      english: 'Hello / Respectful greeting',
      context: 'Greeting the auto driver near Luz Corner.',
      culturalNote: 'Pairs naturally with a slight nod before asking directions.',
      masteryScore: 82,
      attempts: 1,
      lastPracticedAt: sixWeeksAgo,
      sourceEncounterId: encounterId,
      createdAt: sixWeeksAgo,
      readySolo: true,
    },
    {
      id: 'vocab-che-2',
      nativeScript: 'மயிலாப்பூருக்கு எவ்வளவு?',
      romanized: 'Mylapore-ukku evvalavu?',
      english: 'How much to Mylapore?',
      context: 'Confirming auto fare upfront before stepping in.',
      culturalNote: 'Friendly direct phrasing used daily around Luz Corner.',
      masteryScore: 62,
      attempts: 1,
      lastPracticedAt: sixWeeksAgo,
      sourceEncounterId: encounterId,
      createdAt: sixWeeksAgo,
    },
    {
      id: 'vocab-che-3',
      nativeScript: 'ஒரு ஸ்ட்ராங் டிகிரி காபி கொடுங்க',
      romanized: 'Oru strong degree coffee kodunga',
      english: 'One strong degree coffee, please',
      context: 'Morning coffee order after walking around the temple tank.',
      culturalNote: 'Polite "-nga" suffix keeps counter requests warm and respectful.',
      masteryScore: 58,
      attempts: 0,
      sourceEncounterId: encounterId,
      createdAt: sixWeeksAgo,
    },
  ];

  const cityNotes: CityNote[] = [
    {
      id: 'note-che-1',
      title: 'Mylapore morning walks & flower markets',
      content:
        'Around Kapaleeshwarar Temple between 6:30–8:30 AM, jasmine garlands are sold by the muzham (arm-length). Saying "Konjam kooda vekkunga" often earns a friendly extra sprig.',
      category: 'place',
      sourceEncounterId: encounterId,
      createdAt: sixWeeksAgo,
    },
    {
      id: 'note-che-2',
      title: 'Respectful -nga endings in Chennai Tamil',
      content:
        'Ending verbs with "-nga" (kodunga, vaanga, ponga) turns commands into polite requests — use anna/akka and -nga rather than Telugu andi/garu or Kannada -ri.',
      category: 'etiquette',
      sourceEncounterId: encounterId,
      createdAt: sixWeeksAgo,
    },
  ];

  const pastEncounter: Encounter = {
    id: encounterId,
    title: 'Auto to Kapaleeshwarar Temple tank',
    locationLabel: 'Luz Corner → Mylapore',
    scenario: 'Asking fare to the temple tank and grabbing degree coffee',
    isSimulated: false,
    startedAt: sixWeeksAgo,
    endedAt: '2026-11-12T09:14:00.000Z',
    summary:
      'Agreed cleanly on ₹80 to the temple tank and picked up Mylapore flower-market timing notes.',
    turns: [
      {
        id: 'turn-che-1',
        speaker: 'user',
        originalText: 'Hello, how much to Mylapore temple tank?',
        originalLanguage: 'en-IN',
        translatedText: 'வணக்கம் அண்ணா, மயிலாப்பூர் கோயில் குளத்துக்கு எவ்வளவு ஆகும்?',
        englishMeaning: 'Hello, how much to Mylapore temple tank?',
        nativeScript: 'வணக்கம் அண்ணா, மயிலாப்பூர் கோயில் குளத்துக்கு எவ்வளவு ஆகும்?',
        romanized: 'Vanakkam anna, Mylapore koyil kulathukku evvalavu aagum?',
        setuIntermediaryNote: 'Opening with Vanakkam + anna sets a warm respectful tone.',
        politenessScore: 0.93,
        timestamp: sixWeeksAgo,
        latencyMs: 810,
        capturedCount: 2,
      },
      {
        id: 'turn-che-2',
        speaker: 'local',
        originalText: 'எண்பது ரூபாய் ஆகும் சார், ஏறுங்க.',
        originalLanguage: 'ta-IN',
        translatedText: 'It will be 80 rupees sir, please hop in.',
        englishMeaning: 'It will be 80 rupees sir, please hop in.',
        nativeScript: 'எண்பது ரூபாய் ஆகும் சார், ஏறுங்க.',
        romanized: 'Enbadhu roobaai aagum sir, yerunga.',
        setuIntermediaryNote: 'Fair short-hop fare; "yerunga" uses polite -nga form.',
        politenessScore: 0.9,
        timestamp: '2026-11-12T09:01:00.000Z',
        latencyMs: 740,
        capturedCount: 1,
      },
    ],
    capturedVocabIds: vocab.map((v) => v.id),
    capturedNoteIds: cityNotes.map((n) => n.id),
  };

  return {
    id: 'diary-chennai-dormant',
    city: preset.city,
    stateRegion: preset.stateRegion,
    languageName: preset.languageName,
    languageCode: preset.languageCode,
    scriptName: preset.scriptName,
    speakerVoice: preset.speakerVoice,
    tagline: preset.tagline,
    createdAt: sixWeeksAgo,
    updatedAt: sixWeeksAgo,
    lastVisitedAt: sixWeeksAgo,
    nativeScriptBadge: 'தமிழ்',
    pinnedPhraseIds: ['prep-che-1', 'prep-che-2'],
    prepPhrases,
    encounters: [pastEncounter],
    vocab,
    cityNotes,
    practiceAttempts: [],
  };
}

const SCRIPT_BADGES: Record<LanguageCode, string> = {
  'kn-IN': 'ಕನ್ನಡ',
  'ta-IN': 'தமிழ்',
  'mr-IN': 'मराठी',
  'te-IN': 'తెలుగు',
  'hi-IN': 'हिन्दी',
  'bn-IN': 'বাংলা',
  'ml-IN': 'മലയാളം',
  'gu-IN': 'ગુજરાતી',
  'pa-IN': 'ਪੰਜਾਬੀ',
  'od-IN': 'ଓଡ଼ିଆ',
};

export function createDiaryFromPreset(preset: CityPreset): Diary {
  const now = new Date().toISOString();
  const slug = `${preset.id}-${Date.now().toString(36)}`;
  const prepPhrases = preset.starterPhrases.map((phrase, index) => ({
    ...phrase,
    id: `prep-${slug}-${index + 1}`,
    practicedCount: 0,
  }));

  return {
    id: `diary-${slug}`,
    city: preset.city,
    stateRegion: preset.stateRegion,
    languageName: preset.languageName,
    languageCode: preset.languageCode,
    scriptName: preset.scriptName,
    speakerVoice: preset.speakerVoice || DEFAULT_SPEAKER_VOICE,
    tagline: preset.tagline,
    createdAt: now,
    updatedAt: now,
    lastVisitedAt: now,
    nativeScriptBadge: SCRIPT_BADGES[preset.languageCode] ?? preset.scriptName,
    pinnedPhraseIds: prepPhrases.slice(0, 2).map((p) => p.id),
    prepPhrases,
    encounters: [],
    vocab: [],
    cityNotes: preset.starterCityNotes.map((note, index) => ({
      ...note,
      id: `note-${slug}-${index + 1}`,
      createdAt: now,
    })),
    practiceAttempts: [],
  };
}

export interface CreateCustomDiaryInput {
  city: string;
  stateRegion: string;
  languageName: string;
  languageCode: LanguageCode;
  scriptName: string;
  tagline?: string;
  speakerVoice?: string;
}

export function createCustomDiary(input: CreateCustomDiaryInput): Diary {
  const now = new Date().toISOString();
  const citySlug = input.city
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const uniqueSuffix = Date.now().toString(36);
  const matchingPreset = CITY_PRESETS.find((p) => p.languageCode === input.languageCode);

  const starterPhrases: PrepPhrase[] = (matchingPreset?.starterPhrases ?? []).map(
    (phrase, index) => ({
      ...phrase,
      id: `prep-${citySlug || 'custom'}-${uniqueSuffix}-${index + 1}`,
      practicedCount: 0,
    })
  );

  return {
    id: `diary-${citySlug || 'custom'}-${uniqueSuffix}`,
    city: input.city.trim(),
    stateRegion: input.stateRegion.trim() || 'India',
    languageName: input.languageName.trim(),
    languageCode: input.languageCode,
    scriptName: input.scriptName.trim() || input.languageName.trim(),
    speakerVoice: input.speakerVoice || DEFAULT_SPEAKER_VOICE,
    tagline:
      input.tagline?.trim() ||
      `Daily street conversations & local discoveries in ${input.city.trim()}`,
    createdAt: now,
    updatedAt: now,
    lastVisitedAt: now,
    nativeScriptBadge: SCRIPT_BADGES[input.languageCode] ?? input.scriptName,
    pinnedPhraseIds: starterPhrases.slice(0, 2).map((p) => p.id),
    prepPhrases: starterPhrases,
    encounters: [],
    vocab: [],
    cityNotes: [],
    practiceAttempts: [],
  };
}

export function getPresetForDiary(diary: Diary): CityPreset | undefined {
  return (
    CITY_PRESETS.find(
      (p) =>
        p.city.toLowerCase() === diary.city.toLowerCase() &&
        p.languageCode === diary.languageCode
    ) ?? CITY_PRESETS.find((p) => p.languageCode === diary.languageCode)
  );
}
