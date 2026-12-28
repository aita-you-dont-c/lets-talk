import { city, expect, lineId, lived, personId, test } from './support';

test.describe('With someone', () => {
  test('one tap from home, and both halves explain themselves @desktop', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard' });
    await app.button('Talk').click();
    await expect(app.yours).toContainText('Just start talking');
    await expect(app.theirs).toHaveAttribute('lang', 'kn');
    await expect(app.theirs).toHaveClass(/across/);
    await expect(app.theirs.locator('.big')).not.toBeEmpty();
  });

  test('a real chat by voice: both sides cross, Done, and the words are kept @desktop', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary], mic: 'heard', loud: true });
    await app.button('Talk').click();
    await expect(app.yours.locator('.big')).not.toContainText('Just start talking', { timeout: 20_000 });
    await expect(app.yours.locator('.gloss').first()).not.toBeEmpty(); // how it sounds
    await expect(app.yours.locator('.own')).toContainText('You:', { timeout: 25_000 });
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await app.button('Done').click();
    await expect(app.phone).toContainText('We guessed who this was');
    await expect(app.phone).toContainText('The phone said this for you');
    await expect(app.phone).toContainText('The seller said this');
    await app.page.reload();
    await expect(app.phone).toContainText('All kept.');
    expect((await app.diary()).lines!.filter((l) => l.heardAt).length).toBeGreaterThanOrEqual(2);
  });

  test('nothing is lost by Back or a reload in the middle', async ({ app }) => {
    const diary = city();
    const tea = personId(diary, 'tea');
    await app.open('/', { diaries: [diary] });
    await app.button('Talk').click();
    await app.type('Is this seat free?');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await expect.poll(async () => (await app.diary()).encounters[0]?.turns.length).toBe(1);
    await app.page.reload();
    await expect(app.yours).toContainText('Is this seat free?'); // still on screen
    await app.page.goBack();
    await expect(app.phone.locator('#home')).toBeVisible();
    await app.at(`/person/${tea}`);
    await expect(app.phone).toContainText('Is this seat free?');
  });

  test('Done before anyone speaks is fine', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.button('Talk').click();
    await app.button('Done').click();
    await expect(app.phone).toContainText('Nothing new to keep this time.');
  });

  test('P17 a double tap on Done does not skip what was kept', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.button('Talk').click();
    await app.type('Hello');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    const box = (await app.button('Done').boundingBox())!;
    await app.page.mouse.click(box.x + 20, box.y + 20);
    await expect(app.phone.locator('#just')).toBeVisible();
    await app.page.mouse.click(box.x + 20, box.y + 20);
    await app.page.waitForTimeout(700);
    await expect(app.phone.locator('#just')).toBeVisible();
  });

  test('Keep talking carries on with the same chat', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.button('Talk').click();
    await app.type('Hello');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await app.button('Done').click();
    await app.button('Keep talking').click();
    await app.type('Where is the bus stop?');
    await expect(app.yours).toContainText('Where is the bus stop?');
    await expect.poll(async () => (await app.diary()).encounters[0].turns.length).toBe(2);
    expect((await app.diary()).encounters).toHaveLength(1);
  });

  test('P5, P27 an unclear price is never stated as fact, and Ask again asks', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard' });
    await app.change('bridge', (b, n) => (n === 1 ? { ...b, meaning: 'It’ll be ₹120', unsureNumbers: ['120', '220'] } : null));
    await app.button('Talk').click();
    await expect(app.yours).toContainText('₹120 or ₹220?', { timeout: 20_000 });
    await expect(app.yours).not.toContainText('It’ll be');
    await expect(app.phone.locator('[aria-live]')).toContainText('₹120');
    await app.button('Ask again').click();
    await expect(app.yours).toContainText('Please say that again');
    await app.button('Done').click();
    await expect(app.phone.locator('#just')).not.toContainText('₹120');
    const { lines } = await app.diary();
    expect(lines!.some((l) => /120|say that again/.test(l.meaning.en ?? ''))).toBe(false);
  });

  test('an unclear price is still unclear when you keep talking', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard' });
    await app.change('bridge', (b, n) => (n === 1 ? { ...b, meaning: 'It’ll be ₹120', unsureNumbers: ['120', '220'] } : null));
    await app.button('Talk').click();
    await expect(app.yours).toContainText('₹120 or ₹220?', { timeout: 20_000 });
    await app.button('Done').click();
    await app.button('Keep talking').click();
    await expect(app.yours).toContainText('₹120 or ₹220?');
    await expect(app.yours).not.toContainText('It’ll be');
  });

  test('a number of yours that came out wrong never reaches them', async ({ app }) => {
    await app.open('/', { diaries: [city()], loud: true });
    let spoken = 0;
    app.page.on('request', (r) => { if (r.url().endsWith('/api/sarvam/tts')) spoken += 1; });
    await app.change('bridge', (b) => ({ ...b, nativeScript: '50 ರೂಪಾಯಿ ಕೊಡ್ತೀನಿ', unsureNumbers: ['150', '50'] }));
    await app.button('Talk').click();
    await app.type('I will give 150 rupees');
    await expect(app.yours).toContainText('The number came out wrong');
    await expect(app.theirs).not.toContainText('50');
    expect(spoken).toBe(0);
    expect((await app.diary()).lines!.some((l) => l.nativeScript.includes('50'))).toBe(false);
  });

  test('what you said with no signal waits through a locked screen, then goes', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard' });
    await app.button('Talk').click();
    await expect(app.yours).toContainText('Just start talking');
    await app.page.context().setOffline(true);
    await expect(app.yours).toContainText('No signal', { timeout: 20_000 });
    await app.page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(app.yours).toContainText('No signal');
    await app.page.evaluate(() => Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }));
    await app.page.context().setOffline(false);
    await expect.poll(async () => (await app.diary()).encounters[0]?.turns.length ?? 0, { timeout: 20_000 }).toBeGreaterThan(0);
  });

  test('after it stops listening, a curl or a typed line starts it again', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard' });
    await app.button('Talk').click();
    const hide = () => app.page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    });
    await app.page.waitForTimeout(600);
    await hide();
    await expect(app.yours).toContainText('Stopped listening');
    await app.phone.locator('#tYou').click();
    await expect(app.yours).not.toContainText('Stopped listening');
    await app.page.waitForTimeout(600);
    await hide();
    await expect(app.yours).toContainText('Stopped listening');
    const heard = app.page.waitForRequest('**/api/sarvam/stt', { timeout: 20_000 });
    await app.type('Hello');
    await heard;
  });

  test('speaking your own known Kannada line is attributed directly to you, in blue, with a real TryRecord', async ({ app }) => {
    const diary = city();
    const mine = diary.lines![0];
    await app.open('/', { diaries: [diary], mic: 'heard' });
    await app.change('stt', (b) => ({ ...b, transcript: mine.nativeScript, languageCode: 'kn-IN' }));
    await app.change('practice', (b) => ({ ...b, mocked: false }));
    await app.button('Talk').click();
    await expect(app.yours.locator('.own .hit')).toContainText('ondu', { timeout: 20_000 });
    const saved = await app.diary();
    const line = saved.lines!.find((l) => l.id === mine.id)!;
    expect(line).toMatchObject({ who: 'you', source: 'self', state: 'came_through' });
    expect(saved.tries).toHaveLength(1);
    expect(saved.tries![0]).toMatchObject({ lineId: mine.id, where: 'real', how: 'alone', skill: 'say' });
    await app.button('Done').click();
    await expect(app.phone).toContainText('You said this yourself');
  });

  test('an unfamiliar Kannada line filed as theirs: That was me puts it right, in blue', async ({ app }) => {
    const diary = city();
    const novel = 'ಬಿಸಿ ಚಹಾ ಇದೆಯಾ';
    await app.open('/', { diaries: [diary], mic: 'heard' });
    await app.change('stt', (b) => ({ ...b, transcript: novel, languageCode: 'kn-IN' }));
    await app.change('practice', (b) => ({ ...b, mocked: false }));
    await app.button('Talk').click();
    await expect(app.button('That was me')).toBeVisible({ timeout: 20_000 });
    await app.button('That was me').click();
    await expect(app.yours.locator('.own .hit')).toBeVisible({ timeout: 20_000 });
    await app.button('Done').click();
    await expect(app.phone).toContainText('You said this yourself');
  });

  test('P6 ignoring That was me credits nobody', async ({ app }) => {
    const fresh = city();
    const novel = 'ಬಿಸಿ ಚಹಾ ಇದೆಯಾ';
    await app.open('/', { diaries: [fresh], mic: 'heard' });
    await app.change('stt', (b) => ({ ...b, transcript: novel, languageCode: 'kn-IN' }));
    await app.button('Talk').click();
    await expect(app.button('That was me')).toBeVisible({ timeout: 20_000 });
    await app.button('Done').click();
    await expect(app.phone.locator('#just')).toBeVisible();
    expect((await app.diary()).knownWords).toEqual([]);
    await expect(app.phone.locator('.hit')).toHaveCount(0);
  });

  test('show them the phone; Escape and Back close it, not the chat (P18)', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary] });
    await app.button('Talk').click();
    await app.button('Type instead').click(); // the mic is off: Type lives in the message until you choose it
    await app.phone.getByRole('button', { name: /One tea, please/ }).click();
    await app.button('Show them').click();
    const dialog = app.phone.getByRole('dialog');
    await expect(dialog.locator('.txt')).toHaveText(diary.lines![0].nativeScript);
    await app.page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    for (const name of ['Show them', 'Type']) {
      await app.button(name).click();
      await expect(dialog).toBeVisible();
      await app.page.goBack();
      await expect(dialog).toHaveCount(0);
      await expect(app.phone.locator('#talk')).toBeVisible();
    }
    await app.page.goBack();
    await expect(app.phone.locator('#home')).toBeVisible();
  });

  test('P4 typing: filter, Enter sends once, never an empty box', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.button('Talk').click();
    await app.button('Type instead').click();
    const field = app.phone.getByRole('textbox');
    await field.press('Enter');
    await expect(app.phone.getByRole('dialog')).toBeVisible();
    await field.fill('zzz');
    await expect(app.phone).toContainText('None of your lines match');
    await field.fill('Is it far?');
    await field.press('Enter');
    await expect(app.yours).toContainText('Is it far?');
    await expect.poll(async () => (await app.diary()).encounters[0]?.turns.length).toBe(1);
  });

  test('slow translation says it is coming', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.page.route('**/api/sarvam/bridge', async (r) => {
      await new Promise((done) => setTimeout(done, 3000));
      await r.continue();
    });
    await app.button('Talk').click();
    await app.type('Is it far?');
    await expect(app.theirs.locator('.gloss')).toBeVisible();
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
  });

  test('P2, P10 move a chat to someone else; both keep what is theirs', async ({ app }) => {
    const diary = lived();
    await app.open('/', { diaries: [diary] });
    await app.button('Talk').click();
    await app.type('Is this seat free?');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await app.button('Done').click();
    await app.button('Someone else?').click();
    await app.phone.getByRole('radio', { name: 'The landlord' }).click();
    await expect(app.phone.getByRole('heading', { level: 1 })).toHaveText('The landlord');
    await app.at(`/person/${personId(diary, 'landlord')}`);
    await expect(app.phone).toContainText('Is this seat free?');
    await app.at(`/person/${personId(diary, 'tea')}`);
    await expect(app.phone).not.toContainText('Is this seat free?');
    await expect(app.phone).toContainText('One tea, please');
  });

  test('P22 only says it guessed when it did', async ({ app }) => {
    const diary = city();
    await app.open(`/person/${personId(diary, 'tea')}`, { diaries: [diary] });
    await app.button('Talk').click();
    await app.type('Hello');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await app.button('Done').click();
    await expect(app.phone).toContainText('All kept');
    await expect(app.phone).not.toContainText('We guessed');
  });
});

test.describe('The microphone', () => {
  test('asks only when it is needed, says why, then listens', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'ask' });
    await expect(app.phone).not.toContainText('microphone');
    await app.button('Talk').click();
    await expect(app.yours).toContainText('Sartha needs to hear you both');
    await expect(app.yours).toContainText('Sartha never keeps a voice');
    await app.button('Turn on the microphone').click();
    await expect(app.yours).toContainText('Just start talking');
  });

  test('refused: says how to fix it, and typing works. They answer by tapping', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary], mic: 'refused' });
    await app.button('Talk').click();
    await expect(app.yours).toContainText('Sartha can’t hear');
    await expect(app.yours).toContainText('settings');
    await app.button('Type instead').click();
    await app.phone.getByRole('button', { name: /One tea, please/ }).click();
    await expect(app.theirs.locator('.big')).toHaveText(diary.lines![0].nativeScript);
    await app.theirs.locator('.reply button').last().click();
    for (const digit of ['1', '5', 'OK']) await app.button(digit).click();
    await expect(app.yours.locator('.big')).toHaveText('15');
    await app.button('Done').click();
    await expect(app.phone).toContainText('One tea, please');
  });

  test('no microphone at all', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'none' });
    await app.button('Talk').click();
    await app.button('Turn on the microphone').click();
    await expect(app.yours).toContainText('can’t find a microphone');
  });

  test('screen away: stops listening, and starts again', async ({ app }) => {
    await app.open('/', { diaries: [city()], mic: 'heard' });
    await app.button('Talk').click();
    await expect(app.yours).toContainText('Just start talking');
    await app.page.waitForTimeout(400);
    await app.page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(app.yours).toContainText('Stopped listening');
    await app.page.evaluate(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));
    await app.button('Listen again').click();
    await expect(app.yours).not.toContainText('Stopped listening');
  });
});

test.describe('When it goes wrong', () => {
  test('no signal: your lines still work, and it carries on when signal returns', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary] });
    await app.button('Talk').click();
    await app.page.context().setOffline(true);
    await app.type('Is it far?');
    await expect(app.yours).toContainText('No signal');
    await app.button('Show a line').click();
    await app.phone.getByRole('button', { name: /One tea, please/ }).click();
    await expect(app.phone.locator('.hold .txt')).toHaveText(diary.lines![0].nativeScript);
    await app.phone.getByRole('dialog').getByRole('button', { name: 'Back' }).click();
    await app.page.context().setOffline(false);
    await expect(app.yours).toContainText('Is it far?');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
  });

  test('the day’s limit: says so and keeps everything', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.button('Talk').click();
    await app.type('Hello');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await app.refuse('bridge', 'DAILY_CAP');
    await app.type('Is it far?');
    await expect(app.yours).toContainText('That’s all the live talk for today');
    await app.button('Done').click();
    await expect(app.phone).toContainText('Hello');
  });

  test('this session’s limit doesn’t claim to be the day’s', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.refuse('bridge', 'SESSION_CAP');
    await app.button('Talk').click();
    await app.type('Is it far?');
    await expect(app.yours).toContainText('live talk for now');
  });

  test('our side fails: try again works', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.refuse('bridge', 'broken');
    await app.button('Talk').click();
    await app.type('Is it far?');
    await expect(app.yours).toContainText('didn’t get across');
    await app.page.unroute('**/api/sarvam/bridge');
    await app.button('Try again').click();
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
  });

  test('no voice: the words still show', async ({ app }) => {
    await app.open('/', { diaries: [city()], loud: true });
    await app.refuse('tts', 'DAILY_CAP');
    await app.button('Talk').click();
    await app.type('Is it far?');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0C80-\u0CFF]/);
    await expect(app.yours).toContainText('No more sound today');
  });
});

test('a tip they gave is kept as what they said', async ({ app }) => {
  const diary = city();
  await app.open('/', { diaries: [diary], mic: 'heard' });
  await app.change('bridge', (b) => ({ ...b, meaning: 'We shut at eight', isTip: true }));
  await app.button('Talk').click();
  await expect(app.yours).toContainText('We shut at eight', { timeout: 20_000 });
  await app.at(`/person/${personId(diary, 'tea')}`);
  await expect(app.phone.locator('.note')).toContainText('We shut at eight');
  await expect(app.phone.locator('.note')).toContainText('The seller said, today', { ignoreCase: true });
});

test('one of your lines needs no translation call', async ({ app }) => {
  const diary = city();
  const calls: string[] = [];
  app.page.on('request', (r) => r.url().includes('/api/sarvam/') && calls.push(r.url()));
  await app.open('/', { diaries: [diary] });
  await app.button('Talk').click();
  await app.button('Type instead').click();
  await app.phone.getByRole('button', { name: /How much\?/ }).first().click();
  await expect(app.theirs.locator('.big')).toHaveText(diary.lines!.find((l) => l.id === lineId(diary, 'tea', 'How much?'))!.nativeScript);
  expect(calls.filter((c) => c.includes('bridge'))).toEqual([]);
});

test('a quick answer in the same recording: each keeps their own words', async ({ app }) => {
  const diary = city();
  await app.change('stt', (body, n) => (n === 1 ? { ...body, transcript: 'What time do you close today? ರಾತ್ರಿ 9:30-ವರೆಗೆ ಅಂಗಡಿ ಮುಚ್ತೀವಿ.', languageCode: 'kn-IN' } : { ...body, transcript: '' }));
  await app.open(`/talk/${personId(diary, 'tea')}`, { diaries: [diary], mic: 'heard' });
  await expect(app.yours).toContainText('You: What time do you close today?', { timeout: 20_000 });
  await expect(app.theirs).toContainText('ರಾತ್ರಿ 9:30-ವರೆಗೆ ಅಂಗಡಿ ಮುಚ್ತೀವಿ.');
  await expect(app.theirs).not.toContainText('What time');
  await expect.poll(async () => (await app.diary()).encounters.at(-1)?.turns.map((turn) => turn.speaker)).toEqual(['user', 'local']);
});

test('Hindi and Tamil muddled in one recording: asks, and passes no wrong number on', async ({ app }) => {
  await app.page.setViewportSize({ width: 360, height: 640 });
  const diary = city('Chennai');
  await app.change('stt', (body, n) => ({ ...body, transcript: n === 1 ? '100 so bahut zyada hai. ₹100 ரொம்ப கம்மிங்க. 120 கொடுங்க.' : '', languageCode: 'ta-IN' }));
  await app.open(`/talk/${personId(diary, 'auto')}`, { diaries: [diary], mic: 'heard', language: 'hi-IN' });
  await expect(app.yours).toContainText('दोनों साथ में बोल रहे थे', { timeout: 20_000 });
  await expect(app.theirs).not.toContainText('100');
  expect((await app.diary()).encounters.flatMap((e) => e.turns)).toEqual([]);
});
