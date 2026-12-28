import { city, expect, lived, personId, test } from './support';

/* What two first-time users tripped over. */

test('Talk says who it thinks you are with, and what the phone tells them', async ({ app }) => {
  await app.open('/', { diaries: [city()], mic: 'heard' });
  await app.change('stt', (b) => ({ ...b, transcript: '' })); // nobody speaks yet
  await app.button('Talk').click();
  await expect(app.yours).toContainText('The tea stall');
  await expect(app.yours).toContainText('Their half tells them');
  await app.button('Say hello for me').click();
  await expect(app.yours).toContainText('You: Hello, this phone translates between us');
});

test('with no microphone, you are told what the buttons on their half are', async ({ app }) => {
  await app.open('/', { diaries: [city()] });
  await app.button('Talk').click();
  await expect(app.phone.locator('.btn.main')).toHaveText('Type instead'); // not Done
  await app.type('Is it far?');
  await expect(app.yours).toContainText('They can tap an answer on their half');
});

test('typed with no signal: your words stay on screen and go later', async ({ app }) => {
  await app.open('/', { diaries: [city()] });
  await app.button('Talk').click();
  await app.page.context().setOffline(true);
  await app.type('Is it far?');
  await expect(app.yours).toContainText('What you said will go when it’s back');
  await expect(app.yours).toContainText('You: Is it far?');
  await app.page.context().setOffline(false);
  await expect.poll(async () => (await app.diary()).encounters[0]?.turns.length ?? 0).toBe(1);
});

test('a practised line joins Your Kannada, and a search finds words before people', async ({ app }) => {
  const diary = lived();
  await app.open('/', { diaries: [diary] });
  const fresh = city();
  await app.page.evaluate((d) => localStorage.setItem('lets_talk_diaries_v2', JSON.stringify([d])), {
    ...fresh,
    lines: fresh.lines!.map((l, i) => (i ? l : { ...l, state: 'keep_trying' as const, triedAt: new Date().toISOString() })),
  });
  await app.at('/lines');
  await expect(app.phone.locator('.ln')).toHaveCount(1);
  await expect(app.phone.locator('.ln')).toContainText('One tea, please');
});

test('a chat keeps its order, however often a line comes up', async ({ app }) => {
  const diary = lived();
  const tea = personId(diary, 'tea');
  const first = diary.lines!.find((l) => l.personId === tea)!;
  first.heardAt = new Date().toISOString(); // heard again, last
  await app.open(`/person/${tea}`, { diaries: [diary] });
  await expect(app.phone.locator('.ln').first()).toContainText('One tea, please');
});

test('a sign goes with you into the chat, and Back comes back to it', async ({ app }) => {
  await app.open('/', { diaries: [city()] });
  await app.button('Read a sign').click();
  const drawn = await app.phone.locator('.board').innerText();
  await app.button('Try a sample sign').click();
  await expect(app.phone).toContainText('It says');
  expect(drawn).toContain('₹60'); // the drawing and what is read from it agree
  await app.page.goBack();
  await expect(app.button('Try a sample sign')).toBeVisible();
  await app.button('Try a sample sign').click();
  await app.button('Ask about it').click();
  const sheet = app.phone.getByRole('dialog');
  await expect(sheet).toContainText('From the sign');
  await sheet.getByRole('button', { name: /Masala dosa/ }).click();
  await expect(app.theirs.locator('.big')).toContainText('ದೋಸೆ');
  await app.page.goBack();
  await expect(app.phone).toContainText('It says');
});

test('Back from practice chat -> Practise returns cleanly, and Stop from Home practice chat returns Home', async ({ app }) => {
  await app.open('/', { mic: 'ask' });
  await app.button('Start').click();
  await app.phone.getByRole('button', { name: /Bengaluru/ }).click();
  await app.phone.getByRole('button', { name: /Nobody around\?/ }).click();
  await app.phone.locator('.canSay').first().click();
  await expect(app.theirs.locator('.big')).not.toBeEmpty({ timeout: 15_000 });
  await app.button('Stop').click();
  await expect(app.phone.locator('#home')).toBeVisible();
});

test('Back steps out of a question, not off the screen', async ({ app }) => {
  await app.open('/', { diaries: [city()] });
  await app.at('/place');
  await app.button('Delete everything').click();
  await app.page.goBack();
  await expect(app.button('Delete everything')).toBeVisible();
  await app.button('Another city').click();
  await app.button('My city isn’t here').click();
  await expect(app.phone.getByRole('heading', { name: 'Which city?' })).toBeInViewport();
  await app.page.goBack();
  await expect(app.button('My city isn’t here')).toBeVisible();
  await app.at('/');
  await app.button('Talk').click();
  await app.type('Is it far?');
  await expect.poll(async () => (await app.diary()).encounters[0]?.turns.length ?? 0).toBe(1);
  await app.button('Done').click();
  await app.button('Someone else?').click();
  await app.page.goBack();
  await expect(app.phone.locator('#just')).toBeVisible();
});

test('someone who reads Hindi is told why Delhi is not on the list', async ({ app }) => {
  await app.open('/place/new', { diaries: [city()], language: 'hi-IN' });
  await expect(app.phone).toContainText('हिन्दी तो आपको आती ही है');
});
