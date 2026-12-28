import type { Page } from '@playwright/test';
import type { UserLanguage } from '../src/types';
import { city, expect, test } from './support';

/*
 * What a local says is shown on the learner's half, then read out in the learner's own language.
 * Each request to /api/sarvam/tts is noted with what the learner's half showed at that moment.
 */

interface Spoken {
  text: string;
  languageCode: string;
  /** The learner's big line when the phone asked to speak. */
  shown: string;
}

async function listen(page: Page): Promise<Spoken[]> {
  const spoken: Spoken[] = [];
  await page.route('**/api/sarvam/tts', async (route) => {
    const body = route.request().postDataJSON() as { text: string; languageCode: string };
    const shown = (await page.locator('#youSide .big').first().textContent().catch(() => '')) ?? '';
    spoken.push({ text: body.text, languageCode: body.languageCode, shown: shown.trim() });
    await route.continue();
  });
  return spoken;
}

const readers: Array<[UserLanguage, string]> = [
  ['en-IN', 'English'],
  ['ta-IN', 'Tamil'],
];

for (const [language, name] of readers) {
  test(`what they said is shown, then read out in ${name} @desktop`, async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard', loud: true, language });
    const spoken = await listen(app.page);
    await app.button(language === 'ta-IN' ? 'பேசுங்கள்' : 'Talk').click();

    await expect.poll(() => spoken.filter((s) => s.languageCode === language).length, { timeout: 25_000 }).toBeGreaterThan(0);
    const first = spoken.find((s) => s.languageCode === language)!;
    expect(first.text.trim()).not.toBe('');
    expect(first.shown).toBe(first.text); // their meaning was on screen before the phone spoke it
    if (language === 'ta-IN') expect(first.text).toMatch(/[\u0B80-\u0BFF]/);
    // It is what they said, as kept in this chat.
    const turns = (await app.diary()).encounters[0].turns;
    expect(turns.find((t) => t.speaker === 'local')?.translatedText).toBe(first.text);
  });
}

test('with sound off, nothing is read out', async ({ app }) => {
  await app.open('/', { diaries: [city()], mic: 'heard', loud: false });
  const spoken = await listen(app.page);
  await app.button('Talk').click();
  await expect(app.yours.locator('.big').first()).not.toHaveText(/Just start talking/, { timeout: 20_000 });
  await app.page.waitForTimeout(2_000);
  expect(spoken.filter((s) => s.languageCode === 'en-IN')).toEqual([]);
});

test('an unclear price is not read out, and Play again stays away', async ({ app }) => {
  await app.open('/', { diaries: [city()], mic: 'heard', loud: true });
  const spoken = await listen(app.page);
  await app.change('bridge', (b, n) => (n === 1 ? { ...b, meaning: 'It’ll be ₹120', unsureNumbers: ['120', '220'] } : null));
  await app.button('Talk').click();
  await expect(app.yours).toContainText('₹120 or ₹220?', { timeout: 20_000 });
  await expect(app.button('Play again')).toHaveCount(0);
  await app.page.waitForTimeout(2_000);
  expect(spoken.filter((s) => /120|220|It’ll be/.test(s.text))).toEqual([]);
});

test('Play again reads their meaning again, even with sound off', async ({ app }) => {
  await app.open('/', { diaries: [city()], mic: 'heard', loud: false });
  const spoken = await listen(app.page);
  await app.button('Talk').click();
  const big = app.yours.locator('.big').first();
  await expect(big).not.toHaveText(/Just start talking/, { timeout: 20_000 });
  const meaning = (await big.textContent())!.trim();
  await app.button('Play again').click();
  await expect.poll(() => spoken.filter((s) => s.languageCode === 'en-IN').map((s) => s.text)).toContain(meaning);
});
