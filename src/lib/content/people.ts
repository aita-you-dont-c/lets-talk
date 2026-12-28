import type { Bi, BiKey, LanguageCode, PersonKind } from '@/types/diary';
import { PACKS } from '@/lib/i18n/packs';
import type { CityId, ReaderPack } from '@/lib/i18n/pack';

/** Adds the nine other reader languages to an [en, hi] Bi, from `src/lib/i18n/lang/*`. Not yet checked by native readers. */
function withPacks(base: Bi, pick: (pack: ReaderPack) => string | undefined): Bi {
  const out: Bi = { ...base };
  for (const [key, pack] of Object.entries(PACKS) as Array<[BiKey, ReaderPack | undefined]>) {
    const text = pack && pick(pack);
    if (text !== undefined) out[key] = text;
  }
  return out;
}

export interface KindText {
  name: Bi;
  /** Generic on purpose. Empty when there is nothing honest to say. */
  where: Bi;
  /** Who is speaking, as shown beside their line. */
  they: Bi;
  pretend: Bi;
}

const bi = (en: string, hi: string): Bi => ({ en, hi });
const NOWHERE = bi('', '');
const EACH_TIME = bi('Someone different each time', 'हर बार कोई नया');

/** Jobs, never names. */
export const KINDS: Record<PersonKind, KindText> = {
  tea: {
    name: bi('The tea stall', 'चाय की दुकान'),
    where: NOWHERE,
    they: bi('Seller', 'दुकानदार'),
    pretend: bi('a tea seller', 'चायवाले'),
  },
  auto: {
    name: bi('Auto drivers', 'ऑटोवाले'),
    where: EACH_TIME,
    they: bi('Driver', 'ड्राइवर'),
    pretend: bi('an auto driver', 'ऑटोवाले'),
  },
  guard: {
    name: bi('The guard downstairs', 'नीचे के गार्ड'),
    where: bi('Your building', 'आपकी बिल्डिंग'),
    they: bi('Guard', 'गार्ड'),
    pretend: bi('a guard', 'गार्ड'),
  },
  veg: {
    name: bi('The vegetable cart', 'सब्ज़ी का ठेला'),
    where: NOWHERE,
    they: bi('Seller', 'दुकानदार'),
    pretend: bi('a vegetable seller', 'सब्ज़ीवाले'),
  },
  landlord: {
    name: bi('The landlord', 'मकान मालिक'),
    where: NOWHERE,
    they: bi('Landlord', 'मकान मालिक'),
    pretend: bi('a landlord', 'मकान मालिक'),
  },
  food: {
    name: bi('The lunch place', 'खाने की जगह'),
    where: NOWHERE,
    they: bi('Server', 'परोसने वाले'),
    pretend: bi('a server', 'परोसने वाले'),
  },
  chemist: {
    name: bi('The chemist', 'दवा की दुकान'),
    where: NOWHERE,
    they: bi('Chemist', 'केमिस्ट'),
    pretend: bi('a chemist', 'केमिस्ट'),
  },
  metro: {
    name: bi('Metro staff', 'मेट्रो स्टाफ़'),
    where: EACH_TIME,
    they: bi('Metro staff', 'मेट्रो स्टाफ़'),
    pretend: bi('metro staff', 'मेट्रो कर्मचारी'),
  },
  neighbour: {
    name: bi('The neighbour', 'पड़ोसी'),
    where: NOWHERE,
    they: bi('Neighbour', 'पड़ोसी'),
    pretend: bi('a neighbour', 'पड़ोसी'),
  },
  hotel: {
    name: bi('Hotel desk', 'होटल का रिसेप्शन'),
    where: NOWHERE,
    they: bi('Hotel desk', 'होटल रिसेप्शन'),
    pretend: bi('reception', 'होटल रिसेप्शन'),
  },
  shop: {
    name: bi('The corner shop', 'नुक्कड़ की दुकान'),
    where: NOWHERE,
    they: bi('Shopkeeper', 'दुकानदार'),
    pretend: bi('a shopkeeper', 'दुकानदार'),
  },
  /** General lines (greetings, polite words, numbers) moved from the earlier app. */
  anyone: {
    name: bi('Anyone', 'कोई भी'),
    where: NOWHERE,
    they: bi('They', 'वे'),
    pretend: bi('a local passer-by', 'राहगीर'),
  },
  other: {
    name: bi('Someone', 'कोई और'),
    where: NOWHERE,
    they: bi('They', 'वे'),
    pretend: bi('someone local', 'स्थानीय व्यक्ति'),
  },
};

for (const kind of Object.keys(KINDS) as PersonKind[]) {
  const text = KINDS[kind];
  KINDS[kind] = {
    name: withPacks(text.name, (p) => p.kinds[kind]?.name),
    where: withPacks(text.where, (p) => (text.where.en ? p.kinds[kind]?.where || (text.where === EACH_TIME ? p.eachTime : undefined) : '')),
    they: withPacks(text.they, (p) => p.kinds[kind]?.they),
    pretend: withPacks(text.pretend, (p) => p.kinds[kind]?.pretend),
  };
}

export interface LanguageText {
  name: Bi;
  yours: Bi;
  /** BCP-47 base tag for `lang` attributes. Odia is `or`, though its LanguageCode is `od-IN`. */
  scriptTag: string;
}

const lang = (en: string, hi: string, scriptTag: string): LanguageText => ({
  name: bi(en, hi),
  yours: bi(`Your ${en}`, `आपकी ${hi}`),
  scriptTag,
});

const RAW_LANGUAGES: Record<LanguageCode, LanguageText> = {
  'kn-IN': lang('Kannada', 'कन्नड़', 'kn'),
  'ta-IN': lang('Tamil', 'तमिल', 'ta'),
  'mr-IN': lang('Marathi', 'मराठी', 'mr'),
  'te-IN': lang('Telugu', 'तेलुगु', 'te'),
  'hi-IN': lang('Hindi', 'हिन्दी', 'hi'),
  'bn-IN': lang('Bengali', 'बांग्ला', 'bn'),
  'ml-IN': lang('Malayalam', 'मलयालम', 'ml'),
  'gu-IN': lang('Gujarati', 'गुजराती', 'gu'),
  'pa-IN': lang('Punjabi', 'पंजाबी', 'pa'),
  'od-IN': lang('Odia', 'ओड़िया', 'or'),
};

export const LANGUAGES: Record<LanguageCode, LanguageText> = Object.fromEntries(
  (Object.entries(RAW_LANGUAGES) as Array<[LanguageCode, LanguageText]>).map(([code, text]) => [
    code,
    {
      ...text,
      name: withPacks(text.name, (p) => p.languages[code]?.name),
      yours: withPacks(text.yours, (p) => p.languages[code]?.yours),
    },
  ])
) as Record<LanguageCode, LanguageText>;

export interface CityInfo {
  id: string;
  name: Bi;
  region: string;
  languageCode: LanguageCode;
}

const city = (id: string, en: string, hi: string, region: string, languageCode: LanguageCode): CityInfo => ({
  id,
  name: withPacks(bi(en, hi), (p) => p.cities[id as CityId]),
  region,
  languageCode,
});

/** The first ten ids are the CITY_PRESETS ids, which saved diaries refer to. Don't rename them. */
export const CITIES: CityInfo[] = [
  city('bengaluru-kn', 'Bengaluru', 'बेंगलुरु', 'Karnataka', 'kn-IN'),
  city('chennai-ta', 'Chennai', 'चेन्नई', 'Tamil Nadu', 'ta-IN'),
  city('mumbai-mr', 'Mumbai', 'मुंबई', 'Maharashtra', 'mr-IN'),
  city('hyderabad-te', 'Hyderabad', 'हैदराबाद', 'Telangana', 'te-IN'),
  city('kolkata-bn', 'Kolkata', 'कोलकाता', 'West Bengal', 'bn-IN'),
  city('kochi-ml', 'Kochi', 'कोच्चि', 'Kerala', 'ml-IN'),
  city('delhi-hi', 'Delhi', 'दिल्ली', 'Delhi NCR', 'hi-IN'),
  city('ahmedabad-gu', 'Ahmedabad', 'अहमदाबाद', 'Gujarat', 'gu-IN'),
  city('amritsar-pa', 'Amritsar', 'अमृतसर', 'Punjab', 'pa-IN'),
  city('bhubaneswar-od', 'Bhubaneswar', 'भुवनेश्वर', 'Odisha', 'od-IN'),
  city('mysuru-kn', 'Mysuru', 'मैसूरु', 'Karnataka', 'kn-IN'),
  city('coimbatore-ta', 'Coimbatore', 'कोयंबटूर', 'Tamil Nadu', 'ta-IN'),
  city('pune-mr', 'Pune', 'पुणे', 'Maharashtra', 'mr-IN'),
  city('visakhapatnam-te', 'Visakhapatnam', 'विशाखापत्तनम', 'Andhra Pradesh', 'te-IN'),
  city('thiruvananthapuram-ml', 'Thiruvananthapuram', 'तिरुवनंतपुरम', 'Kerala', 'ml-IN'),
  city('lucknow-hi', 'Lucknow', 'लखनऊ', 'Uttar Pradesh', 'hi-IN'),
  city('jaipur-hi', 'Jaipur', 'जयपुर', 'Rajasthan', 'hi-IN'),
  city('surat-gu', 'Surat', 'सूरत', 'Gujarat', 'gu-IN'),
  city('ludhiana-pa', 'Ludhiana', 'लुधियाना', 'Punjab', 'pa-IN'),
  city('cuttack-od', 'Cuttack', 'कटक', 'Odisha', 'od-IN'),
];
