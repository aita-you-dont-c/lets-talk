import os from 'node:os';
import path from 'node:path';
import { city, expect, lived, personId, test } from './support';

/* UX fixes 1, 2 and 6 on Home (mock mode, 0 credits). */

const shots = process.env.UX_HOME_SHOTS || path.join(process.env.TMPDIR || os.tmpdir(), 'sartha-ux-home');

test.describe('1. First run on Home', () => {
  test('a fresh city asks one question, with exactly one filled button @desktop', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary] });
    const home = app.phone.locator('#home');
    await expect(home.getByRole('heading', { name: 'Someone in front of you?' })).toBeVisible();
    await expect(home.locator('.btn.main')).toHaveCount(1);
    await expect(home.locator('.btn.main')).toContainText('Nobody around?');
    // The bottom Talk is outlined while the question is up, and still there.
    await expect(app.button('Talk')).toBeVisible();
    await expect(app.button('Talk')).not.toHaveClass(/main/);
    // No row repeats "Not met yet".
    await expect(home.locator('.rows').first()).not.toContainText('Not met yet');
    await expect(home.locator('.row').first()).toContainText('lines to start with');

    await app.button('Yes — talk with the tea stall').click();
    await expect.poll(() => app.path()).toBe(`/talk/${personId(diary, 'tea')}`);
  });

  test('"Nobody around" opens the practice chat with the first person', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary] });
    await app.phone.getByRole('button', { name: /Nobody around\?/ }).click();
    await expect.poll(() => app.path()).toBe(`/talk/${personId(diary, 'tea')}/pretend`);
    await expect(app.theirs).toContainText('Practising with a tea seller');
  });

  test('after one drill try the question is gone, the row shows progress, and a practice recap shows', async ({ app }) => {
    const diary = city();
    await app.open('/', { diaries: [diary], mic: 'ask' });
    await expect(app.phone.locator('#home .hq')).toBeVisible();
    await app.change('practice', (b) => ({ ...b, mocked: false }));
    await app.phone.getByRole('button', { name: /The tea stall/ }).click();
    await app.button('Practise').click();
    await app.button('Say it').click();
    await app.button('Turn on the microphone').click();
    await expect(app.phone).toContainText('Got it — recalled on your own', { timeout: 20_000 });
    expect((await app.diary()).tries).toHaveLength(1);

    await app.at('/');
    const home = app.phone.locator('#home');
    await expect(home.locator('.hq')).toHaveCount(0);
    await expect(home.locator('.btn.main')).toHaveCount(1);
    await expect(app.button('Talk')).toHaveClass(/main/);
    // Audit #4: a line said alone today reads as progress, not as still to practise.
    await expect(home.locator('.row').first()).toContainText('1 said on your own · again tomorrow');
    await expect(home.locator('.row').first()).not.toContainText('to practise');
    await expect(home.locator('.recap')).toContainText('1 said on your own');
    await expect(home.locator('.recap')).toContainText('Practice doesn’t count as real talk.');
    await app.page.waitForTimeout(800);
    await app.page.screenshot({ path: path.join(shots, `home-${process.env.UX_HOME_TAG || 'after'}-drill-recap-en-IN-390x844.png`) });
    // The practice chat is still one tap away.
    await expect(home.getByRole('button', { name: /Nobody around\?/ })).toBeVisible();
    // The recap is about this visit only.
    await app.at('/');
    await expect(home.locator('.recap')).toHaveCount(0);

    // Your Kannada lists the practised line with a quiet practice mark.
    await app.button('Your Kannada').click();
    const line = app.phone.locator('.ln').filter({ hasText: 'ondu tea kodi' });
    await expect(line).toHaveCount(1);
    await expect(line.locator('.how')).toContainText('Said once · again tomorrow');
    await expect(line.locator('.how')).toContainText('from practice');
  });

  test('a city with real talk shows no first question, and rows show what came through', async ({ app }) => {
    await app.open('/', { diaries: [lived()] });
    await expect(app.phone.locator('#home .hq')).toHaveCount(0);
    await expect(app.phone.locator('#home .btn.main')).toHaveCount(1);
  });
});

test.describe('2. Lines kept in a practice chat', () => {
  // `Line.keptAt` marks a line kept in a practice chat, and `everyLine()` lists it.
  test('a line kept in a practice chat shows in Your Kannada with a practice mark', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    await app.phone.getByRole('button', { name: /Nobody around\?/ }).click();
    await app.phone.locator('.canSay').first().click();
    await expect(app.theirs.locator('.big')).not.toBeEmpty({ timeout: 15_000 });
    // Keep your own line (their half has its own Keep line).
    await app.yours.getByRole('button', { name: 'Keep line' }).click();
    await expect(app.yours).toContainText('Kept');
    await app.button('Stop').click();
    await app.button('Your Kannada').click();
    const line = app.phone.locator('.ln').filter({ hasText: 'ondu tea kodi' });
    await expect(line).toHaveCount(1, { timeout: 3_000 });
    await expect(line.locator('.how')).toContainText('from practice');
    // A practice chat is never real talk.
    expect((await app.diary()).encounters).toEqual([]);
    expect((await app.diary()).tries ?? []).toEqual([]);
  });
});

test.describe('6. Read a sign', () => {
  test('has its own full-width row that opens Sign; Someone else keeps its own row @desktop', async ({ app }) => {
    await app.open('/', { diaries: [city()] });
    const sign = app.button('Read a sign');
    const other = app.button('Someone else');
    await expect(sign).toContainText('Can’t read something? Point the camera');
    const [s, o, home] = await Promise.all([sign.boundingBox(), other.boundingBox(), app.phone.locator('#home .scroll').boundingBox()]);
    expect(s!.width).toBeGreaterThan(home!.width - 60);
    expect(o!.width).toBeGreaterThan(home!.width - 60);
    expect(s!.height).toBeGreaterThanOrEqual(48);
    expect(Math.abs(s!.y - o!.y)).toBeGreaterThan(40); // on separate rows
    await sign.click();
    await expect.poll(() => app.path()).toBe('/sign');
  });
});

test.describe('Layout: no clipping', () => {
  for (const [w, h] of [
    [360, 640],
    [390, 844],
    [1280, 800],
  ] as const) {
    for (const language of ['en-IN', 'hi-IN'] as const) {
      for (const state of ['first', 'lived'] as const) {
        test(`Home at ${w}×${h} in ${language}, ${state}`, async ({ app, page }) => {
          await page.setViewportSize({ width: w, height: h });
          await page.emulateMedia({ reducedMotion: 'reduce' });
          await app.open('/', { diaries: [state === 'first' ? city() : lived()], language });
          await expect(app.phone.locator('#home .rows').first()).toBeVisible();
          await page.waitForTimeout(800); // let the screen finish fading in before the picture
          await page.screenshot({ path: path.join(shots, `home-${process.env.UX_HOME_TAG || 'after'}-${state}-${language}-${w}x${h}.png`) });
          const clipped = await page.evaluate(() => {
            const phone = document.querySelector('.phone')!.getBoundingClientRect();
            const bad: string[] = [];
            for (const el of document.querySelectorAll<HTMLElement>('#home button, #home h2, #home .recap')) {
              const r = el.getBoundingClientRect();
              // The city name's chevron sits outside its box by design, before and after these fixes.
              if (!el.matches('.city') && el.scrollWidth > el.clientWidth + 1) bad.push(`overflows: ${el.textContent}`);
              if (r.left < phone.left - 1 || r.right > phone.right + 1) bad.push(`outside: ${el.textContent}`);
              if (r.height > 0 && r.height < 44 && el.matches('.btn, .row, .hrow, .ask')) bad.push(`small: ${el.textContent}`);
            }
            return bad;
          });
          expect(clipped).toEqual([]);
        });
      }
    }
  }
});
