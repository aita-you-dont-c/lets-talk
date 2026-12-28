import { createSeededBengaluruDiary, createSeededDormantChennaiDiary } from '../src/lib/storage/seed';
import { expect, test } from './support';

test('first open to home, pretend rehearsal, and first spoken try with no upfront permission asked @desktop', async ({ app }) => {
  let asked = false;
  await app.page.exposeFunction('micAsked', () => (asked = true));
  await app.page.addInitScript(() => {
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (c) => {
      (window as unknown as { micAsked: () => void }).micAsked();
      return real(c);
    };
  });
  await app.open('/', { mic: 'ask' });
  await expect(app.phone).toContainText('Learn a city by talking to it.');
  await expect(app.phone).toContainText('Choose');
  await expect(app.phone).not.toContainText('Skip this');
  await expect(app.phone).not.toContainText('Try a pretend chat');
  await app.button('Start').click();
  await app.phone.getByRole('button', { name: /Chennai/ }).click();
  await expect(app.phone.locator('#home')).toBeVisible();
  expect(asked).toBe(false);
  // UX fix 1: a fresh city asks one question; "Nobody around?" is the one filled button.
  await expect(app.phone.locator('#home')).toContainText('Someone in front of you?');
  await expect(app.phone.locator('#home .btn.main')).toHaveCount(1);

  await app.phone.getByRole('button', { name: /Nobody around\?/ }).click();
  await expect(app.theirs).toContainText('Practising with a tea seller');
  await app.phone.locator('.canSay').first().click();
  await expect(app.theirs.locator('.big')).not.toBeEmpty();
  expect(asked).toBe(false);
  // P20: the phone did the talking, so nothing is blue and nothing is filed as real
  await expect(app.phone.locator('.hit')).toHaveCount(0);
  const diary = await app.diary();
  expect(diary.encounters).toEqual([]);
  expect(diary.knownWords).toEqual([]);

  await app.change('practice', (b) => ({ ...b, mocked: false }));
  await app.button('Stop').click();
  await app.phone.getByRole('button', { name: /The tea stall/ }).click();
  await app.button('Practise').click();
  await app.button('Say it').click();
  await expect(app.phone).toContainText('Sartha needs to hear you'); // only now
  await app.button('Turn on the microphone').click();
  await expect(app.phone).toContainText('Got it — recalled on your own', { timeout: 20_000 });
  const saved = await app.diary();
  expect(saved.lines!.filter((l) => l.state === 'came_through')).toHaveLength(1);
  expect(saved.tries).toHaveLength(1);
  expect(saved.tries![0]).toMatchObject({ how: 'alone', where: 'practice', skill: 'say' });
  await app.page.reload();
  await app.button('Show sound').click();
  await app.button('Show full line').click();
  await expect(app.phone.locator('.word')).toBeVisible();
});

test('Start goes straight to the city (either directly or after choosing city on Start) @smoke', async ({ app }) => {
  await app.open('/');
  await app.phone.getByRole('button', { name: /You’re in/ }).click();
  await app.phone.getByRole('button', { name: /Bengaluru/ }).click();
  await expect(app.phone.locator('#start')).toContainText('Bengaluru');
  await app.button('Start').click();
  await expect(app.phone.locator('#home')).toContainText('Nobody around?');
  await expect(app.phone.locator('.hit')).toHaveCount(0);
  await app.page.reload();
  await expect(app.phone.locator('#home')).toBeVisible();
});

test('P3 change language on the first screen; Hindi readers aren’t offered Hindi cities', async ({ app }) => {
  await app.open('/');
  await app.phone.getByRole('button', { name: /You read/ }).click();
  await app.phone.getByRole('radio', { name: /हिन्दी/ }).click();
  await expect(app.phone).toContainText('शहर से बातें कीजिए');
  await app.button('शुरू कीजिए').click();
  await expect(app.phone).toContainText('बेंगलुरु');
  await expect(app.phone).not.toContainText('दिल्ली');
  await app.phone.getByRole('button', { name: /बेंगलुरु/ }).click();
  await expect(app.phone.locator('#home')).toContainText('बेंगलुरु');
});

test('the pretend chat works with no signal', async ({ app }) => {
  await app.open('/');
  await app.button('Start').click();
  await app.phone.getByRole('button', { name: /Bengaluru/ }).click();
  await app.page.context().setOffline(true);
  await app.phone.getByRole('button', { name: /Nobody around\?/ }).click();
  await app.phone.locator('.canSay').first().click();
  await expect(app.theirs.locator('.big')).toContainText('sakkare haakla?');
  await app.button('What did they say?').click();
  await expect(app.theirs).toContainText('Shall I add sugar?');
  await app.page.context().setOffline(false);
});

test('a city that isn’t listed', async ({ app }) => {
  await app.open('/');
  await app.button('Start').click();
  await app.button('My city isn’t here').click();
  await expect(app.button('Add')).toBeDisabled();
  await app.phone.getByRole('textbox').fill('Hampi');
  await app.phone.getByRole('radio', { name: 'Kannada' }).click();
  await app.button('Add').click();
  await expect(app.phone.getByRole('heading', { level: 1 })).toHaveText('Hampi');
  await expect(app.phone).toContainText('Your Kannada');
});

test.describe('Coming from the earlier app', () => {
  test('someone who used it lands at home with everything they had', async ({ app }) => {
    const used = createSeededBengaluruDiary();
    used.vocab[0].readySolo = true;
    const sample = createSeededDormantChennaiDiary();
    await app.open('/', { extra: { lets_talk_diaries_v2: [used, sample], lets_talk_active_id_v2: used.id } });
    await expect(app.phone.getByRole('heading', { level: 1 })).toHaveText('Bengaluru');
    await expect(app.phone).toContainText('Auto drivers');
    await app.button('Your Kannada').click();
    await expect(app.phone).toContainText('It will be 150 rupees to Indiranagar 100 Feet Road.');
    expect(await app.kept('lets_talk_diaries_v2_before_sartha')).toEqual([used, sample]);
    const [moved] = await app.kept<Array<typeof used>>('lets_talk_diaries_v2');
    expect(moved.vocab).toEqual(used.vocab);
  });

  test('someone who only ever saw the samples starts fresh', async ({ app }) => {
    const samples = [createSeededBengaluruDiary(), createSeededDormantChennaiDiary()];
    await app.open('/', { extra: { lets_talk_diaries_v2: samples } });
    await expect(app.phone).toContainText('Learn a city by talking to it.');
    expect(await app.kept('lets_talk_diaries_v2_before_sartha')).toEqual(samples);
  });
});
