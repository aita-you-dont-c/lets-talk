import { city, expect, lineId, lived, personId, test, withPerson } from './support';

test.describe('Practise', () => {
  test('miss a part, get it, reach the end @desktop', async ({ app }) => {
    const diary = city();
    const stop = lineId(diary, 'tea', 'One tea, please');
    await app.open(`/practise/${personId(diary, 'tea')}/${stop}`, { diaries: [diary], mic: 'heard' });
    // Target word starts hidden behind recall-from-meaning prompt (`· · ·`)
    await expect(app.phone.locator('.word')).toContainText('· · ·');
    await app.change('practice', (b, n) =>
      n > 1
        ? { ...b, mocked: false }
        : {
            ...b,
            mocked: false,
            cameThrough: false,
            masteryProbability: 0.35,
            verdict: 'keep_practicing',
            parts: [
              { target: 'ಒಂದು', heard: 'ಒಂದು', hit: true },
              { target: 'ಟೀ', heard: 'ಟೀ', hit: true },
              { target: 'ಕೊಡಿ', heard: 'ಕುಡಿ', hit: false },
            ],
          }
    );
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toHaveText('We heard “kudi”. Try “kodi”', { timeout: 20_000 });
    await app.button('Try again').click();
    await expect(app.phone.locator('.fb')).toHaveText('Got it. That came through', { timeout: 20_000 });
    await expect(app.phone.locator('.part.hit')).toHaveCount(3);
    await expect(app.button(/Next line|Finish/)).toBeFocused();
    for (let i = 0; i < 9 && !(await app.phone.getByText('Next time you see them').count()); i += 1) {
      await app.phone.getByRole('button', { name: /Next line|Finish/ }).click();
    }
    await expect(app.phone.locator('.res').filter({ hasText: 'ondu tea kodi' })).toContainText('Getting there');
    expect(await app.phone.innerText()).not.toMatch(/\d+ ?%|score/i);
  });

  test('nothing heard is not a failure', async ({ app }) => {
    const diary = city();
    const stop = lineId(diary, 'tea', 'One tea, please');
    await app.open(`/practise/${personId(diary, 'tea')}/${stop}`, { diaries: [diary], mic: 'heard' });
    await app.change('stt', (b) => ({ ...b, transcript: '' }));
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('We didn’t hear anything', { timeout: 20_000 });
    await expect(app.phone.locator('.off')).toHaveCount(0);
  });

  test('two misses offers a way out, and the line says keep trying', async ({ app }) => {
    const diary = city();
    const stop = lineId(diary, 'tea', 'One tea, please');
    await app.open(`/practise/${personId(diary, 'tea')}/${stop}`, { diaries: [diary], mic: 'heard' });
    await app.change('practice', (b) => ({
      ...b,
      mocked: false,
      cameThrough: false,
      masteryProbability: 0.3,
      verdict: 'keep_practicing',
      parts: (b.parts as Array<object>).map((p, i) => ({ ...p, hit: i > 0, heard: undefined })),
    }));
    for (const name of ['Say it', 'Try again']) {
      await app.button(name).click();
      await expect(app.phone.locator('.fb')).toContainText('Almost', { timeout: 20_000 });
      await expect(app.button('Try again')).toBeEnabled();
    }
    await expect(app.button('Leave it for today')).toBeVisible();
    expect((await app.diary()).lines!.find((l) => l.id === stop)!.state).toBe('keep_trying');
  });

  test('you are never asked to say their lines (Catch it listening drill)', async ({ app }) => {
    const diary = city();
    await app.open(`/practise/${personId(diary, 'tea')}/${lineId(diary, 'tea', 'Shall I add sugar?')}`, { diaries: [diary] });
    await expect(app.button('Say it')).toHaveCount(0);
    await expect(app.phone).toContainText('Listen, then pick what they meant');
    await app.button('Shall I add sugar?').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it. You caught what they meant');
    // Brand v0.1: right answer in Catch it uses --ink, never #0A2BD6 blue
    await expect(app.phone.locator('.hit')).toHaveCount(0);
  });

  test('microphone refused: hearing still works', async ({ app }) => {
    const diary = city();
    const stop = lineId(diary, 'tea', 'One tea, please');
    await app.open(`/practise/${personId(diary, 'tea')}/${stop}`, { diaries: [diary], mic: 'refused' });
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('Sartha can’t hear');
    await app.button('Hear it').click();
    await expect(app.button('Hear it slower')).toBeEnabled({ timeout: 15_000 });
  });

  test('P14 no sound: says why', async ({ app }) => {
    const diary = city();
    const stop = lineId(diary, 'tea', 'One tea, please');
    await app.open(`/practise/${personId(diary, 'tea')}/${stop}`, { diaries: [diary] });
    await app.refuse('tts', 'DAILY_CAP');
    await app.button('Hear it').click();
    await expect(app.phone.locator('.fb')).toContainText('No more sound today');
  });

  test('P13 a forgotten person’s line can still be practised', async ({ app }) => {
    const diary = lived();
    await app.open(`/person/${personId(diary, 'tea')}`, { diaries: [diary] });
    await app.button('Forget them').click();
    await app.at('/lines');
    await app.phone.getByRole('button', { name: /ondu tea kodi/ }).click();
    await expect(app.phone.locator('.mean')).toContainText('One tea, please');
    await app.button('Your Kannada').click();
    await expect(app.phone.getByRole('heading', { level: 1 })).toHaveText('Your Kannada');
  });
});

test.describe('People and lines', () => {
  test('P1 forget everyone: home still works, and it can be undone', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary] });
    for (const p of diary.people!) {
      await app.at(`/person/${p.id}`);
      await app.button('Forget them').click();
      await expect(app.phone).toContainText('Forgotten');
    }
    await app.button('Undo').click();
    await expect(app.phone.getByRole('heading', { level: 1 })).not.toHaveText('Forgotten. Your words stay with you.');
    await app.button('Forget them').click();
    await app.at('/');
    await expect(app.phone).toContainText('Nobody here yet');
    await expect(app.button('Someone else')).toHaveCount(0);
    await app.button('Add someone').click();
    await expect(app.phone).toContainText('Who will you talk to?');
  });

  test('forgetting keeps your words', async ({ app }) => {
    const diary = lived();
    await app.open(`/person/${personId(diary, 'tea')}`, { diaries: [diary] });
    await app.button('Forget them').click();
    await app.at('/');
    await expect(app.phone).not.toContainText('The tea stall');
    await app.button('Your Kannada').click();
    await expect(app.phone).toContainText('ondu tea kodi');
    await expect(app.phone).not.toContainText('The tea stall');
  });

  test('P9 add someone new: their own page, with lines to start with', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.button('Someone else').click();
    await app.phone.getByRole('textbox').first().fill('Barber');
    await app.button('Add').click();
    await expect(app.phone.getByRole('heading', { level: 1 })).toHaveText('Barber');
    await expect(app.phone).toContainText('Not met yet');
    await expect(app.phone.locator('.ln').first()).toBeVisible();
    const before = await app.phone.locator('.ln').count();
    await app.button('Prepare for a situation…').click();
    await app.button('Suggest 4 more everyday lines').click();
    await expect.poll(() => app.phone.locator('.ln').count()).toBeGreaterThan(before);
    await app.page.goBack();
    await expect(app.phone.locator('#home')).toContainText('Barber');
  });

  test('a word that came through is blue in other lines', async ({ app }) => {
    const diary = lived();
    await app.open(`/person/${personId(diary, 'tea')}`, { diaries: [diary] });
    const line = app.phone.locator('.ln').filter({ hasText: 'ondu tea kodi' });
    await expect(line.locator('.hit')).toHaveCount(3);
  });

  test('find a word by meaning', async ({ app }) => {
    await app.open('/', { diaries: [lived()] });
    await app.button('Your Kannada').click();
    await app.phone.getByRole('searchbox').fill('sugar');
    await expect(app.phone.locator('.ln')).toHaveCount(1);
    await app.phone.getByRole('searchbox').fill('zzz');
    await expect(app.phone).toContainText('Nothing kept that matches');
  });

  test('pretend chat runs to the end and is not saved as real', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary] });
    await app.phone.getByRole('button', { name: /Nobody around/ }).click();
    for (let i = 0; i < 10 && !(await app.phone.getByText('That’s how it usually goes.').count()); i += 1) {
      await app.phone.locator('.canSay').first().or(app.phone.getByText('That’s how it usually goes.')).first().waitFor();
      if (await app.phone.locator('.canSay').count()) await app.phone.locator('.canSay').first().click();
    }
    await expect(app.phone).toContainText('That’s how it usually goes.');
    expect((await app.diary()).encounters).toEqual([]);
  });

  test('a sample sign shows how it works, and isn’t kept as real', async ({ app }) => {
    await app.open('/sign', { diaries: [city()] });
    await app.button('Try a sample sign').click();
    await expect(app.phone).toContainText('It says', { timeout: 20_000 });
    await expect(app.button('Keep with the tea stall')).toHaveCount(0);
  });

  test('read a photo of a sign and keep it with someone', async ({ app }) => {
    await app.open('/sign', { diaries: [city()] });
    await app.phone.locator('input[type=file]').last().setInputFiles('public/icons/icon-512.png');
    await expect(app.phone).toContainText('It says', { timeout: 20_000 });
    await app.button('Keep with the tea stall').click();
    await expect(app.phone.locator('.note')).toContainText('The sign, today', { ignoreCase: true });
  });

  test('a sign that can’t be read says so', async ({ app }) => {
    await app.open('/sign', { diaries: [city()] });
    await app.refuse('scan', 'broken');
    await app.button('Try a sample sign').click();
    await expect(app.phone).toContainText('couldn’t read that');
  });
});

test.describe('Cities and settings', () => {
  test('switch city: nothing leaks between them', async ({ app }) => {
    await app.open('/', { diaries: [lived(), city('Chennai')] });
    await app.phone.getByRole('button', { name: 'Bengaluru' }).click();
    await app.phone.getByRole('radio', { name: /Chennai/ }).click();
    await expect(app.phone).toContainText('Your Tamil');
    await app.button('Your Tamil').click();
    await expect(app.phone).toContainText('Words you hear and say will gather here');
  });

  test('P28 coming back after a gap says when you were last here', async ({ app }) => {
    await app.open('/', { diaries: [lived('Chennai', 70)] });
    await expect(app.phone).toContainText('You were last here in');
  });

  test('moving to Hindi in a Hindi-speaking city asks for another city', async ({ app }) => {
    const delhi = city('Lucknow');
    await app.open('/place', { diaries: [delhi] });
    await app.phone.getByRole('radio', { name: 'हिन्दी' }).click();
    await app.button('वापस').click();
    await expect(app.phone).toContainText('हिन्दी तो आपको आती ही है');
  });

  test('P26 arrows move between choices', async ({ app }) => {
    await app.open('/place', { diaries: [city(), city('Chennai')] });
    await app.phone.getByRole('radio').first().focus();
    await app.page.keyboard.press('ArrowDown');
    await expect(app.phone.getByRole('radio').nth(1)).toBeFocused();
  });

  test('delete everything asks first, then really does', async ({ app }) => {
    await app.open('/place', { diaries: [lived()], extra: { lets_talk_diaries_v2_before_sartha: [] } });
    await app.button('Delete everything').click();
    await expect(app.phone).toContainText('can’t be undone');
    await app.button('Cancel').click();
    await app.button('Delete everything').click();
    await app.button('Yes, delete it all').click();
    await expect(app.phone).toContainText('Learn a city by talking to it.');
    expect(await app.page.evaluate(() => Object.keys(localStorage))).toEqual([]);
  });

  test('usage shows beside the phone on a wide screen only', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await expect(app.page.locator('.rail')).toHaveCount(0);
    await app.page.setViewportSize({ width: 1280, height: 800 });
    await expect(app.page.locator('.rail')).toContainText('Calls by product');
    await expect(app.phone).not.toContainText(/credits|calls/i);
  });
});

test('P30 odd or hostile addresses go home and run nothing', async ({ app }) => {
  const diary = city();
  await app.open('/', { diaries: [diary] });
  const tea = personId(diary, 'tea');
  for (const path of ['/nope', '/person/nobody', '/talk/nobody', '/just', '/constructor', '/__proto__', '/person/%22%3E%3Cimg%20src=x%20onerror=window.PWNED=1%3E']) {
    await app.at(path);
    await expect(app.phone.locator('#home'), path).toBeVisible();
    expect(app.path()).toBe('/');
  }
  await app.at(`/practise/${tea}/nothing`);
  await expect(app.phone.locator('#practise')).toBeVisible();
  expect(await app.page.evaluate(() => (window as unknown as { PWNED?: number }).PWNED)).toBeUndefined();
});

test('many people and long jobs', async ({ app }) => {
  const { diary } = withPerson(city(), 'Second-hand bookseller near the old bus stand');
  await app.open('/', { diaries: [diary] });
  await expect(app.phone).toContainText('Second-hand bookseller');
});
