import { describe, expect, it } from 'vitest';
import type { BridgeTurn, Diary } from '@/types';
import { createCustomDiary, createSeededBengaluruDiary, createSeededDormantChennaiDiary } from '@/lib/storage/seed';
import {
  addPerson,
  addStarterLines,
  appendTry,
  chatLines,
  claimLine,
  createCity,
  CURRENT_SCHEMA_VERSION,
  effectivePersonIds,
  exportBackupJson,
  fixLineMeaning,
  importBackupJson,
  isKnown,
  isUntouchedSample,
  keepNote,
  keepTurnAsLine,
  lineKey,
  linkLinePerson,
  moveChat,
  moveDiaryAcross,
  reassignEncounter,
  recordSaid,
  recordTry,
  softDeleteLine,
  swapTurnSpeaker,
  undoDeleteLine,
  type ChatRecord,
} from '@/lib/storage/sartha';
import { CITIES } from '@/lib/content/people';
import { everyone, linesOf, pastTalksOf, personLabel, whenText } from '@/lib/view';

const OLD_FIELDS: Array<keyof Diary> = ['prepPhrases', 'vocab', 'practiceAttempts', 'pinnedPhraseIds', 'city', 'languageCode', 'createdAt'];

/** A diary someone really used in the earlier app. */
function usedDiary(): Diary {
  const diary = createSeededBengaluruDiary();
  diary.vocab[0].readySolo = true;
  diary.practiceAttempts = [
    {
      id: 'attempt-1',
      vocabId: 'vocab-blr-3',
      targetNative: 'ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ',
      targetRomanized: 'Illi nillisi',
      spokenTranscript: 'ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ',
      masteryProbability: 0.9,
      politenessProbability: 0.9,
      verdict: 'mastered',
      feedbackTip: '',
      timestamp: '2026-12-25T09:00:00.000Z',
    },
  ];
  diary.vocab.push({
    id: 'vocab-lone',
    nativeScript: 'ಬಿಲ್ ಕೊಡಿ',
    romanized: 'Bill kodi',
    english: 'The bill, please',
    context: 'Typed in without a chat.',
    masteryScore: 10,
    attempts: 0,
    createdAt: '2026-12-25T10:00:00.000Z',
  });
  return diary;
}

describe('moving a diary across from the earlier app', () => {
  it('leaves every old field exactly as it was', () => {
    const before = usedDiary();
    const copy = structuredClone(before);
    const after = moveDiaryAcross(before);
    expect(before).toEqual(copy);
    for (const field of OLD_FIELDS) expect(after[field]).toEqual(copy[field]);
    expect(after.encounters.map(({ personId, ...e }) => (void personId, e))).toEqual(copy.encounters);
    expect(after.cityNotes.map(({ personId, ...n }) => (void personId, n))).toEqual(copy.cityNotes);
    expect(after.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
  });

  it('gives no meaning rather than a wrong one, for an early turn that held the local line twice', () => {
    const before = usedDiary();
    const [turn] = before.encounters[0].turns.filter((t) => t.speaker === 'local');
    Object.assign(turn, { nativeScript: 'ಒಂದು ನಿಮಿಷ ಇರಿ', translatedText: 'ಒಂದು ನಿಮಿಷ ಇರಿ', englishMeaning: undefined });
    const line = moveDiaryAcross(before).lines!.find((l) => l.nativeScript === 'ಒಂದು ನಿಮಿಷ ಇರಿ');
    expect(line).toMatchObject({ who: 'them', meaning: {} });
  });

  it('keeps lines from a simulated stranger to practise, without claiming anyone said them or logging real tries', () => {
    const before = usedDiary();
    before.practiceAttempts = [];
    before.encounters.forEach((e) => (e.isSimulated = true));
    before.vocab.forEach((v) => Object.assign(v, { isSimulated: true, readySolo: false }));
    const after = moveDiaryAcross(before);
    for (const v of before.vocab) expect(after.lines!.some((l) => l.nativeScript === v.nativeScript)).toBe(true);
    expect(after.lines!.filter((l) => l.heardAt || l.source === 'them')).toEqual([]);
    expect(after.people!.filter((p) => p.lastTalkedAt)).toEqual([]);
    expect(after.cityNotes).toHaveLength(before.cityNotes.length);
    expect(after.tries).toEqual([]);
  });

  it('gives every saved word, phrase, turn and note a home', () => {
    const before = usedDiary();
    const after = moveDiaryAcross(before);
    const native = after.lines!.map((l) => l.nativeScript.replace(/[.,?!]/g, '').trim());
    const wanted = [
      ...before.vocab.map((v) => v.nativeScript),
      ...before.prepPhrases.map((p) => p.nativeScript),
      ...before.encounters.flatMap((e) => e.turns.map((t) => t.nativeScript)),
    ];
    for (const text of wanted) expect(native).toContain(text.replace(/[.,?!]/g, '').trim());
    const people = new Set(after.people!.map((p) => p.id));
    expect(after.lines!.every((l) => people.has(l.personId))).toBe(true);
    expect(after.cityNotes.every((n) => people.has(n.personId!))).toBe(true);
    expect(after.encounters.every((e) => people.has(e.personId!))).toBe(true);
  });

  it('files the auto ride with auto drivers and keeps who said what', () => {
    const after = moveDiaryAcross(usedDiary());
    const auto = after.people!.find((p) => p.kind === 'auto')!;
    expect(after.encounters[0].personId).toBe(auto.id);
    expect(auto.lastTalkedAt).toBe('2026-12-24T09:43:00.000Z');
    const { heard } = linesOf(after, auto.id);
    expect(heard.find((l) => l.fromId === 'turn-blr-1')).toMatchObject({ who: 'them', source: 'them' });
    expect(heard.find((l) => l.fromId === 'turn-blr-2')).toMatchObject({ who: 'you', source: 'phone' });
  });

  it('turns scores into came through, keep trying, not tried and synthesizes initial v3 tries', () => {
    const after = moveDiaryAcross(usedDiary());
    const stateOf = (native: string) => after.lines!.filter((l) => l.nativeScript === native).map((l) => l.state);
    expect(stateOf('ನಮಸ್ಕಾರ')).toContain('came_through');
    expect(stateOf('ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ')).toContain('came_through');
    expect(stateOf('ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ')).toContain('keep_trying');
    expect(stateOf('ಬಿಲ್ ಕೊಡಿ')).toEqual(['not_tried']);
    expect(after.knownWords).toEqual(expect.arrayContaining(['ನಮಸ್ಕಾರ', 'ಇಲ್ಲಿ', 'ನಿಲ್ಲಿಸಿ']));
    expect(after.knownWords).not.toContain('ಕಡಿಮೆ');
    expect(after.tries!.some((t) => t.lineKey === lineKey('ಇಲ್ಲಿ ನಿಲ್ಲಿಸಿ') && t.how === 'alone')).toBe(true);
    expect(after.tries!.some((t) => t.lineKey === lineKey('ಸ್ವಲ್ಪ ಕಡಿಮೆ ಮಾಡಿ') && t.how === 'missed')).toBe(true);
  });

  it('deduplicates shared lines across people into personIds and fills missing sound.en / sound.hi on v2 -> v3', () => {
    const start = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const [tea, auto, veg] = start.people!;
    // Simulate a legacy v2 diary before schemaVersion 3 with duplicated "ಎಷ್ಟು?" records and missing hi sound
    const v2Diary: Diary = {
      ...start,
      schemaVersion: undefined,
      tries: undefined,
      lines: [
        {
          id: 'dup-1',
          personId: tea.id,
          who: 'you',
          nativeScript: 'ಎಷ್ಟು?',
          sound: { en: 'eshtu?' },
          meaning: { en: 'How much?' },
          state: 'came_through',
          source: 'starter',
          triedAt: '2026-12-26T08:00:00.000Z',
          createdAt: '2026-12-25T08:00:00.000Z',
        },
        {
          id: 'dup-2',
          personId: auto.id,
          who: 'you',
          nativeScript: 'ಎಷ್ಟು?',
          sound: {},
          meaning: { hi: 'कितना?' },
          state: 'not_tried',
          source: 'starter',
          createdAt: '2026-12-25T09:00:00.000Z',
        },
        {
          id: 'dup-3',
          personId: veg.id,
          who: 'you',
          nativeScript: 'ಎಷ್ಟು?',
          sound: {},
          meaning: { en: 'How much?' },
          state: 'not_tried',
          source: 'starter',
          createdAt: '2026-12-25T10:00:00.000Z',
        },
      ],
    };

    const upgraded = moveDiaryAcross(v2Diary);
    expect(upgraded.schemaVersion).toBe(3);
    expect(upgraded.lines).toHaveLength(1);
    const merged = upgraded.lines![0];
    expect(effectivePersonIds(merged)).toEqual([tea.id, auto.id, veg.id]);
    expect(merged.sound.en).toBe('eshtu?');
    expect(merged.sound.hi).toBeTruthy();
    expect(merged.meaning).toEqual({ en: 'How much?', hi: 'कितना?' });
    expect(upgraded.tries).toHaveLength(1);
    expect(upgraded.tries![0]).toMatchObject({ lineKey: lineKey('ಎಷ್ಟು?'), how: 'alone', skill: 'say' });
  });

  it('changes nothing the second time', () => {
    const once = moveDiaryAcross(usedDiary());
    expect(moveDiaryAcross(once)).toBe(once);
  });

  it('survives a diary with missing parts', () => {
    const bare = { ...createCustomDiary({ city: 'Hubballi', stateRegion: '', languageName: 'Kannada', languageCode: 'kn-IN', scriptName: '' }) };
    for (const key of ['vocab', 'cityNotes', 'practiceAttempts', 'prepPhrases', 'encounters'] as const) {
      delete (bare as Partial<Diary>)[key];
    }
    expect(() => moveDiaryAcross(bare)).not.toThrow();
  });

  it('knows a sample nobody touched from one that was used', () => {
    expect(isUntouchedSample(createSeededBengaluruDiary())).toBe(true);
    expect(isUntouchedSample(createSeededDormantChennaiDiary())).toBe(true);
    expect(isUntouchedSample(usedDiary())).toBe(false);
  });
});

describe('keeping a chat', () => {
  const city = () => createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
  const turn = (id: string, speaker: 'user' | 'local', native: string, at = '2026-12-27T10:00:00.000Z'): BridgeTurn => ({
    id,
    speaker,
    originalText: native,
    originalLanguage: 'kn-IN',
    translatedText: native,
    nativeScript: native,
    romanized: '',
    setuIntermediaryNote: '',
    timestamp: at,
  });
  const chatWith = (d: Diary, personId: string): ChatRecord => ({ diaryId: d.id, personId, encounterId: 'enc-1', guessed: true, before: {} });
  const say = (d: Diary, chat: ChatRecord, id: string, who: 'you' | 'them', native: string) =>
    recordSaid(d, chat, {
      personId: chat.personId,
      encounterId: chat.encounterId,
      turn: turn(id, who === 'you' ? 'user' : 'local', native),
      keep: { who, source: who === 'you' ? 'phone' : 'them', meaning: `means ${id}` },
      user: 'en-IN',
    });

  it('starts a new city with people not met yet and shared starter lines deduplicated via personIds', () => {
    const diary = city();
    expect(everyone(diary).map((p) => p.kind)).toEqual(['tea', 'auto', 'veg', 'landlord']);
    expect(diary.lines!.every((l) => !l.heardAt && l.state === 'not_tried')).toBe(true);
    const eshtu = diary.lines!.filter((l) => l.nativeScript === 'ಎಷ್ಟು?');
    expect(eshtu).toHaveLength(1);
    expect(effectivePersonIds(eshtu[0]).length).toBeGreaterThanOrEqual(3);
  });

  it('keeps one line however often it is said, and marks a starter line as heard only with that person', () => {
    const start = city();
    const [tea, auto] = start.people!.map((p) => p.id);
    const shared = linesOf(start, tea).starter.find((l) => l.nativeScript === 'ಎಷ್ಟು?')!;
    const a = say(start, chatWith(start, tea), 't1', 'you', shared.nativeScript);
    const b = say(a.diary, a.chat, 't2', 'you', shared.nativeScript);
    expect(b.diary.lines).toHaveLength(start.lines!.length);
    expect(linesOf(b.diary, tea).heard).toHaveLength(1);
    expect(linesOf(b.diary, auto).heard).toHaveLength(0);
    expect(b.diary.encounters[0].turns).toHaveLength(2);
    expect(b.chat.before[shared.id]).toEqual(shared);
  });

  it('moves a chat to someone else, and back, without losing or doubling anything', () => {
    const start = city();
    const [tea, auto] = start.people!.map((p) => p.id);
    const opening = linesOf(start, tea).starter[0];
    const a = say(start, chatWith(start, tea), 't1', 'you', opening.nativeScript);
    const b = say(a.diary, a.chat, 't2', 'them', 'ಹೊಸ ಮಾತು');
    const moved = moveChat(b.diary, b.chat, auto);
    expect(linesOf(moved.diary, tea).heard).toHaveLength(0);
    expect(linesOf(moved.diary, tea).starter.map((l) => l.nativeScript)).toEqual(
      linesOf(start, tea).starter.map((l) => l.nativeScript)
    );
    expect(moved.diary.lines!.filter((l) => l.nativeScript === opening.nativeScript)).toHaveLength(1);
    expect(chatLines(moved.diary, moved.chat).map((l) => l.nativeScript)).toEqual([opening.nativeScript, 'ಹೊಸ ಮಾತು']);
    expect(moved.diary.people!.find((p) => p.id === tea)!.lastTalkedAt).toBeUndefined();
    const back = moveChat(moved.diary, moved.chat, tea);
    expect(linesOf(back.diary, auto).heard).toHaveLength(0);
    expect(linesOf(back.diary, tea).heard).toHaveLength(2);
    expect(back.diary.lines).toHaveLength(b.diary.lines!.length);
  });

  it('"That was me" gives the line to the user', () => {
    const start = city();
    const tea = start.people![0].id;
    const a = say(start, chatWith(start, tea), 't1', 'them', 'ಒಂದು ಟೀ ಕೊಡಿ');
    const mine = claimLine(a.diary, a.chat, a.lineId!, 't1');
    const heard = linesOf(mine.diary, tea).heard;
    expect(heard).toHaveLength(1);
    expect(heard[0]).toMatchObject({ who: 'you', source: 'self' });
    expect(mine.diary.encounters[0].turns[0].speaker).toBe('user');
  });

  it('blue follows the spoken word, a later miss never takes it away, and sample/catch tries never turn words blue', () => {
    const start = city();
    const tea = linesOf(start, start.people![0].id);
    const opening = tea.starter[0];
    const theirReply = tea.starter.find((l) => l.who === 'them')!;

    // Sample tries (mocked: true) must never record TryRecords or blue words (F24)
    const mockedTry = appendTry(start, { lineId: opening.id, how: 'alone', where: 'practice', mocked: true });
    expect(mockedTry.tries ?? []).toHaveLength(0);
    expect(mockedTry.knownWords ?? []).toHaveLength(0);

    // Catch-it tries record TryRecord(skill: 'catch') without adding blue knownWords (Brand v0.1)
    const caught = appendTry(start, { lineId: theirReply.id, skill: 'catch', how: 'alone', where: 'practice' });
    expect(caught.tries).toHaveLength(1);
    expect(caught.knownWords ?? []).toHaveLength(0);

    const passed = recordTry(start, opening.id, true, []);
    const known = new Set(passed.knownWords);
    expect(isKnown(passed.lines!.find((l) => l.id === opening.id)!, known)).toBe(true);
    const missed = recordTry(passed, opening.id, false, []);
    expect(missed.lines!.find((l) => l.id === opening.id)!.state).toBe('came_through');
    expect(missed.knownWords).toEqual(passed.knownWords);
  });

  it('adds someone once, brings back someone forgotten, and allows two people of the same kind when place differs', () => {
    const start = city();
    const one = addPerson(start, { kind: 'other', label: 'Barber' });
    const two = addPerson(one.diary, { kind: 'other', label: 'Barber' });
    expect(two.personId).toBe(one.personId);
    expect(linesOf(two.diary, one.personId).starter.length).toBeGreaterThan(0);

    const secondTea = addPerson(two.diary, { kind: 'tea', place: 'Indiranagar' });
    const firstTea = start.people!.find((p) => p.kind === 'tea')!;
    expect(secondTea.personId).not.toBe(firstTea.id);
    const createdPerson = secondTea.diary.people!.find((p) => p.id === secondTea.personId)!;
    expect(personLabel(createdPerson, 'en-IN')).toBe('The tea stall · Indiranagar');
  });

  it('keeps a note once', () => {
    const start = city();
    const note = { personId: start.people![0].id, content: 'Shut on Mondays', from: 'person' as const };
    expect(keepNote(keepNote(start, note), note).cityNotes).toHaveLength(1);
  });
});

describe('v3 line management, past talks & portable backup', () => {
  const city = () => createCity(CITIES.find((c) => c.languageCode === 'ta-IN')!);

  it('supports soft-delete + undo, fixMeaning preserving aliases, and cross-person linking', () => {
    let diary = city();
    const [tea, auto] = diary.people!;
    const added = addStarterLines(
      diary,
      tea.id,
      [
        {
          who: 'you',
          nativeScript: 'கொஞ்சம் சைடுல கம்மி பண்ணுங்க',
          meaning: 'Short on the sides, please',
          situation: 'haircut',
        },
        {
          who: 'them',
          nativeScript: 'மேலயும் குறைக்கணுமா?',
          meaning: 'Should I trim the top too?',
          situation: 'haircut',
        },
      ],
      'en-IN'
    );
    diary = added.diary;
    expect(added.added).toBe(2);

    const customLine = diary.lines!.find((l) => l.situation === 'haircut' && l.who === 'you')!;
    expect(customLine.sound.en).toBeTruthy();
    expect(customLine.sound.hi).toBeTruthy();

    // Link line to auto as well
    diary = linkLinePerson(diary, customLine.id, auto.id, true);
    expect(linesOf(diary, auto.id).starter.some((l) => l.id === customLine.id)).toBe(true);

    // Fix meaning -> preserves old lineKey in aliases
    const oldKey = lineKey(customLine.nativeScript);
    diary = fixLineMeaning(diary, customLine.id, {
      nativeScript: 'சைடுல மட்டும் கொஞ்சம் குறைங்க',
      meaning: 'Trim only the sides a little',
      user: 'en-IN',
    });
    const fixed = diary.lines!.find((l) => l.id === customLine.id)!;
    expect(fixed.aliases).toContain(oldKey);
    expect(fixed.meaning.en).toBe('Trim only the sides a little');

    // Soft-delete hides from linesOf; undo restores it
    diary = softDeleteLine(diary, customLine.id);
    expect(linesOf(diary, tea.id).starter.some((l) => l.id === customLine.id)).toBe(false);
    diary = undoDeleteLine(diary, customLine.id);
    expect(linesOf(diary, tea.id).starter.some((l) => l.id === customLine.id)).toBe(true);
  });

  it('swaps turn speaker, keeps unkept turns, and reassigns past encounters', () => {
    let diary = city();
    const [tea, auto] = diary.people!;
    const chat: ChatRecord = { diaryId: diary.id, personId: tea.id, encounterId: 'enc-ta-1', guessed: false, before: {} };
    const t1: BridgeTurn = {
      id: 'turn-1',
      speaker: 'local',
      originalText: 'ஒரு டீ குடுங்க',
      originalLanguage: 'ta-IN',
      translatedText: 'One tea, please',
      nativeScript: 'ஒரு டீ குடுங்க',
      romanized: 'oru tea kudunga',
      setuIntermediaryNote: '',
      timestamp: '2026-12-28T06:00:00.000Z',
    };
    const t2: BridgeTurn = {
      id: 'turn-2',
      speaker: 'local',
      originalText: 'இஞ்சி போடவா?',
      originalLanguage: 'ta-IN',
      translatedText: 'Shall I add ginger?',
      nativeScript: 'இஞ்சி போடவா?',
      romanized: 'inji podava?',
      setuIntermediaryNote: '',
      timestamp: '2026-12-28T06:01:00.000Z',
    };

    diary = recordSaid(diary, chat, {
      personId: tea.id,
      encounterId: 'enc-ta-1',
      turn: t1,
      keep: { who: 'them', source: 'them', meaning: 'One tea, please' },
      user: 'en-IN',
    }).diary;
    // Second turn recorded without auto-keep
    diary = recordSaid(diary, chat, {
      personId: tea.id,
      encounterId: 'enc-ta-1',
      turn: t2,
      user: 'en-IN',
    }).diary;

    expect(pastTalksOf(diary, tea.id, Date.parse('2026-12-28T07:00:00.000Z'))).toHaveLength(1);

    // Swap turn-1 from local -> user
    diary = swapTurnSpeaker(diary, 'enc-ta-1', 'turn-1');
    const swappedTurn = diary.encounters[0].turns.find((t) => t.id === 'turn-1')!;
    expect(swappedTurn.speaker).toBe('user');
    expect(swappedTurn.whoSetBy).toBe('user');

    // Keep unkept turn-2
    const kept = keepTurnAsLine(diary, 'enc-ta-1', 'turn-2', 'en-IN');
    diary = kept.diary;
    expect(kept.lineId).toBeTruthy();
    expect(linesOf(diary, tea.id).heard.some((l) => l.nativeScript === 'இஞ்சி போடவா?')).toBe(true);

    // Reassign encounter to auto
    diary = reassignEncounter(diary, 'enc-ta-1', auto.id);
    expect(diary.encounters[0].personId).toBe(auto.id);
    expect(pastTalksOf(diary, auto.id, Date.parse('2026-12-28T07:00:00.000Z'))).toHaveLength(1);
  });

  it('exports and imports JSON backups losslessly and rejects invalid files', () => {
    let diary = city();
    const teaLine = linesOf(diary, diary.people![0].id).starter[0];
    diary = appendTry(diary, {
      lineId: teaLine.id,
      how: 'alone',
      where: 'practice',
      at: '2026-12-27T10:00:00.000Z',
    });

    const json = exportBackupJson({
      diaries: [diary],
      activeId: diary.id,
      profile: { language: 'hi-IN', loud: false, begun: true },
      exportedAt: '2026-12-28T08:00:00.000Z',
    });

    const restored = importBackupJson(json);
    expect(restored.ok).toBe(true);
    if (restored.ok) {
      expect(restored.activeId).toBe(diary.id);
      expect(restored.profile).toEqual({ language: 'hi-IN', loud: false, begun: true });
      expect(restored.diaries).toHaveLength(1);
      expect(restored.diaries[0].tries).toHaveLength(1);
      expect(restored.diaries[0].knownWords?.length).toBeGreaterThan(0);
    }

    expect(importBackupJson('not json')).toEqual({ ok: false, error: 'invalid_json' });
    expect(importBackupJson(JSON.stringify({ diaries: [{ id: 'x', city: 'Nowhere', languageCode: 'xx-XX' }] }))).toEqual({
      ok: false,
      error: 'invalid_shape',
    });
  });
});

describe('saying when', () => {
  const now = new Date('2026-12-27T12:00:00');
  it('never says कल, which also means tomorrow', () => {
    expect(whenText('2026-12-26T12:00:00', 'en-IN', now)).toBe('Yesterday');
    expect(whenText('2026-12-26T12:00:00', 'hi-IN', now)).not.toContain('कल');
    expect(whenText('2026-10-02T12:00:00', 'en-IN', now)).toBe('October');
  });
});
