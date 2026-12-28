import { city, expect, lineId, personId, test } from './support';

/* UX fixes v3.1: #3 practice chat replies, #4 one filled Say it, #5 Talk with the mic off. */

type Reply = { nativeScript: string; sound: string; meaning: string };
const replyOf = (body: { reply?: Reply; localNativeScript?: string; sound?: string; meaning?: string }): Reply =>
  body.reply ?? { nativeScript: body.localNativeScript!, sound: body.sound!, meaning: body.meaning! };

test.describe('#3 practice chat: their reply is a listening check', () => {
  for (const language of ['en-IN', 'hi-IN'] as const) {
    test(`sound first and large, script next, meaning only on asking (${language})`, async ({ app }) => {
      const diary = city();
      await app.open(`/talk/${personId(diary, 'tea')}/pretend`, { diaries: [diary], language });
      const answered = app.page.waitForResponse((r) => r.url().includes('/api/sarvam/simulate'));
      await app.phone.locator('.canSay').first().click();
      const reply = replyOf(await (await answered).json());
      const sound = app.theirs.locator('.heardSound');
      await expect(sound).toHaveText(reply.sound);
      await expect(app.theirs.locator('.heardScript')).toHaveText(reply.nativeScript);

      // Sound comes before the script, and is the larger of the two.
      const [soundBox, scriptBox] = await Promise.all([sound.boundingBox(), app.theirs.locator('.heardScript').boundingBox()]);
      expect(soundBox!.y).toBeLessThan(scriptBox!.y);
      const size = (sel: string) => app.theirs.locator(sel).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      expect(await size('.heardSound')).toBeGreaterThan(await size('.heardScript'));
      expect(await size('.heardScript')).toBeGreaterThanOrEqual(20);

      // The meaning is hidden until asked for.
      await expect(app.theirs).not.toContainText(reply.meaning);
      const ask = app.button(language === 'hi-IN' ? 'उन्होंने क्या कहा?' : 'What did they say?');
      await expect(ask).not.toHaveClass(/btn/);
      const triesBefore = (await app.diary()).tries ?? [];
      await ask.click();
      await expect(app.theirs.locator('.heardMeaning')).toContainText(reply.meaning);
      await expect(ask).toHaveCount(0);

      // Revealing never counts as a real try, and the chat is never saved as real talk.
      expect((await app.diary()).tries ?? []).toEqual(triesBefore);
      expect((await app.diary()).encounters).toEqual([]);

      // Keep line, suggested replies and "Say or type your own line" are still there.
      // A starter line that was never saved, heard or tried is not shown as "Kept" (extra item from U1's finding).
      const keep = app.theirs.getByRole('button', { name: language === 'hi-IN' ? 'वाक्य रखिए' : 'Keep line' });
      await expect(keep).toBeVisible();
      await expect(app.theirs.getByText(language === 'hi-IN' ? 'रख लिया' : 'Kept', { exact: true })).toHaveCount(0);
      await keep.click();
      await expect(app.theirs.getByText(language === 'hi-IN' ? 'रख लिया' : 'Kept', { exact: true })).toBeVisible();
      expect((await app.diary()).tries ?? []).toEqual(triesBefore);
      await expect(app.phone.locator('.canSay').first()).toBeVisible({ timeout: 15_000 });
      await expect(app.button(language === 'hi-IN' ? /अपना वाक्य/ : 'Say or type your own line')).toBeVisible();

      // The next reply starts hidden again.
      const again = app.page.waitForResponse((r) => r.url().includes('/api/sarvam/simulate'));
      await app.phone.locator('.canSay').first().click();
      const next = replyOf(await (await again).json());
      await expect(app.theirs.locator('.heardSound')).toHaveText(next.sound);
      if (next.meaning !== reply.meaning) await expect(app.theirs).not.toContainText(next.meaning);
      await expect(ask).toBeVisible();
    });
  }

  for (const language of ['en-IN', 'ta-IN'] as const) {
    test(`a tapped line is sent as the local line, with its meaning only as context (${language})`, async ({ app }) => {
      const diary = city();
      await app.open(`/talk/${personId(diary, 'tea')}/pretend`, { diaries: [diary], language });
      const sent = app.page.waitForRequest((r) => r.url().includes('/api/sarvam/simulate'));
      const answered = app.page.waitForResponse((r) => r.url().includes('/api/sarvam/simulate'));
      const chip = app.phone.locator('.canSay').first();
      const meaning = (await chip.locator('.mn').textContent())!.trim();
      await chip.click();
      const body = (await sent).postDataJSON();
      // What the learner "said" is the Kannada line, never the meaning in the reader's language.
      expect(body.userMessage).toBe('ಒಂದು ಟೀ ಕೊಡಿ');
      expect(body.userMessage).toMatch(/^[\u0C80-\u0CFF\s]+$/);
      expect(body.userMeaning).toBe(meaning);
      const reply = replyOf(await (await answered).json());
      // Sample mode still answers in Kannada, as the tea seller.
      expect(reply.nativeScript).toMatch(/[\u0C80-\u0CFF]/);
      await expect(app.theirs.locator('.heardSound')).toHaveText(reply.sound);
    });
  }

  test('"What did they say?" comes first; "Keep line" sits apart on its own line', async ({ app }) => {
    const diary = city();
    await app.open(`/talk/${personId(diary, 'tea')}/pretend`, { diaries: [diary] });
    await app.phone.locator('.canSay').first().click();
    await expect(app.theirs.locator('.heardSound')).not.toBeEmpty({ timeout: 15_000 });
    const ask = app.theirs.getByRole('button', { name: 'What did they say?' });
    const keep = app.theirs.getByRole('button', { name: 'Keep line' });
    const [a, k] = await Promise.all([ask.boundingBox(), keep.boundingBox()]);
    // Below, not beside: no horizontal neighbour to mis-tap.
    expect(k!.y).toBeGreaterThanOrEqual(a!.y + a!.height);
    const hairline = await app.theirs.locator('.heardKeep').evaluate((e) => getComputedStyle(e).borderTopWidth);
    expect(hairline).toBe('1px');
    await ask.click();
    const meaning = await app.theirs.locator('.heardMeaning').boundingBox();
    const keptAt = await keep.boundingBox();
    expect(keptAt!.y).toBeGreaterThanOrEqual(meaning!.y + meaning!.height - 1);
  });
});

test.describe('#4 Practise: one filled Say it', () => {
  test('peeks are links; one filled button; alone and peeked logged as before', async ({ app }) => {
    const diary = city();
    const tea = personId(diary, 'tea');
    const oneTea = lineId(diary, 'tea', 'One tea, please');
    const howMuch = lineId(diary, 'tea', 'How much?');
    await app.change('practice', (b) => ({ ...b, mocked: false }));

    await app.open(`/practise/${tea}/${howMuch}`, { diaries: [diary], mic: 'heard' });
    const filled = app.phone.locator('#practise .btn.main:visible');
    await expect(filled).toHaveCount(1);
    await expect(filled).toHaveText('Say it');
    await expect(app.phone.locator('#practise .btn:visible')).toHaveCount(1);
    for (const name of ['Show sound', 'Hear it', 'Next line']) {
      await expect(app.button(name)).toBeVisible();
      await expect(app.button(name)).toHaveClass(/link/);
    }
    await expect(app.button('Can’t speak right now? Say it in your head')).toBeVisible();
    await expect(app.phone.locator('.fb')).toHaveText('Say it in their language');
    await expect(app.phone.locator('.mean')).toContainText('How much?'); // recall from meaning first
    // The instruction is quieter than the meaning: regular weight and smaller.
    const style = (sel: string) =>
      app.phone.locator(sel).evaluate((e) => ({ size: parseFloat(getComputedStyle(e).fontSize), weight: Number(getComputedStyle(e).fontWeight) }));
    const [fb, mean] = [await style('#practise .fb'), await style('#practise .mean')];
    expect(fb.weight).toBeLessThan(500);
    expect(fb.size).toBeLessThan(mean.size);

    // Peeked: Show sound, then say it.
    await expect(app.phone.locator('.word')).toContainText('· · ·');
    await app.button('Show sound').click();
    await expect(app.phone.locator('.word')).not.toContainText('· · ·');
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it. That came through', { timeout: 20_000 });
    expect((await app.diary()).tries!.find((tr) => tr.lineId === howMuch)?.how).toBe('peeked');
    // Came through: Next is now the one filled button, and the quiet skip is gone.
    await expect(filled).toHaveCount(1);
    await expect(filled).toHaveText(/Next line|Finish/);
    await expect(app.phone.getByRole('button', { name: /Next line|Finish/ })).toHaveCount(1);

    // Alone: say it straight from the meaning.
    await app.at(`/practise/${tea}/${oneTea}`);
    await expect(app.phone.locator('.word')).toContainText('· · ·');
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it — recalled on your own', { timeout: 20_000 });
    const alone = (await app.diary()).tries!.filter((tr) => tr.lineId === oneTea);
    expect(alone).toHaveLength(1);
    expect(alone[0].how).toBe('alone');
  });

  test('the quiet skip moves on without a try', async ({ app }) => {
    const diary = city();
    await app.open(`/practise/${personId(diary, 'tea')}`, { diaries: [diary] });
    const count = app.phone.locator('.top .soft');
    const before = await count.innerText();
    await app.phone.locator('.top').getByRole('button', { name: /Next line|Finish/ }).click();
    await expect(count).not.toHaveText(before);
    expect((await app.diary()).tries ?? []).toEqual([]);
  });

  test('Hindi: one filled बोलिए and the short prompt', async ({ app }) => {
    const diary = city();
    await app.open(`/practise/${personId(diary, 'tea')}/${lineId(diary, 'tea', 'One tea, please')}`, { diaries: [diary], language: 'hi-IN' });
    await expect(app.phone.locator('#practise .btn.main:visible')).toHaveCount(1);
    await expect(app.phone.locator('#practise .btn.main:visible')).toHaveText('बोलिए');
    await expect(app.phone.locator('.fb')).toHaveText('उनकी भाषा में बोलिए');
    await expect(app.button('उच्चारण देखिए')).toHaveClass(/link/);
  });
});

test.describe('#5 Talk with the mic off', () => {
  for (const mic of ['refused', 'none'] as const) {
    test(`only the message, Type instead and Try again (${mic})`, async ({ app }) => {
      const diary = city();
      await app.open(`/talk/${personId(diary, 'tea')}`, { diaries: [diary], mic });
      if (mic === 'none') await app.button('Turn on the microphone').click();
      await expect(app.yours).toContainText('Sartha can’t hear');
      // The upside-down instructions for them are hidden.
      await expect(app.theirs).toHaveText('');
      // In the message: Type instead (the one filled button) and Try again.
      await expect(app.phone.locator('.btn.main:visible')).toHaveCount(1);
      await expect(app.phone.locator('.btn.main:visible')).toHaveText('Type instead');
      await expect(app.yours.getByRole('button')).toHaveText(['Type instead', 'Try again']);
      // No duplicate Type in the bar, and the old "Hold up" is now "Show them".
      await expect(app.phone.locator('#talkBar').getByRole('button')).toHaveText(['Show them', 'Done']);
      await expect(app.button('Hold up')).toHaveCount(0);

      // Choosing to type brings the full screen back.
      await app.button('Type instead').click();
      await app.phone.getByRole('button', { name: /One tea, please/ }).click();
      await expect(app.theirs.locator('.big')).toHaveText(diary.lines![0].nativeScript);
      await expect(app.phone.locator('#talkBar').getByRole('button')).toHaveText(['Type', 'Show them', 'Done']);
      await app.button('Show them').click();
      await expect(app.phone.getByRole('dialog', { name: 'Show them' })).toBeVisible();
    });
  }

  test('Hindi: उन्हें दिखाइए', async ({ app }) => {
    const diary = city();
    await app.open(`/talk/${personId(diary, 'tea')}`, { diaries: [diary], language: 'hi-IN' });
    await expect(app.phone.locator('#talkBar').getByRole('button')).toHaveText(['उन्हें दिखाइए', 'हो गया']);
    await expect(app.theirs).toHaveText('');
  });

  test('a working mic keeps the instructions for them and all three buttons', async ({ app }) => {
    const diary = city();
    await app.open(`/talk/${personId(diary, 'tea')}`, { diaries: [diary], mic: 'heard' });
    await expect(app.yours).toContainText('Just start talking');
    await expect(app.theirs.locator('.big')).not.toBeEmpty();
    await expect(app.phone.locator('#talkBar').getByRole('button')).toHaveText(['Type', 'Show them', 'Done']);
  });
});

/* The three changed screens fit, with nothing clipped, at the sizes that matter, in both languages. */
function clipped(): string[] {
  const out: string[] = [];
  const phone = document.querySelector<HTMLElement>('.phone')!;
  const box = phone.getBoundingClientRect();
  const visible = (e: HTMLElement) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr');
  const say = (e: Element, m: string) => out.push(`${m}: ${((e as HTMLElement).innerText || String(e.className)).slice(0, 40).replace(/\n/g, ' ')}`);
  for (const e of phone.querySelectorAll<HTMLElement>('*')) {
    if (e.closest('svg') || !visible(e)) continue;
    const b = e.getBoundingClientRect();
    const css = getComputedStyle(e);
    const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (b.width && (b.left < box.left - 1 || b.right > box.right + 1)) say(e, 'off the side');
    if (b.height && b.bottom > box.bottom + 1) say(e, 'below the screen');
    if (text && parseFloat(css.fontSize) < 15.9) say(e, 'text under 16px');
    if (text && e.scrollWidth > e.clientWidth + 2 && css.display !== 'inline') say(e, 'text cut');
    if (e.matches('button') && (b.height < 47.5 || b.width < 47.5)) say(e, `small target ${Math.round(b.width)}x${Math.round(b.height)}`);
    if (text && css.color === 'rgb(10, 43, 214)' && !e.closest('.hit,.part')) say(e, 'blue not earned');
  }
  const top = phone.querySelector('[role=dialog]') ?? phone;
  const filled = [...top.querySelectorAll<HTMLElement>('.btn.main')].filter(visible);
  if (filled.length > 1) out.push(`filled buttons: ${filled.length}`);
  for (const id of ['#youSide', '#themSide']) {
    const e = phone.querySelector<HTMLElement>(id);
    if (!e) continue;
    const css = getComputedStyle(e);
    const need = [...e.children].reduce((sum, x) => {
      const c = getComputedStyle(x);
      return sum + (x as HTMLElement).offsetHeight + parseFloat(c.marginTop) + parseFloat(c.marginBottom);
    }, 0);
    if (need > e.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom) + 3) out.push(`${id} text does not fit`);
  }
  const fb = phone.querySelector<HTMLElement>('.fb');
  if (fb && fb.scrollHeight > fb.clientHeight + 2) out.push('feedback cut');
  return out;
}

for (const [width, height] of [[360, 640], [390, 844], [1280, 800]] as const) {
  for (const language of ['en-IN', 'hi-IN'] as const) {
    test(`fits ${width}x${height} ${language}`, async ({ app }) => {
      test.setTimeout(90_000);
      await app.page.setViewportSize({ width, height });
      const diary = city();
      const tea = personId(diary, 'tea');
      const bad: string[] = [];
      const look = async (name: string) => {
        await app.page.evaluate(() => document.fonts.ready);
        await app.page.waitForTimeout(300);
        bad.push(...(await app.page.evaluate(clipped)).map((m) => `${name}: ${m}`));
      };
      await app.open(`/talk/${tea}/pretend`, { diaries: [diary], language });
      await app.phone.locator('.canSay').first().click();
      await expect(app.theirs.locator('.heardSound')).not.toBeEmpty();
      await look('pretend reply');
      await app.theirs.getByRole('button').first().click();
      await expect(app.theirs.locator('.heardMeaning')).toBeVisible();
      await look('pretend meaning');
      await app.at(`/practise/${tea}/${lineId(diary, 'tea', 'One tea, please')}`);
      await look('practise');
      await app.phone.locator('.peeks .link').first().click();
      await look('practise sound shown');
      await app.at(`/practise/${tea}/${lineId(diary, 'tea', 'Shall I add sugar?')}`);
      await look('catch it');
      await app.at(`/talk/${tea}`);
      await expect(app.yours.locator('.problem')).toBeVisible();
      await look('talk mic off');
      await app.phone.locator('#youSide .problem .btn.main').click();
      await app.phone.getByRole('dialog').locator('.opt').first().click();
      await expect(app.theirs.locator('.big')).not.toBeEmpty();
      await look('talk typed');
      await app.phone.locator('#talkBar .btn').nth(1).click();
      await look('shown to them');
      expect([...new Set(bad)]).toEqual([]);
    });
  }
}
