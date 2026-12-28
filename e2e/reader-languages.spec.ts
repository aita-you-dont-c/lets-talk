import type { Diary, UserLanguage } from '../src/types';
import { translate } from '../src/lib/i18n/strings';
import { PACKS } from '../src/lib/i18n/packs';
import { READER_LANGUAGES } from '../src/lib/i18n/languages';
import { soundFor } from '../src/lib/script';
import { city, expect, lineId, personId, test } from './support';

/* Fix #7: the app can be read in English or any of the ten Indian languages it teaches. Sample mode only. */

const ta = PACKS.ta!;
const TEA_NATIVE = 'ಒಂದು ಟೀ ಕೊಡಿ';

test('You read lists 11 languages in their own scripts; Tamil + Bengaluru shows Home and the tea stall in Tamil', async ({ app }) => {
  await app.open('/');
  await app.phone.getByRole('button', { name: /You read/ }).click();
  await expect(app.phone.locator('#reader')).toBeVisible();
  const radios = app.phone.getByRole('radio');
  await expect(radios).toHaveCount(11);
  for (const reader of READER_LANGUAGES) {
    await expect(app.phone.getByRole('radio', { name: new RegExp(reader.own) })).toBeVisible();
  }
  await app.phone.getByRole('radio', { name: /தமிழ்/ }).click();

  // Back on the first screen, in Tamil.
  await expect(app.phone.locator('#start')).toBeVisible();
  await expect(app.phone).toContainText(translate('ta-IN', 'tagline'));
  await expect(app.phone.locator('#start')).toContainText('தமிழ்');

  // Chennai speaks Tamil, so it is not offered; Bengaluru is, in Tamil letters.
  await app.button(new RegExp(translate('ta-IN', 'youreIn'))).click();
  await expect(app.phone).toContainText(ta.cities['bengaluru-kn']);
  await expect(app.phone).not.toContainText(ta.cities['chennai-ta']);
  await app.phone.getByRole('button', { name: new RegExp(ta.cities['bengaluru-kn']) }).click();
  await app.button(translate('ta-IN', 'begin')).click();

  // Home, in Tamil.
  await expect(app.phone.locator('#home')).toBeVisible();
  await expect(app.phone.locator('#home')).toContainText(ta.cities['bengaluru-kn']);
  await expect(app.phone.locator('#home')).toContainText(ta.kinds.tea.name);
  expect(await app.page.evaluate(() => document.documentElement.lang)).toBe('ta');

  // The tea stall: a starter line's meaning in Tamil, its sound in Tamil letters.
  const diary = await app.diary();
  await app.at(`/person/${personId(diary, 'tea')}`);
  const row = app.phone.locator('.ln', { hasText: TEA_NATIVE }).first();
  await expect(row.locator('.mn')).toHaveText(ta.meanings.tea);
  await expect(row.locator('.snd')).toHaveText(soundFor(TEA_NATIVE, 'kn-IN', 'ta-IN'));
  await expect(row.locator('.snd')).toHaveText(/[\u0B80-\u0BFF]/);
  await expect(row.locator('.snd')).not.toHaveText(/[\u0C80-\u0CFF]/);
});

test('English and Hindi readers see the tea stall as before', async ({ app }) => {
  const diary = city();
  await app.open(`/person/${personId(diary, 'tea')}`, { diaries: [diary] });
  let row = app.phone.locator('.ln', { hasText: TEA_NATIVE }).first();
  await expect(row.locator('.mn')).toHaveText('One tea, please');
  await expect(row.locator('.snd')).toHaveText('ondu tea kodi');

  await app.page.evaluate(() => {
    const profile = JSON.parse(localStorage.getItem('sartha_profile_v1') ?? '{}');
    localStorage.setItem('sartha_profile_v1', JSON.stringify({ ...profile, language: 'hi-IN' }));
  });
  await app.page.reload();
  row = app.phone.locator('.ln', { hasText: TEA_NATIVE }).first();
  await expect(row.locator('.mn')).toHaveText('एक चाय दीजिए');
  await expect(row.locator('.snd')).toHaveText('ओंदु टी कोडि');
});

test('Settings lists all 11 reader languages', async ({ app }) => {
  await app.open('/place', { diaries: [city()] });
  const group = app.phone.getByRole('radiogroup', { name: 'You read' });
  await expect(group.getByRole('radio')).toHaveCount(11);
  await group.getByRole('radio', { name: /ಕನ್ನಡ/ }).click();
  // A Kannada reader in Bengaluru: nothing to translate, so Settings says so in Kannada.
  await expect(app.phone).toContainText(PACKS.kn!.strings.readsThat);
});

test('old saved { en, hi } data shows no blank meaning for a Tamil reader', async ({ app }) => {
  const fresh = city();
  // Saved by v2/v3: two languages only, no schema version.
  const old: Diary = {
    ...fresh,
    schemaVersion: undefined,
    tries: undefined,
    lines: fresh.lines!.map((l) => ({ ...l, meaning: { en: l.meaning.en, hi: l.meaning.hi }, sound: { en: l.sound.en, hi: l.sound.hi } })),
  };
  await app.open(`/person/${personId(old, 'tea')}`, { diaries: [old], language: 'ta-IN' });
  const meanings = app.phone.locator('.ln .mn');
  await expect(meanings.first()).toBeVisible();
  const texts = await meanings.allTextContents();
  expect(texts.length).toBeGreaterThan(2);
  for (const text of texts) expect(text.trim()).not.toBe('');
  await expect(app.phone.locator('.ln', { hasText: TEA_NATIVE }).first().locator('.mn')).toHaveText(ta.meanings.tea);
  const sounds = await app.phone.locator('.ln .snd').allTextContents();
  for (const sound of sounds) expect(sound.trim()).not.toBe('');
});

test('a Tamil reader in Chennai is asked for another city', async ({ app }) => {
  await app.open('/', { diaries: [city('Chennai')], language: 'ta-IN' });
  await expect(app.phone.locator('#newcity')).toBeVisible();
  await expect(app.phone).toContainText(ta.strings.readsThat);
  await expect(app.phone).not.toContainText(ta.cities['chennai-ta']);
  await expect(app.phone).toContainText(ta.cities['bengaluru-kn']);
});

test('a Tamil reader sees the Home first question, the practice-chat check and Practise in Tamil', async ({ app }) => {
  const diary = city();
  const tea = personId(diary, 'tea');
  const s = ta.strings;

  // Home: the first-run question and its answer button.
  await app.open('/', { diaries: [diary], language: 'ta-IN' });
  const home = app.phone.locator('#home');
  await expect(home.getByRole('heading', { name: s.firstAsk })).toBeVisible();
  await expect(home).not.toContainText('Someone in front of you?');
  await expect(home.locator('.btn').filter({ hasText: `${s.firstTalk('').split(' — ')[0]} — ` })).toHaveCount(1);
  await expect(home).not.toContainText('Yes — talk with');

  // Practice chat: their reply asks "What did they say?" in Tamil.
  await app.open(`/talk/${tea}/pretend`, { diaries: [diary], language: 'ta-IN' });
  await app.phone.locator('.canSay').first().click();
  await expect(app.theirs.locator('.heardSound')).not.toBeEmpty({ timeout: 15_000 });
  await expect(app.button(s.whatDidTheySay)).toBeVisible();
  await expect(app.phone).not.toContainText('What did they say?');

  // Practise: the filled button and the quiet instruction.
  const howMuch = lineId(diary, 'tea', 'How much?');
  await app.open(`/practise/${tea}/${howMuch}`, { diaries: [diary], language: 'ta-IN', mic: 'heard' });
  await expect(app.phone.locator('#practise .btn.main:visible')).toHaveText(s.say);
  await expect(app.phone.locator('#practise .fb')).toHaveText(s.recallShort);
  await expect(app.phone.locator('#practise')).not.toContainText('Say it');
});

/** Nothing off the side, and no text cut, at a small phone size. */
function clipped(): string[] {
  const out: string[] = [];
  const phone = document.querySelector<HTMLElement>('.phone')!;
  const box = phone.getBoundingClientRect();
  for (const e of phone.querySelectorAll<HTMLElement>('*')) {
    if (e.closest('svg') || e.offsetParent === null || e.closest('.sr')) continue;
    const b = e.getBoundingClientRect();
    const css = getComputedStyle(e);
    const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (b.width && (b.left < box.left - 1 || b.right > box.right + 1)) out.push(`off the side: ${e.innerText.slice(0, 40)}`);
    if (text && e.scrollWidth > e.clientWidth + 2 && css.display !== 'inline') out.push(`text cut: ${e.innerText.slice(0, 40)}`);
  }
  return out;
}

for (const language of ['kn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'bn-IN', 'ml-IN', 'gu-IN', 'pa-IN', 'od-IN'] as const) {
  test(`${language} reader: screens fit at 360x640`, async ({ app }) => {
    await app.page.setViewportSize({ width: 360, height: 640 });
    const diary = city(language === 'kn-IN' ? 'Mumbai' : 'Bengaluru');
    await app.open('/', { diaries: [diary], language: language });
    const bad: string[] = [];
    const people = diary.people!.map((p) => `/person/${p.id}`);
    for (const path of ['/', ...people, `/practise/${personId(diary, 'tea')}`, '/lines', '/place', '/place/read', '/place/new', '/add', '/sign', `/talk/${personId(diary, 'tea')}/pretend`]) {
      await app.at(path);
      await app.page.evaluate(() => document.fonts.ready);
      bad.push(...(await app.page.evaluate(clipped)).map((m) => `${path}: ${m}`));
    }
    expect([...new Set(bad)]).toEqual([]);
  });
}

test('the usage rail beside the phone is in the reader language too (audit #5) @desktop', async ({ app }) => {
  await app.open('/', { diaries: [city()], language: 'ta-IN' });
  await app.page.setViewportSize({ width: 1280, height: 800 });
  const rail = app.page.locator('.rail');
  await expect(rail).toContainText(translate('ta-IN', 'railByProduct'));
  await expect(rail).toContainText(translate('ta-IN', 'railToday'));
  await expect(rail).toHaveAttribute('lang', 'ta');
  await expect(rail).not.toContainText('Calls by product');
  await expect(rail).not.toContainText('Usage');
});
