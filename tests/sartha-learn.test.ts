import { describe, expect, it } from 'vitest';
import type { BridgeTurn, TryRecord } from '@/types';
import { CITIES } from '@/lib/content/people';
import {
  addPerson,
  addStarterLines,
  appendTry,
  createCity,
  fixLineMeaning,
  recordSaid,
  type ChatRecord,
} from '@/lib/storage/sartha';
import { linesOf } from '@/lib/view';
import {
  buildCatchChoices,
  buildPracticeQueue,
  DAY_MS,
  dayBucket,
  enforceAfterTalkCap,
  homeQueueNotice,
  lineSkillStatus,
  personSummary,
  rankTalkSuggestions,
  saidOnceWaiting,
  suggestAfterTalk,
} from '@/lib/learn';

describe('general spaced learning engine (src/lib/learn.ts)', () => {
  it('a line said alone once reads as said once and waiting, not as known, until another IST day', () => {
    let diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const tea = diary.people![0];
    const line = linesOf(diary, tea.id).starter.find((l) => l.who === 'you')!;
    const day1 = '2026-12-26T04:00:00.000Z';
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'practice', at: day1 });
    const sameDay = lineSkillStatus(diary, line, 'say', Date.parse('2026-12-26T10:00:00.000Z'));
    expect(sameDay.stage).toBe('getting_there');
    expect(saidOnceWaiting(sameDay)).toBe(true);
    // Due again the next day: then it is to practise once more, and the rules are unchanged.
    const nextDay = lineSkillStatus(diary, line, 'say', Date.parse('2026-12-27T05:00:00.000Z'));
    expect(nextDay.stage).toBe('getting_there');
    expect(saidOnceWaiting(nextDay)).toBe(false);
    // A peek alone never counts as said once.
    let peeked = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    peeked = appendTry(peeked, { lineId: line.id, how: 'peeked', where: 'practice', at: day1 });
    expect(saidOnceWaiting(lineSkillStatus(peeked, line, 'say', Date.parse('2026-12-26T10:00:00.000Z')))).toBe(false);
  });

  it('buckets calendar days in Asia/Kolkata (IST, UTC+05:30) rather than UTC midnight', () => {
    // 2026-12-27 23:50 IST = 2026-12-27 18:20 UTC
    expect(dayBucket('2026-12-27T18:20:00.000Z')).toBe('2026-12-27');
    // 2026-12-28 00:10 IST = 2026-12-27 18:40 UTC
    expect(dayBucket('2026-12-27T18:40:00.000Z')).toBe('2026-12-28');
  });

  it('prevents same-day gaming: multiple alone tries on Day 1 stay getting_there; 2nd IST day reaches known', () => {
    let diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const tea = diary.people![0];
    const line = linesOf(diary, tea.id).starter.find((l) => l.who === 'you')!;

    const day1Morning = '2026-12-26T04:00:00.000Z'; // 09:30 IST Dec 26
    const day1Night = '2026-12-26T16:30:00.000Z'; // 22:00 IST Dec 26
    const day2Morning = '2026-12-27T04:00:00.000Z'; // 09:30 IST Dec 27

    expect(lineSkillStatus(diary, line, 'say', Date.parse(day1Morning)).stage).toBe('new');

    // Three 'alone' tries on the exact same IST day
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'practice', at: day1Morning });
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'practice', at: day1Night });
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'real', at: day1Night });

    const afterDay1 = lineSkillStatus(diary, line, 'say', Date.parse(day1Night) + 60_000);
    expect(afterDay1.stage).toBe('getting_there');
    expect(afterDay1.aloneDays).toBe(1);
    expect(afterDay1.rung).toBe(1);

    // Peeked try on Day 2 keeps stage at getting_there (still only 1 'alone' day)
    diary = appendTry(diary, { lineId: line.id, how: 'peeked', where: 'practice', at: day2Morning });
    const afterPeek = lineSkillStatus(diary, line, 'say', Date.parse(day2Morning) + 60_000);
    expect(afterPeek.stage).toBe('getting_there');
    expect(afterPeek.aloneDays).toBe(1);
    expect(afterPeek.rung).toBe(1);

    // Real-talk 'alone' try on Day 2 completes the 2nd distinct IST day -> 'known' (rung 2 -> 3 days interval)
    const day2Evening = '2026-12-27T13:00:00.000Z'; // 18:30 IST Dec 27
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'real', at: day2Evening });
    const afterDay2 = lineSkillStatus(diary, line, 'say', Date.parse(day2Evening) + 60_000);
    expect(afterDay2.stage).toBe('known');
    expect(afterDay2.aloneDays).toBe(2);
    expect(afterDay2.rung).toBe(2);
    expect(afterDay2.dueAtMs).toBe(Date.parse(day2Evening) + 3 * DAY_MS);
    expect(afterDay2.isDue).toBe(false);
  });

  it('transitions known lines to rusty after > 14 days past dueAtMs, and handles missed tries immediately', () => {
    let diary = createCity(CITIES.find((c) => c.languageCode === 'ta-IN')!);
    const tea = diary.people![0];
    const line = linesOf(diary, tea.id).starter.find((l) => l.who === 'you')!;

    const d1 = '2026-12-01T05:00:00.000Z';
    const d2 = '2026-12-02T05:00:00.000Z'; // dueAt = Dec 5
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'practice', at: d1 });
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'practice', at: d2 });

    const onDec18 = Date.parse(d2) + (3 + 13) * DAY_MS; // 13 days overdue (<= 14d grace)
    expect(lineSkillStatus(diary, line, 'say', onDec18).stage).toBe('known');

    const onDec20 = Date.parse(d2) + (3 + 15) * DAY_MS; // 15 days overdue (> 14d grace)
    const rusty = lineSkillStatus(diary, line, 'say', onDec20);
    expect(rusty.stage).toBe('rusty');
    expect(rusty.isDue).toBe(true);

    // Refreshing on Dec 20 restores 'known' and climbs to rung 3 (7d interval)
    const d20Iso = new Date(onDec20).toISOString();
    diary = appendTry(diary, { lineId: line.id, how: 'alone', where: 'practice', at: d20Iso });
    const refreshed = lineSkillStatus(diary, line, 'say', onDec20 + 1000);
    expect(refreshed.stage).toBe('known');
    expect(refreshed.rung).toBe(3);

    // A missed try drops rung by 1 and makes dueAtMs immediate
    const d21Iso = new Date(onDec20 + DAY_MS).toISOString();
    diary = appendTry(diary, { lineId: line.id, how: 'missed', where: 'practice', at: d21Iso });
    const afterMiss = lineSkillStatus(diary, line, 'say', Date.parse(d21Iso));
    expect(afterMiss.rung).toBe(2);
    expect(afterMiss.isDue).toBe(true);
  });

  it('preserves TryRecord progression across wording fixes via aliases and unifies shared lines across people', () => {
    let diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const [tea, auto] = diary.people!;
    const eshtu = linesOf(diary, tea.id).starter.find((l) => l.nativeScript === 'ಎಷ್ಟು?')!;

    // Day 1 try via tea stall
    diary = appendTry(diary, {
      lineId: eshtu.id,
      how: 'alone',
      where: 'practice',
      at: '2026-12-26T06:00:00.000Z',
    });

    // User fixes wording slightly -> old lineKey preserved in aliases
    diary = fixLineMeaning(diary, eshtu.id, {
      nativeScript: 'ಒಟ್ಟು ಎಷ್ಟು?',
      meaning: 'How much in total?',
      user: 'en-IN',
    });
    const updatedLine = diary.lines!.find((l) => l.id === eshtu.id)!;

    // Day 2 try -> reaches 'known' for BOTH tea and auto!
    diary = appendTry(diary, {
      lineId: updatedLine.id,
      how: 'alone',
      where: 'real',
      at: '2026-12-27T06:00:00.000Z',
    });

    const finalLine = diary.lines!.find((l) => l.id === eshtu.id)!;
    expect(lineSkillStatus(diary, finalLine, 'say', Date.parse('2026-12-27T07:00:00.000Z')).stage).toBe('known');
    expect(personSummary(diary, tea.id, Date.parse('2026-12-27T07:00:00.000Z')).youCanSay.map((l) => l.id)).toContain(
      finalLine.id
    );
    expect(personSummary(diary, auto.id, Date.parse('2026-12-27T07:00:00.000Z')).youCanSay.map((l) => l.id)).toContain(
      finalLine.id
    );
  });

  it('excludes sample/mocked tries even if injected directly into diary.tries', () => {
    const diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const line = diary.lines![0];
    const fakeTry = {
      id: 'try-sample-1',
      lineKey: line.nativeScript,
      lineId: line.id,
      skill: 'say',
      how: 'alone',
      where: 'practice',
      at: '2026-12-26T06:00:00.000Z',
      mocked: true,
    } as unknown as TryRecord;
    const withFake = { ...diary, tries: [fakeTry] };
    expect(lineSkillStatus(withFake, line, 'say', Date.parse('2026-12-27T06:00:00.000Z')).stage).toBe('new');
  });

  it('works dynamically for an unscripted Barber in Bhubaneswar (od-IN) without any tea script file', () => {
    let diary = createCity({ name: 'Bhubaneswar', languageCode: 'od-IN' });
    const addedPerson = addPerson(diary, { kind: 'other', label: 'Barber', place: 'Saheed Nagar' });
    diary = addedPerson.diary;
    const barberId = addedPerson.personId;

    const prepped = addStarterLines(
      diary,
      barberId,
      [
        { who: 'you', nativeScript: 'ସାଇଡ୍ ଟିକେ ଛୋଟ କରନ୍ତୁ', meaning: 'Short on the sides, please', situation: 'haircut' },
        { who: 'you', nativeScript: 'ଉପରେ ଅଳ୍ପ କାଟନ୍ତୁ', meaning: 'Trim a little on top', situation: 'haircut' },
        { who: 'you', nativeScript: 'କେତେ ଟଙ୍କା ହେଲା?', meaning: 'How much is it?', situation: 'haircut' },
        { who: 'them', nativeScript: 'ଦାଢ଼ି ସେଟ୍ କରିবি କି?', meaning: 'Should I trim the beard too?', situation: 'haircut' },
      ],
      'en-IN'
    );
    diary = prepped.diary;

    const nowMs = Date.parse('2026-12-28T08:00:00.000Z');
    const beforeGo = buildPracticeQueue(diary, { mode: 'before_you_go', personId: barberId, online: true }, nowMs);
    expect(beforeGo.length).toBeLessThanOrEqual(3);
    expect(beforeGo.some((i) => i.kind === 'catch')).toBe(true);
    expect(beforeGo.some((i) => i.kind === 'say')).toBe(true);

    // Offline without cached audio skips Catch-it cleanly
    const offlineGo = buildPracticeQueue(
      diary,
      { mode: 'before_you_go', personId: barberId, online: false, hasCachedAudio: () => false },
      nowMs
    );
    expect(offlineGo.every((i) => i.kind === 'say')).toBe(true);

    // Offline WITH cached audio keeps Catch-it working!
    const cachedGo = buildPracticeQueue(
      diary,
      { mode: 'before_you_go', personId: barberId, online: false, hasCachedAudio: () => true },
      nowMs
    );
    const catchItem = cachedGo.find((i) => i.kind === 'catch')!;
    expect(catchItem).toBeTruthy();
    expect(catchItem.choices).toHaveLength(3);
    expect(new Set(catchItem.choices!.map((c) => c.en)).size).toBe(3);

    // Tonight queue includes dynamic Odia Price-by-ear (`ଟଙ୍କା`) and caps at <= 6
    const tonight = buildPracticeQueue(diary, { mode: 'tonight', online: true }, nowMs);
    expect(tonight.length).toBeLessThanOrEqual(6);
    const priceItem = tonight.find((i) => i.isPriceItem);
    expect(priceItem).toBeTruthy();
    expect(priceItem!.line.nativeScript).toContain('ଟଙ୍କା');
  });

  it('caps auto-kept new lines at <= 2 when unsettled >= 6 while keeping extra turns available', () => {
    let diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const tea = diary.people![0];

    // Put 6 lines into 'getting_there' (1 try each)
    for (const line of diary.lines!.slice(0, 6)) {
      diary = appendTry(diary, {
        lineId: line.id,
        how: 'alone',
        where: 'practice',
        at: '2026-12-27T08:00:00.000Z',
      });
    }

    let chat: ChatRecord = { diaryId: diary.id, personId: tea.id, encounterId: 'enc-cap', guessed: false, before: {} };
    const newPhrases = [
      ['t1', 'user', 'ಶುಂಠಿ ಟೀ ಇದೆಯಾ?', 'Do you have ginger tea?'],
      ['t2', 'local', 'ಬಿಸಿ ಹಾಲು ಇದೆ', 'Hot milk is available'],
      ['t3', 'user', 'ಎರಡು ಬಿಸ್ಕತ್ ಕೊಡಿ', 'Give two biscuits'],
      ['t4', 'local', 'ಇಪ್ಪತ್ತು ರೂಪಾಯಿ ಆಯ್ತು', 'That is twenty rupees'],
    ] as const;

    for (const [id, speaker, native, meaning] of newPhrases) {
      const turn: BridgeTurn = {
        id,
        speaker,
        originalText: speaker === 'user' ? meaning : native,
        originalLanguage: speaker === 'user' ? 'en-IN' : 'kn-IN',
        translatedText: speaker === 'user' ? native : meaning,
        englishMeaning: meaning,
        nativeScript: native,
        romanized: '',
        setuIntermediaryNote: '',
        timestamp: '2026-12-28T08:00:00.000Z',
      };
      const res = recordSaid(diary, chat, {
        personId: tea.id,
        encounterId: 'enc-cap',
        turn,
        keep: { who: speaker === 'user' ? 'you' : 'them', source: speaker === 'user' ? 'phone' : 'them', meaning },
        user: 'en-IN',
      });
      diary = res.diary;
      chat = res.chat;
    }

    const capped = enforceAfterTalkCap(diary, chat, Date.parse('2026-12-28T08:05:00.000Z'));
    const suggestion = suggestAfterTalk(
      capped.diary,
      'enc-cap',
      Date.parse('2026-12-28T08:05:00.000Z'),
      capped.chat
    );
    expect(suggestion.unsettledCount).toBe(6);
    expect(suggestion.capped).toBe(true);
    expect(suggestion.keptLines).toHaveLength(2);
    expect(suggestion.unkeptTurns).toHaveLength(2);
    expect(capped.diary.encounters[0].turns).toHaveLength(4);
  });

  it('ranks context-appropriate live Talk suggestions and computes Home welcome-back / tonight notices', () => {
    let diary = createCity(CITIES.find((c) => c.languageCode === 'kn-IN')!);
    const auto = diary.people!.find((p) => p.kind === 'auto')!;
    const nowMs = Date.parse('2026-12-28T08:00:00.000Z');

    // Opening suggestions start with the auto opener
    const opening = rankTalkSuggestions(diary, auto.id, [], nowMs);
    expect(opening).toHaveLength(3);
    expect(opening[0].meaning.en).toBe('Will you go to the station?');

    // After driver states a high fare ("ನೂರು ರೂಪಾಯಿ" / 100 rupees), negotiation/price lines rank in top 3
    const afterFare = rankTalkSuggestions(
      diary,
      auto.id,
      [{ speaker: 'local', originalText: 'ನೂರು ರೂಪಾಯಿ', nativeScript: 'ನೂರು ರೂಪಾಯಿ', englishMeaning: 'One hundred rupees' }],
      nowMs
    );
    expect(afterFare).toHaveLength(3);
    expect(afterFare.some((l) => /reduce|meter|how much/i.test(l.meaning.en ?? ''))).toBe(true);

    // Home notice: Tonight when a line is due, Welcome back when > 14 days away
    diary = appendTry(diary, {
      lineId: opening[0].id,
      how: 'missed',
      where: 'practice',
      at: '2026-12-28T07:00:00.000Z',
    });
    expect(homeQueueNotice(diary, nowMs)).toEqual({ kind: 'tonight', count: 1 });

    const dormant = { ...diary, lastVisitedAt: '2026-12-01T07:00:00.000Z' };
    expect(homeQueueNotice(dormant, nowMs)).toEqual({ kind: 'welcome_back', count: 3 });

    // Catch choices never duplicate meanings
    const tea = diary.people![0];
    const theirLine = linesOf(diary, tea.id).starter.find((l) => l.who === 'them')!;
    const choices = buildCatchChoices(diary, theirLine, 'seed-1');
    expect(choices).not.toBeNull();
    expect(choices!.choices[choices!.correctIndex]).toEqual(theirLine.meaning);
  });
});
