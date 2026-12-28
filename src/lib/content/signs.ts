import type { LanguageCode, SignDocumentType } from '@/types';

/* One sign for each language: drawn on the camera screen, and what sample mode reads back from it.
   Not yet checked by native readers. */

export interface SampleSign {
  type: SignDocumentType;
  headline: [en: string, hi: string];
  items: Array<[native: string, en: string, hi: string]>;
}

export const SAMPLE_SIGNS: Record<LanguageCode, SampleSign> = {
  'kn-IN': {
    type: 'menu',
    headline: ['A breakfast menu', 'नाश्ते का मेन्यू'],
    items: [
      ['ಮಸಾಲೆ ದೋಸೆ ₹60', 'Masala dosa, ₹60', 'मसाला डोसा, ₹60'],
      ['ಇಡ್ಲಿ ವಡೆ ₹45', 'Idli and vada, ₹45', 'इडली वड़ा, ₹45'],
      ['ಕಾಫಿ ₹20', 'Coffee, ₹20', 'कॉफ़ी, ₹20'],
    ],
  },
  'ta-IN': {
    type: 'transit',
    headline: ['The 21G bus to Mylapore', 'मयिलापूर जाने वाली 21G बस'],
    items: [
      ['மயிலாப்பூர் குளம்', 'Mylapore temple tank', 'मयिलापूर मंदिर का तालाब'],
      ['லஸ் கார்னர் வழியாக', 'Goes past Luz Corner', 'लज़ कॉर्नर से होकर'],
      ['பின்புறம் ஏறவும்', 'Get in at the back', 'पीछे से चढ़िए'],
    ],
  },
  'mr-IN': {
    type: 'menu',
    headline: ['A snack stall and its prices', 'नाश्ते का ठेला और दाम'],
    items: [
      ['वडा पाव ₹20', 'Vada pav, ₹20', 'वड़ा पाव, ₹20'],
      ['कटिंग चहा ₹15', 'Half a glass of tea, ₹15', 'कटिंग चाय, ₹15'],
      ['कांदा पोहे ₹30', 'Onion poha, ₹30', 'प्याज़ वाला पोहा, ₹30'],
    ],
  },
  'te-IN': {
    type: 'menu',
    headline: ['A café menu', 'कैफ़े का मेन्यू'],
    items: [
      ['ఇరానీ చాయ్ ₹25', 'Irani chai, ₹25', 'ईरानी चाय, ₹25'],
      ['ఉస్మానియా బిస్కెట్ ₹10', 'Osmania biscuit, ₹10', 'उस्मानिया बिस्कुट, ₹10'],
      ['బన్ మస్కా ₹35', 'Buttered bun, ₹35', 'बन मस्का, ₹35'],
    ],
  },
  'hi-IN': {
    type: 'transit',
    headline: ['Metro exits and the auto booth', 'मेट्रो के गेट और ऑटो बूथ'],
    items: [
      ['गेट 2 · चाँदनी चौक बाज़ार', 'Gate 2, for Chandni Chowk market', 'गेट 2, चाँदनी चौक बाज़ार के लिए'],
      ['प्रीपेड ऑटो बूथ बाईं ओर', 'Prepaid auto booth on the left', 'प्रीपेड ऑटो बूथ बाईं ओर'],
      ['कृपया कतार में चलें', 'Please walk in a line', 'कृपया लाइन में चलें'],
    ],
  },
  'bn-IN': {
    type: 'signboard',
    headline: ['Bookstalls and tea on College Street', 'कॉलेज स्ट्रीट पर किताबें और चाय'],
    items: [
      ['কলেজ স্ট্রিট বইপাড়া', 'College Street bookstalls', 'कॉलेज स्ट्रीट की किताबों की दुकानें'],
      ['ভাঁড়ের চা ₹15', 'Tea in a clay cup, ₹15', 'कुल्हड़ वाली चाय, ₹15'],
      ['সোজা এগিয়ে যান', 'Go straight ahead', 'सीधे आगे जाइए'],
    ],
  },
  'ml-IN': {
    type: 'transit',
    headline: ['The Fort Kochi boat jetty', 'फ़ोर्ट कोच्चि की नाव जेटी'],
    items: [
      ['ഫോർട്ട് കൊച്ചി ബോട്ട് ജെട്ടി', 'Fort Kochi boat jetty', 'फ़ोर्ट कोच्चि नाव जेटी'],
      ['ടിക്കറ്റ് നിരക്ക് ₹6', 'Ticket, ₹6', 'टिकट, ₹6'],
      ['ഓരോ 20 മിനിറ്റിലും ബോട്ട്', 'A boat every 20 minutes', 'हर 20 मिनट में नाव'],
    ],
  },
  'gu-IN': {
    type: 'menu',
    headline: ['A snack shop and its prices', 'फरसाण की दुकान और दाम'],
    items: [
      ['નાયલોન ખમણ ₹60', 'Soft khaman, ₹60', 'नायलॉन खमण, ₹60'],
      ['ફાફડા જલેબી ₹90', 'Fafda and jalebi, ₹90', 'फाफड़ा जलेबी, ₹90'],
      ['મસાલા છાશ ₹20', 'Spiced buttermilk, ₹20', 'मसाला छाछ, ₹20'],
    ],
  },
  'pa-IN': {
    type: 'signboard',
    headline: ['Darbar Sahib is ahead. Food prices below', 'दरबार साहिब आगे है। नीचे खाने के दाम'],
    items: [
      ['ਦਰਬਾਰ ਸਾਹਿਬ 300 ਮੀਟਰ ਅੱਗੇ', 'Darbar Sahib, 300 metres ahead', 'दरबार साहिब, 300 मीटर आगे'],
      ['ਅੰਮ੍ਰਿਤਸਰੀ ਕੁਲਚਾ ₹80', 'Amritsari kulcha, ₹80', 'अमृतसरी कुलचा, ₹80'],
      ['ਮਿੱਠੀ ਲੱਸੀ ₹50', 'Sweet lassi, ₹50', 'मीठी लस्सी, ₹50'],
    ],
  },
  'od-IN': {
    type: 'signboard',
    headline: ['The temple’s east gate, and a snack cart', 'मंदिर का पूर्वी द्वार, और नाश्ते का ठेला'],
    items: [
      ['ଲିଙ୍ଗରାଜ ମନ୍ଦିର ପୂର୍ବ ଦ୍ୱାର', 'Lingaraj Temple, east gate', 'लिंगराज मंदिर, पूर्वी द्वार'],
      ['ଦହିବରା ଆଳୁଦମ ₹40', 'Dahibara aloodum, ₹40', 'दहीबरा आलूदम, ₹40'],
      ['ଏକାମ୍ର କ୍ଷେତ୍ର', 'Ekamra Kshetra, the old town', 'एकाम्र क्षेत्र, पुराना शहर'],
    ],
  },
};
