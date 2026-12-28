import type { BiKey, LineState, MasteryStage, UserLanguage } from '@/types';
import { BI_KEYS, biKey, readerIndex } from './languages';
import { PACKS } from './packs';

/*
 * Every word the app itself says. English and Hindi are the [en, hi] pairs below; the other nine reader
 * languages (Kannada, Tamil, Telugu, Marathi, Bengali, Malayalam, Gujarati, Punjabi, Odia) live in
 * `./lang/<key>.ts`, typed so that every key here must exist there with the same arguments.
 * The user's language is never assumed. All languages avoid gendered forms.
 * None of it has been checked by native readers yet: the Hindi and the nine other languages were
 * written by Claude.
 */
type Text = string | ((...args: never[]) => string);
type Entry<T extends Text = Text> = readonly [en: T, hi: T];
const f = <A extends unknown[]>(en: (...a: A) => string, hi: (...a: A) => string) => [en, hi] as const;

export const STRINGS = {
  // everywhere
  talk: ['Talk', 'बात कीजिए'],
  done: ['Done', 'हो गया'],
  back: ['Back', 'वापस'],
  close: ['Close', 'बंद कीजिए'],
  cancel: ['Cancel', 'रहने दीजिए'],
  add: ['Add', 'जोड़िए'],
  undo: ['Undo', 'वापस लाइए'],
  again: ['Start again', 'फिर शुरू कीजिए'],
  retry: ['Try again', 'फिर कोशिश कीजिए'],
  yes: ['Yes', 'हाँ'],
  no: ['No', 'नहीं'],
  ok: ['OK', 'ठीक है'],
  you: ['You', 'आप'],
  youColon: ['You: ', 'आप: '],
  theySaid: ['They said: ', 'उन्होंने कहा: '],
  today: ['Today', 'आज'],
  yesterday: ['Yesterday', 'कल'],
  lastWeek: ['Last week', 'पिछले हफ़्ते'],
  sampleBanner: ['Sample mode · Not live translations', 'नमूना मोड · लाइव अनुवाद नहीं'],
  missingKey: ['Live translation is not set up on this server.', 'इस सर्वर पर लाइव अनुवाद चालू नहीं है।'],

  // home
  notMet: ['Not met yet', 'अभी मुलाक़ात नहीं हुई'],
  metAlready: ['Talked earlier', 'पहले बात हुई है'],
  startWith: ['Start with', 'शुरू कीजिए'],
  nLines: f((n: number) => (n === 1 ? '1 line to start with' : `${n} lines to start with`), (n: number) => `शुरू करने के लिए ${n} वाक्य`),
  someoneElse: ['Someone else', 'कोई और'],
  addSomeone: ['Add someone', 'किसी को जोड़िए'],
  readSign: ['Read a sign', 'बोर्ड पढ़िए'],
  nobody: ['Nobody around?', 'आसपास कोई नहीं?'],
  tryPretend: f((n: string) => `Practise talking with ${n}`, (n: string) => `${n} से बातचीत का अभ्यास कीजिए`),
  noOne: ['Nobody here yet. Add someone you’ll talk to.', 'अभी यहाँ कोई नहीं है। जिनसे बात करेंगे, उन्हें जोड़िए।'],
  away: f(
    (when: string) => `You were last here in ${when}. Blue is what you could already say.`,
    (when: string) => `यहाँ आपकी पिछली बातचीत ${when} में हुई थी। नीले शब्द आपको पहले से आते हैं।`
  ),
  tonightReady: f(
    (n: number) => (n === 1 ? 'Ready to practise · 1 line' : `Ready to practise · ${n} lines`),
    (n: number) => `अभ्यास के लिए ${n} वाक्य तैयार`
  ),
  welcomeBack: f(
    (city: string, n: number) => `Welcome back to ${city} · ${n === 1 ? '1 line' : `${n} lines`} to refresh`,
    (city: string, n: number) => `${city} में फिर स्वागत है · दोहराने के लिए ${n} वाक्य`
  ),
  saveFailed: ['This phone has no room left, so new lines may not be kept.', 'इस फ़ोन में जगह नहीं बची, इसलिए नए वाक्य शायद सहेजे न जा सकें।'],

  // talk
  showThem: ['Show them', 'उन्हें दिखाइए'],
  type: ['Type', 'लिखिए'],
  start1: ['Just start talking', 'बस बोलना शुरू कीजिए'],
  start2: ['Then pause, and it comes across', 'फिर रुकिए, बात पहुँच जाएगी'],
  start3: ['Lay the phone between you. Their half tells them it translates, and never keeps a voice.', 'फ़ोन दोनों के बीच रखिए। उनकी तरफ़ लिखा है कि यह अनुवाद करता है और आवाज़ नहीं रखता।'],
  hello: ['Hello, this phone translates between us. Please speak, then pause a little.', 'नमस्ते, यह फ़ोन हमारी बात का अनुवाद करता है। बोलिए, फिर थोड़ा रुकिए।'],
  theyTap: ['They can tap an answer on their half: yes, no or a number', 'वे अपनी तरफ़ से जवाब छू सकते हैं: हाँ, नहीं या कोई संख्या'],
  fromTheSign: ['From the sign', 'बोर्ड से'],
  explain: ['Say hello for me', 'मेरी ओर से नमस्ते कहिए'],
  coming: ['Translating…', 'आ रहा है…'],
  stillWorking: ['Still working… Type instead', 'समय लग रहा है… लिखकर बताइए'],
  slowDown: ['A moment. We’re catching up.', 'एक पल रुकिए, बात पहुँच रही है।'],
  sorry: ['Please say that again', 'फिर से कहिए'],
  askAgain: ['Ask again', 'फिर पूछिए'],
  listenAgain: ['Listen again', 'फिर सुनिए'],
  wasMe: ['That was me', 'यह मैंने कहा था'],
  swapSpeaker: ['Swap speaker', 'बोलने वाला बदलिए'],
  whoSaidThat: ['Who said that?', 'यह किसने कहा?'],
  illSay: f((s: string) => `I’ll say: ${s}`, (s: string) => `मैं बोलूँ: ${s}`),
  illSayIt: ['I’ll say it myself', 'मैं ख़ुद बोलूँ'],
  sayThisMyself: ['Say this myself', 'यह वाक्य मैं बोलूँ'],
  likelyLines: ['Likely lines now', 'अभी काम के वाक्य'],
  notCaught: ['We didn’t catch that', 'बात ठीक से सुनाई नहीं दी'],
  both1: ['You both spoke together', 'दोनों साथ में बोल रहे थे'],
  both2: ['One at a time, please say it again.', 'एक-एक करके फिर कहिए।'],
  missedSome: ['Someone spoke while the phone was busy. Say it once more.', 'फ़ोन व्यस्त था, तब कोई बोला। एक बार फिर कहिए।'],
  notCaught2: ['Say it once more, a little closer.', 'थोड़ा पास से एक बार फिर कहिए।'],
  notCrossed: ['That didn’t get across', 'यह बात नहीं पहुँची'],
  imSpeaking: ['I’m speaking', 'अब मैं बोलूँ'],
  theyreSpeaking: ['They’re speaking', 'अब वे बोलें'],
  sayLoud: ['Say it out loud', 'बोलकर सुनाइए'],
  turnThem: ['Turn the screen to them', 'स्क्रीन उनकी तरफ़ कीजिए'],
  showLine: ['Show a line', 'एक वाक्य दिखाइए'],
  showAsk: ['Which line?', 'कौन सा वाक्य?'],
  typeAsk: ['What do you want to say?', 'क्या कहना है?'],
  send: ['Send', 'भेजिए'],
  doneSpeaking: ['Done speaking', 'हो गया, भेजिए'],
  yourLines: ['Or one of your lines', 'या अपना कोई वाक्य'],
  matchingLines: ['Matching lines', 'मिलते-जुलते वाक्य'],
  noLineMatches: ['None of your lines match. Send it and we’ll carry it across.', 'आपके वाक्यों में यह नहीं है। भेजिए, हम पहुँचा देंगे।'],
  stop: ['Stop', 'रोकिए'],

  // the microphone
  micAsk1: ['Sartha needs to hear you both', 'सार्थ को आप दोनों की बात सुननी है'],
  micAskMe: ['Sartha needs to hear you', 'सार्थ को आपकी बात सुननी है'],
  micAsk2: ['Your phone will ask you to allow it. Sartha never keeps a voice.', 'अब फ़ोन माइक की इजाज़त माँगेगा। सार्थ आवाज़ कभी नहीं रखता।'],
  micAllow: ['Turn on the microphone', 'माइक चालू कीजिए'],
  mic1: ['Sartha can’t hear', 'सार्थ तक आवाज़ नहीं पहुँच रही'],
  mic2: [
    'The microphone is off for this app. You can turn it on in your browser’s settings for this page.',
    'इस ऐप के लिए माइक बंद है। ब्राउज़र में इस पेज की सेटिंग से इसे चालू किया जा सकता है।',
  ],
  micNone: ['We can’t find a microphone on this device.', 'इस डिवाइस में माइक नहीं मिला।'],
  typeInstead: ['Type instead', 'लिखकर बताइए'],

  // when it goes wrong
  off1: ['No signal', 'नेटवर्क नहीं है'],
  off2: ['Your lines still work without it.', 'सहेजे हुए वाक्य बिना नेटवर्क के भी दिखा सकते हैं।'],
  off3: ['What you said will go when it’s back. Your lines still work.', 'नेटवर्क आते ही आपकी बात पहुँच जाएगी। सहेजे हुए वाक्य अभी भी दिखा सकते हैं।'],
  lim1: ['That’s all the live talk for today', 'आज की बातचीत की सीमा पूरी हुई'],
  limChat: ['That’s all the live talk for now', 'अभी के लिए बातचीत की सीमा पूरी हुई'],
  lim2: ['Everything so far is kept.', 'अब तक का सब कुछ सहेजा हुआ है।'],
  quiet1: ['Stopped listening', 'सुनना रोक दिया'],
  quiet2: ['It was quiet for a while.', 'थोड़ी देर से कोई नहीं बोला।'],
  numWrong: ['The number came out wrong', 'संख्या बदल गई'],
  numWrong2: ['It wasn’t passed on. Say it once more, or type it.', 'बात आगे नहीं भेजी गई। फिर से कहिए, या लिखकर बताइए।'],
  failed: ['Something went wrong on our side. Try once more.', 'हमारी तरफ़ कुछ गड़बड़ हुई। एक बार फिर कोशिश कीजिए।'],
  noSound: ['There’s no sound right now', 'अभी आवाज़ नहीं आ पा रही'],
  noSoundOffline: ['No signal, so there’s no sound', 'नेटवर्क नहीं है, इसलिए आवाज़ नहीं आएगी'],
  noSoundLimit: ['No more sound today. Your lines are all here', 'आज के लिए आवाज़ की सीमा पूरी हुई। आपके वाक्य यहीं हैं'],

  // a practice chat (formerly pretend)
  pretendTop: f((n: string) => `Practising with ${n}`, (n: string) => `${n} से बातचीत का अभ्यास`),
  pretendNotice: ['Practice chat · Nothing here counts as real talk', 'अभ्यास बातचीत · यह असली बातचीत में नहीं गिनी जाती'],
  canSay: ['You can say', 'इनमें से एक छुइए'],
  tapSays: ['Tap it, and the phone says it for you', 'इसे छुइए, फ़ोन आपके लिए बोल देगा'],
  sayOrTypeOwn: ['Say or type your own line', 'अपना वाक्य बोलिए या लिखिए'],
  speakOwn: ['Speak', 'बोलिए'],
  keepGoing: ['Keep going', 'बात जारी रखिए'],
  pretendEnd: ['That’s how it usually goes.', 'आम तौर पर बात ऐसे ही होती है।'],

  // just now
  justNow: ['Just now', 'अभी-अभी'],
  guessed: ['We guessed who this was.', 'यह हमने अंदाज़े से रखा है।'],
  elsewhere: ['Someone else?', 'किसी और से बात हुई थी?'],
  whoWasIt: ['Who was it?', 'किससे बात हुई थी?'],
  keepTalking: ['Keep talking', 'बात जारी रखिए'],
  saidSelf: ['You said this yourself', 'यह आपने ख़ुद कहा'],
  phoneSaid: ['The phone said this for you', 'यह फ़ोन ने आपके लिए कहा'],
  theySaidThis: f((w: string) => `${w} said this`, (w: string) => `${w} ने कहा`),
  allKept: ['All kept. You can put your phone away.', 'सब सहेज लिया है। अब फ़ोन रख दीजिए।'],
  cappedNote: ['Kept the 2 most useful lines so your list stays manageable.', 'अभी 2 सबसे काम के वाक्य रखे हैं ताकि अभ्यास आसान रहे।'],
  otherTurnsFromTalk: ['Other lines from this talk', 'इस बातचीत के बाकी वाक्य'],
  nothingNew: ['Nothing new to keep this time.', 'इस बार सहेजने को कुछ नया नहीं।'],

  // a person & past talks & line sheet
  goes: ['How it goes', 'बात कैसे होती है'],
  notHeard: ['Not heard here yet', 'ये अभी काम नहीं आए'],
  tryThese: ['Lines to start with', 'शुरू करने के वाक्य'],
  withThemCan: ['With them you can say', 'इनके साथ ये वाक्य आपको आते हैं'],
  withThemNext: ['Next to try', 'आगे आज़माने के लिए'],
  selfRatio: f(
    (self: number, total: number) => `${self} of your ${total} lines said yourself`,
    (self: number, total: number) => `अपने ${total} में से ${self} वाक्य ख़ुद कहे`
  ),
  beforeYouGo: ['Before you go', 'जाने से पहले'],
  pastTalks: ['Past talks', 'पिछली बातचीत'],
  showOlderTalks: f((n: number) => `Show ${n} older`, (n: number) => `${n} पुरानी बातचीत देखिए`),
  turnsSummary: f(
    (turns: number, self: number, lang: string) =>
      self > 0
        ? `${turns === 1 ? '1 line' : `${turns} lines`} · ${self} said in ${lang}`
        : turns === 1
          ? '1 line'
          : `${turns} lines`,
    (turns: number, self: number, lang: string) =>
      self > 0 ? `${turns} बार बात · ${self} बार ${lang} में ख़ुद कहा` : `${turns} बार बात`
  ),
  wasYou: ['Was you', 'यह मैंने कहा था'],
  wasThem: f((who: string) => `Was ${who}`, (who: string) => `यह ${who} ने कहा था`),
  wasThemGeneric: ['Was them', 'यह उन्होंने कहा था'],
  movedToPerson: f((who: string) => `Moved to ${who}.`, (who: string) => `${who} के साथ रख दिया।`),
  keepLine: ['Keep line', 'वाक्य रखिए'],
  lineKept: ['Kept', 'रख लिया'],
  moreLine: ['More about this line', 'इस वाक्य के विकल्प'],
  hearSlowly: ['Hear slowly', 'धीरे सुनिए'],
  playingAudio: ['Playing…', 'सुना रहे हैं…'],
  fixMeaning: ['Fix meaning', 'मतलब सुधारिए'],
  fixAsk: ['What did you mean to say?', 'सही मतलब क्या है?'],
  whatDidTheyMean: ['What did they mean?', 'उनका सही मतलब क्या है?'],
  fixSave: ['Update line', 'सुधार सहेजिए'],
  updatingLine: ['Updating…', 'सुधार रहे हैं…'],
  lineUpdated: ['Line updated.', 'वाक्य सुधर गया।'],
  alsoUseWith: ['Also use with…', 'इनके साथ भी काम आएगा…'],
  deleteLine: ['Delete line', 'वाक्य हटाइए'],
  lineRemoved: ['Line removed', 'वाक्य हटा दिया'],
  told: ['They told you', 'उन्होंने बताया'],
  fromSign: f((when: string) => `The sign, ${when}`, (when: string) => `बोर्ड से, ${when}`),
  fromThem: f((who: string, when: string) => `${who} said, ${when}`, (who: string, when: string) => `${who} ने बताया, ${when}`),
  savedEarlier: ['Saved earlier', 'पहले सहेजा हुआ'],
  practise: ['Practise', 'अभ्यास'],
  forget: ['Forget them', 'इन्हें हटाइए'],
  forgot: ['Forgotten. Your words stay with you.', 'हटा दिया। आपके शब्द आपके पास हैं।'],
  gettingLines: ['Getting a few lines ready…', 'कुछ वाक्य तैयार हो रहे हैं…'],
  skipAndOpen: ['Skip for now', 'अभी छोड़िए'],
  prepSituation: ['Prepare for a situation…', 'किसी स्थिति की तैयारी कीजिए…'],
  prepAsk: ['What do you need to talk about?', 'किस बारे में बात करनी है?'],
  prepSituationPlaceholder: ['Such as asking about hours or price', 'जैसे समय या दाम पूछना'],
  prepGet: ['Get lines', 'वाक्य लाइए'],
  prepEveryday: ['Suggest 4 more everyday lines', 'रोज़मर्रा के 4 और वाक्य सुझाएँ'],
  alreadyHaveLines: ['You already have those lines.', 'ये वाक्य पहले से आपके पास हैं।'],
  noMoreLines: ['We couldn’t get more lines just now.', 'अभी और वाक्य नहीं आ सके।'],

  // someone new
  who: ['Who will you talk to?', 'किससे बात करनी है?'],
  whoPlaceholder: ['A job, such as barber', 'काम, जैसे नाई'],
  whoNote: ['A job is enough. No need for a name.', 'काम बताना काफ़ी है, नाम की ज़रूरत नहीं।'],
  commonPeople: ['Or pick someone common', 'या आम लोगों में से चुनिए'],
  placeLabel: ['Place or area (optional)', 'जगह या इलाक़ा (ज़रूरी नहीं)'],
  placePlaceholder: ['Such as Indiranagar', 'जैसे इंदिरानगर'],
  situationLabel: ['What do you need to talk about? (optional)', 'किस बारे में बात करनी है? (ज़रूरी नहीं)'],
  situationPlaceholder: ['Such as short on the sides', 'जैसे साइड से छोटे बाल'],

  // practise
  tonightTitle: ['Practise', 'आज का अभ्यास'],
  toPerson: f((who: string) => `To ${who}`, (who: string) => `${who} से`),
  showSound: ['Show sound', 'उच्चारण देखिए'],
  showFullLine: ['Show full line', 'पूरा वाक्य देखिए'],
  sayInHead: ['Can’t speak right now? Say it in your head', 'अभी बोलना मुश्किल हो तो मन में बोलिए'],
  gotIt: ['Got it', 'याद आ गया'],
  notYet: ['Not yet', 'अभी नहीं'],
  yesGotIt: ['Yes, got it', 'हाँ, ठीक था'],
  recalledAlone: ['Got it — recalled on your own', 'बढ़िया — बिना देखे याद रहा'],
  notedTryAloud: ['Noted. Try saying it out loud next time', 'ठीक है। अगली बार बोलकर आज़माइए'],
  uncertainAsk: ['Couldn’t tell clearly. Did it come out right?', 'आवाज़ साफ़ नहीं आई। क्या बात ठीक निकली?'],
  weHeardLine: f((h: string) => `We heard “${h}”.`, (h: string) => `हमें “${h}” सुनाई दिया।`),
  recallPrompt: ['Say it in their language, or peek first', 'उनकी भाषा में बोलिए, या पहले झलक देखिए'],
  tapHearToListen: ['Tap Hear it to listen, then pick what they meant', 'सुनिए दबाकर सुनें, फिर सही मतलब चुनें'],
  noLinesToPractise: ['No lines to practise here yet.', 'अभी अभ्यास के लिए कोई वाक्य नहीं है।'],
  offlineCatchOnly: ['No signal, and this line’s sound isn’t saved on your phone yet.', 'नेटवर्क नहीं है, और इस वाक्य की आवाज़ अभी फ़ोन पर सहेजी नहीं है।'],
  catchPrompt: ['Listen, then pick what they meant', 'सुनिए, फिर सही मतलब चुनिए'],
  catchRight: ['Got it. You caught what they meant', 'बढ़िया, मतलब समझ में आ गया'],
  catchWrong: ['Not quite. Listen slowly and try once more', 'यह नहीं। धीरे सुनिए और फिर चुनिए'],
  playAgain: ['Play again', 'फिर सुनिए'],
  hear: ['Hear it', 'सुनिए'],
  slower: ['Hear it slower', 'धीरे सुनिए'],
  say: ['Say it', 'बोलिए'],
  tryAgain: ['Try again', 'फिर बोलिए'],
  sayAgain: ['Say it again', 'फिर बोलिए'],
  next: ['Next line', 'अगला वाक्य'],
  finish: ['Finish', 'पूरा हुआ'],
  leave: ['Leave it for today', 'आज रहने दीजिए'],
  countOf: f((a: number, b: number) => `${a} of ${b}`, (a: number, b: number) => `${b} में से ${a}`),
  idle: ['Listen, then say it', 'पहले सुनिए, फिर बोलिए'],
  listen: ['Listen', 'सुनिए'],
  yourTurn: ['Your turn. We’re listening', 'अब आप बोलिए, हम सुन रहे हैं'],
  checking: ['One moment…', 'एक पल…'],
  nowYou: ['Now you', 'अब आपकी बारी'],
  heardNothing: ['We didn’t hear anything. Try a little closer to the phone', 'कुछ सुनाई नहीं दिया। फ़ोन के थोड़ा पास बोलिए'],
  cameThrough: ['Got it. That came through', 'बढ़िया, बात समझ में आ गई'],
  already: ['You’ve said this one', 'यह आप पहले कह चुके हैं'],
  catchIt: ['You’ll hear this one. No need to say it', 'यह आपको सुनाई देगा। बोलना ज़रूरी नहीं'],
  missed: f((h: string, w: string) => `We heard “${h}”. Try “${w}”`, (h: string, w: string) => `हमें “${h}” सुनाई दिया। “${w}” बोलिए`),
  otherLine: ['We heard something else. Listen once, then try again', 'हमें कुछ और सुनाई दिया। एक बार सुनिए, फिर बोलिए'],
  missedPart: f((w: string) => `Almost. Try “${w}” once more`, (w: string) => `बस थोड़ा और। “${w}” फिर बोलिए`),
  asks: f((w: string) => `${w} asks`, (w: string) => `${w} पूछते हैं`),
  says: f((w: string) => `${w} says`, (w: string) => `${w} कहते हैं`),
  endTitle: ['Next time you see them', 'अगली बार मिलें तो'],
  tonightEndTitle: ['Done for now', 'अभी का अभ्यास पूरा हुआ'],
  endSub: ['Try the blue ones on them.', 'नीले वाले बोलकर देखिए।'],
  endSubNone: ['No hurry. They’ll be here when you want them.', 'कोई जल्दी नहीं। जब चाहें, यहीं मिलेंगे।'],
  redo: ['Go again', 'फिर से'],

  // every line
  find: ['Find by sound or meaning', 'शब्द या मतलब से खोजिए'],
  noFind: ['Nothing kept that matches.', 'ऐसा कुछ नहीं मिला।'],
  noWords: ['Words you hear and say will gather here.', 'सुने और बोले हुए शब्द यहाँ जमा होंगे।'],
  backToCity: f((city: string) => `Back to ${city}`, (city: string) => `${city} पर वापस चलिए`),

  // cities and settings
  settings: ['Cities and settings', 'शहर और सेटिंग'],
  whereAreYou: ['Where are you?', 'आप कहाँ हैं?'],
  anotherCity: ['Another city', 'दूसरा शहर'],
  whichCity: ['Which city?', 'कौन सा शहर?'],
  cityNotListed: ['My city isn’t here', 'मेरा शहर यहाँ नहीं है'],
  cityName: ['City', 'शहर'],
  spokenThere: ['What do people speak there?', 'वहाँ लोग कौन सी भाषा बोलते हैं?'],
  youRead: ['You read', 'पढ़ने की भाषा'],
  readsThat: ['You already speak Hindi. Pick a city where people speak something else.', 'हिन्दी तो आपको आती ही है। ऐसा शहर चुनिए जहाँ कोई और भाषा बोली जाती हो।'],
  voice: ['Voice', 'आवाज़'],
  loud: ['Say translations out loud', 'अनुवाद बोलकर सुनाइए'],
  loudNote: ['After you’ve both paused.', 'जब दोनों चुप हों, तब।'],
  on: ['On', 'चालू'],
  off: ['Off', 'बंद'],
  kept: ['What’s kept', 'क्या रखा जाता है'],
  keptText: [
    'The words you both said, and what job the other person does. They stay on this phone. Sartha never keeps a voice or a photo.',
    'आप दोनों के कहे शब्द, और सामने वाले का काम। ये इसी फ़ोन पर रहते हैं। सार्थ आवाज़ या फ़ोटो कभी नहीं रखता।',
  ],
  sentText: [
    'To translate, speech, text and photos are sent to Sarvam AI. We don’t control what they keep.',
    'अनुवाद के लिए आवाज़, लिखे शब्द और फ़ोटो Sarvam AI को भेजे जाते हैं। वहाँ क्या रखा जाता है, यह हमारे हाथ में नहीं है।',
  ],
  backupHeading: ['Backup', 'बैकअप'],
  backupMergeNote: [
    'Bringing back a copy merges its cities and lines with what is already on this phone.',
    'पुरानी कॉपी वापस लाने पर वह इस फ़ोन के मौजूदा शहरों और वाक्यों के साथ जुड़ जाती है।',
  ],
  saveCopy: ['Save a copy', 'एक कॉपी सहेजिए'],
  bringBackCopy: ['Bring back a copy', 'पुरानी कॉपी वापस लाइए'],
  copySaved: ['Copy saved to your files.', 'फ़ाइल सहेज ली गई।'],
  copyRestored: ['Copy brought back.', 'बैकअप वापस जुड़ गया।'],
  copyBad: ['That file didn’t look like a Sartha copy.', 'यह फ़ाइल सार्थ का बैकअप नहीं लगी।'],
  deleteAll: ['Delete everything', 'सब कुछ मिटाइए'],
  deleteAsk: ['Delete every city, person and line on this phone? This can’t be undone.', 'इस फ़ोन से हर शहर, व्यक्ति और वाक्य मिटा दें? इसे वापस नहीं लाया जा सकता।'],
  deleteYes: ['Yes, delete it all', 'हाँ, सब मिटा दीजिए'],
  about: ['About Sartha', 'सार्थ के बारे में'],
  moreHeading: ['More', 'और जानकारी'],
  aboutText: [
    'Sartha is a Sanskrit word for a company of travellers. It also means “having meaning”.',
    'सार्थ यानी साथ चलने वाले यात्रियों का दल। इसका एक अर्थ “अर्थ वाला” भी है।',
  ],
  aboutHow: [
    'It hears, translates, speaks and reads signs with Sarvam AI. It can mishear, so check anything that matters, such as a price.',
    'यह Sarvam AI की मदद से सुनता, अनुवाद करता, बोलता और बोर्ड पढ़ता है। सुनने में चूक हो सकती है, इसलिए दाम जैसी ज़रूरी बातें जाँच लीजिए।',
  ],
  fontNote: ['Set in Anek, under the SIL Open Font License.', 'फ़ॉन्ट: Anek, SIL Open Font License के तहत।'],

  // read a sign
  point: ['Read a sign, menu or board', 'बोर्ड, मेन्यू या साइन पढ़िए'],
  exampleSign: ['Example sign', 'उदाहरण बोर्ड'],
  sampleSignNote: ['Example sign · Not saved to your people', 'उदाहरण बोर्ड · लोगों के साथ सहेजा नहीं जाता'],
  shoot: ['Take a photo', 'फ़ोटो लीजिए'],
  choosePhoto: ['Choose a photo', 'फ़ोटो चुनिए'],
  trySign: ['Try a sample sign', 'नमूने का बोर्ड आज़माइए'],
  reading: ['Reading…', 'पढ़ रहे हैं…'],
  stillReading: ['Still reading…', 'अभी पढ़ रहे हैं…'],
  itSays: ['It says', 'इसमें लिखा है'],
  photoLoose: ['Sartha doesn’t keep the photo.', 'सार्थ फ़ोटो नहीं रखता।'],
  signFailed: ['We couldn’t read that. Try closer, with more light.', 'यह पढ़ा नहीं जा सका। थोड़ा पास से, ज़्यादा रोशनी में लीजिए।'],
  signBig: ['That photo is too large. Try another.', 'यह फ़ोटो बहुत बड़ी है। दूसरी लीजिए।'],
  askAbout: ['Ask about it', 'इसके बारे में पूछिए'],
  keepWith: f((n: string) => `Keep with ${n}`, (n: string) => `${n} के साथ रखिए`),
  keepWithSomeone: ['Keep with…', 'किसके साथ रखें…'],
  pickPersonForSign: ['Who is this sign for?', 'यह बोर्ड किसके लिए है?'],

  // first open
  tagline: ['Learn a city by talking to it.', 'शहर से बातें कीजिए, शहर को जानिए।'],
  promise: [
    'Put your phone between you and someone. You each speak your own language. Sartha carries it across, and keeps the words for you.',
    'फ़ोन को अपने और सामने वाले के बीच रखिए। दोनों अपनी-अपनी भाषा में बोलिए। सार्थ बात पहुँचाता है, और शब्द आपके लिए सहेजता है।',
  ],
  youreIn: ['You’re in', 'आपका शहर'],
  begin: ['Start', 'शुरू कीजिए'],
  choose: ['Choose', 'चुनिए'],
  firstDone: ['That’s all there is to it', 'बस, इतना ही है'],
  firstDone2: ['For real, lay the phone between you. Their half turns to face them, and you both just talk.', 'असली बातचीत में फ़ोन दोनों के बीच रखिए। उनका हिस्सा उनकी तरफ़ घूम जाता है, और दोनों बस बोलते हैं।'],
  sayOne: ['Say one yourself', 'ख़ुद बोलकर देखिए'],
  goTo: f((city: string) => `Go to ${city}`, (city: string) => `${city} चलिए`),

  // Home, first run and progress (UX fixes 1, 2, 6)
  firstAsk: ['Someone in front of you?', 'सामने कोई है?'],
  firstTalk: f((who: string) => `Yes — talk with ${who}`, (who: string) => `हाँ — ${who} से बात कीजिए`),
  homeCanSay: f((n: number) => `Can say ${n}`, (n: number) => `${n} बोल सकते हैं`),
  homeCanFollow: f((n: number) => `Can follow ${n}`, (n: number) => `${n} समझ सकते हैं`),
  homeToPractise: f((n: number) => `${n} to practise`, (n: number) => `${n} का अभ्यास बाकी`),
  recapTitle: ['Just now, in practice', 'अभी-अभी, अभ्यास में'],
  recapKept: f((n: number) => (n === 1 ? '1 line kept' : `${n} lines kept`), (n: number) => `${n} वाक्य रखे गए`),
  recapAlone: f((n: number) => `${n} said on your own`, (n: number) => `${n} बिना देखे बोले गए`),
  recapPeeked: f((n: number) => `${n} with a peek`, (n: number) => `${n} देखकर बोले गए`),
  recapMissed: f((n: number) => `${n} to try again`, (n: number) => `${n} फिर से आज़माने हैं`),
  recapNote: ['Practice doesn’t count as real talk.', 'अभ्यास असली बातचीत में नहीं गिना जाता।'],
  practiceMark: ['from practice', 'अभ्यास से'],
  homeSaidOnce: f((n: number) => `${n} said on your own · again tomorrow`, (n: number) => `${n} बिना देखे बोले · कल फिर`),
  lineSaidOnce: ['Said once · again tomorrow', 'एक बार बोला गया · कल फिर'],
  railUsage: ['Usage', 'इस्तेमाल'],
  railSample: [' (sample answers, no credits)', ' (नमूना जवाब, कोई क्रेडिट नहीं)'],
  railToday: ['Today', 'आज'],
  railSession: ['This session', 'इस सत्र में'],
  railOf: f((used: number, cap: number) => `${used} of ${cap}`, (used: number, cap: number) => `${cap} में से ${used}`),
  railSpeed: ['Half take under / nearly all', 'आधे इससे कम / लगभग सभी'],
  railCache: ['Answered from cache', 'कैश से जवाब'],
  railByProduct: ['Calls by product', 'हर प्रोडक्ट की कॉल'],
  railLatest: ['Latest calls', 'हाल की कॉल'],
  railCached: ['cache', 'कैश'],
  railWarning: [' · warning', ' · चेतावनी'],
  railSpeech: ['Speech to text', 'बोली से लिखाई'],
  railChat: ['Translation and chat', 'अनुवाद और बातचीत'],
  railVoice: ['Voice', 'आवाज़'],
  railTranslations: ['Translations', 'अनुवाद'],
  railSigns: ['Signs', 'बोर्ड'],
  readSignHint: ['Can’t read something? Point the camera', 'कुछ पढ़ नहीं पा रहे? कैमरा उस पर कीजिए'],

  // practice chat, Practise and Talk (UX fixes 3–5)
  whatDidTheySay: ['What did they say?', 'उन्होंने क्या कहा?'],
  theyMeant: ['They meant: ', 'मतलब: '],
  recallShort: ['Say it in their language', 'उनकी भाषा में बोलिए'],
  or: [' or ', ' या '],
} as const satisfies Record<string, Entry>;

export type StringKey = keyof typeof STRINGS;
export type StringArgs<K extends StringKey> = (typeof STRINGS)[K][0] extends (...a: infer A) => string ? A : [];

/** A UI string in the reader's language. Falls back to English if a key is ever missing. */
export function translate<K extends StringKey>(language: UserLanguage, key: K, ...args: StringArgs<K>): string {
  const lang = biKey(language);
  let value: unknown;
  if (lang === 'hi') value = STRINGS[key]?.[1];
  else if (lang !== 'en') value = PACKS[lang]?.strings[key];
  if (value === undefined || value === '') value = STRINGS[key]?.[0];
  if (typeof value === 'function') return (value as (...a: unknown[]) => string)(...args);
  return typeof value === 'string' ? value : String(key);
}

/** Text in all 11 reader languages, ordered as READER_LANGUAGES: index 0 = English, 1 = Hindi. */
export type Eleven = readonly [en: string, hi: string, kn: string, ta: string, te: string, mr: string, bn: string, ml: string, gu: string, pa: string, od: string];

/** Picks from an 11-tuple (or a legacy [en, hi] pair): reader -> English. */
export const pickEleven = (values: readonly string[], user: UserLanguage): string => values[readerIndex(user)] || values[0];

const eleven = (en: string, hi: string, pick: (k: BiKey) => string | undefined): Eleven =>
  BI_KEYS.map((k) => (k === 'en' ? en : k === 'hi' ? hi : pick(k) || en)) as unknown as Eleven;

/** Ordered as READER_LANGUAGES: `[0]` English and `[1]` Hindi stay where the older [en, hi] pairs had them. */
export const LINE_STATES: Record<LineState, Eleven> = {
  came_through: eleven('Came through', 'समझ में आया', (k) => PACKS[k]?.lineStates.came_through),
  keep_trying: eleven('Keep trying', 'कोशिश जारी', (k) => PACKS[k]?.lineStates.keep_trying),
  not_tried: eleven('Not tried', 'बाकी है', (k) => PACKS[k]?.lineStates.not_tried),
};

export const MASTERY_STAGES: Record<MasteryStage, Eleven> = {
  new: eleven('Not tried', 'बाकी है', (k) => PACKS[k]?.masteryStages.new),
  getting_there: eleven('Getting there', 'सीख रहे हैं', (k) => PACKS[k]?.masteryStages.getting_there),
  known: eleven('Known', 'आता है', (k) => PACKS[k]?.masteryStages.known),
  rusty: eleven('Refresh', 'दोहराइए', (k) => PACKS[k]?.masteryStages.rusty),
};

export const lineStateLabel = (state: LineState, user: UserLanguage) => pickEleven(LINE_STATES[state], user);
export const masteryStageLabel = (stage: MasteryStage, user: UserLanguage) => pickEleven(MASTERY_STAGES[stage], user);
