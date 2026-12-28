import type { ChatRecord } from '../src/lib/storage/sartha';
import { CITIES } from '../src/lib/content/people';
import { expect, lived, personId, test } from './support';

/* The rules every screen must keep, at seven sizes and in both languages. */
const SIZES = [[320, 568], [360, 640], [390, 664], [390, 844], [430, 932], [768, 1024], [1280, 720]] as const;

function faults(): string[] {
  const out: string[] = [];
  const phone = document.querySelector<HTMLElement>('.phone')!;
  const box = phone.getBoundingClientRect();
  const visible = (e: HTMLElement) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.sr');
  const say = (e: Element, m: string) => out.push(`${m}: ${((e as HTMLElement).innerText || e.id || String(e.className)).slice(0, 40).replace(/\n/g, ' ')}`);
  for (const e of phone.querySelectorAll<HTMLElement>('*')) {
    if (e.closest('svg') || !visible(e)) continue;
    const b = e.getBoundingClientRect();
    const css = getComputedStyle(e);
    const text = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
    if (b.width && (b.left < box.left - 1 || b.right > box.right + 1)) say(e, 'off the side');
    if (text && parseFloat(css.fontSize) < 15.9) say(e, 'text under 16px');
    if (text && e.scrollWidth > e.clientWidth + 2 && css.display !== 'inline') say(e, 'text cut');
    if (e.matches('button,input:not([type=file])') && (b.height < 47.5 || b.width < 47.5)) say(e, `small target ${Math.round(b.width)}x${Math.round(b.height)}`);
    if (e.matches('.btn') && !e.closest('.scroll') && b.bottom > box.bottom + 1) say(e, 'button below the screen');
    if (text && css.color === 'rgb(10, 43, 214)' && !e.closest('.hit,.part')) say(e, 'blue not earned');
    if (text && css.color === 'rgb(141, 146, 153)' && parseFloat(css.fontSize) < 23.9) say(e, 'light grey too small');
  }
  const top = phone.querySelector('[role=dialog]') ?? phone; // what is underneath can't be tapped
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
    const room = e.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
    if (need > room + 3) out.push(`${id} text does not fit: ${Math.round(need)} in ${Math.round(room)}`);
  }
  // Nothing you need may hang off the bottom, and the sample sign stays inside its frame.
  const floor = phone.getBoundingClientRect().bottom;
  phone.querySelectorAll('.bar .btn, .view .link').forEach((e) => e.getBoundingClientRect().bottom > floor + 1 && out.push(`off the bottom: ${e.textContent}`));
  const frame = phone.querySelector('.view')?.getBoundingClientRect();
  phone.querySelectorAll('.view .board, .view .link').forEach((e) => {
    const box = e.getBoundingClientRect();
    if (box.left < frame!.left || box.right > frame!.right || box.top < frame!.top || box.bottom > frame!.bottom) out.push(`outside the frame: ${e.className}`);
  });
  const feedback = phone.querySelector<HTMLElement>('.fb');
  if (feedback && feedback.scrollHeight > feedback.clientHeight + 2) out.push('feedback cut');
  const Latin = document.documentElement.lang === 'hi';
  if (Latin) {
    const walk = document.createTreeWalker(phone, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const value = walk.currentNode.textContent!.trim();
      if (/[A-Za-z]{2,}/.test(value.replace(/Sarvam AI|Anek|SIL Open Font License|OFL|English|Sartha/g, ''))) out.push(`English left in Hindi: ${value.slice(0, 50)}`);
    }
  }
  return out;
}

for (const [width, height] of SIZES) {
  for (const language of ['en-IN', 'hi-IN'] as const) {
    test(`${width}x${height} ${language}`, async ({ app }) => {
      test.setTimeout(90_000);
      await app.page.setViewportSize({ width, height });
      const diary = lived();
      const [tea, auto, landlord] = (['tea', 'auto', 'landlord'] as const).map((k) => personId(diary, k));
      const said = diary.lines!.filter((l) => l.personId === tea && l.heardAt);
      const lastChat: ChatRecord = { diaryId: diary.id, personId: tea, encounterId: `enc-${tea}`, guessed: true, before: Object.fromEntries(said.map((l) => [l.id, null])) };
      await app.open('/', { diaries: [diary], language, extra: { sartha_last_chat_v1: lastChat } });
      const bad: string[] = [];
      const look = async (name: string) => {
        await app.page.evaluate(() => document.fonts.ready);
        await app.page.waitForTimeout(250);
        bad.push(...(await app.page.evaluate(faults)).map((m) => `${name}: ${m}`));
      };
      const lines = diary.lines!.filter((l) => l.personId === auto);
      const screens = ['/', `/person/${auto}`, `/person/${landlord}`, `/practise/${tea}`, `/practise/${auto}/${lines[0].id}`, '/lines', '/place', '/place/new', '/about', '/add', '/sign', '/just', `/talk/${tea}`, `/talk/${tea}/pretend`];
      for (const path of screens) {
        await app.at(path);
        await look(path.split('/').slice(0, 2).join('/') + (path.endsWith('pretend') ? ' pretend' : ''));
      }
      await app.phone.locator('.canSay').click();
      await expect(app.theirs.locator('.big')).not.toBeEmpty();
      await look('pretend answered');
      await app.at(`/talk/${auto}`);
      await app.phone.locator('#youSide .problem .btn.main').click();
      await look('type sheet');
      await app.phone.getByRole('dialog').locator('.opt').first().click();
      await expect(app.theirs.locator('.reply')).toBeVisible();
      await look('talk typed');
      await app.theirs.locator('.reply button').last().click();
      await look('number pad');
      await app.page.keyboard.press('Escape');
      await app.phone.locator('#talkBar .btn').nth(1).click();
      await look('held up');
      expect([...new Set(bad)]).toEqual([]);
    });
  }
}

// Every local language, with its own font, where space is shortest.
for (const { languageCode, name } of CITIES.filter((c, i) => CITIES.findIndex((x) => x.languageCode === c.languageCode) === i).map((c) => ({ languageCode: c.languageCode, name: c.name.en }))) {
  test(`${name} fits a small phone`, async ({ app }) => {
    await app.page.setViewportSize({ width: 320, height: 568 });
    const diary = lived(name);
    const [tea, auto] = (['tea', 'auto'] as const).map((k) => personId(diary, k));
    await app.open('/', { diaries: [diary] });
    const bad: string[] = [];
    for (const path of ['/', `/person/${auto}`, `/practise/${tea}`, `/practise/${auto}`, '/lines', '/sign', `/talk/${tea}`]) {
      await app.at(path);
      await app.page.evaluate(() => document.fonts.ready);
      await app.page.waitForTimeout(250);
      bad.push(...(await app.page.evaluate(faults)).map((m) => `${path.split('/')[1]}: ${m}`));
    }
    await expect(app.theirs).toHaveAttribute('lang', languageCode.slice(0, 2) === 'od' ? 'or' : languageCode.slice(0, 2));
    await app.type('Is it far?');
    await expect(app.theirs.locator('.big')).toHaveText(/[\u0900-\u0D7F]/);
    // Polled: the reply line can be swapped for a new element just as it is read (flaky before this change too).
    await expect.poll(() => app.theirs.locator('.big').evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/Anek/);
    await expect(app.theirs.locator('.reply')).toBeVisible();
    bad.push(...(await app.page.evaluate(faults)).map((m) => `answering: ${m}`));
    expect([...new Set(bad)]).toEqual([]);
  });
}

for (const [width, height] of SIZES) test(`first screens fit, ${width}x${height}`, async ({ app }) => {
  await app.page.setViewportSize({ width, height });
  await app.open('/');
  const bad = await app.page.evaluate(faults);
  await app.phone.getByRole('button', { name: /You read/ }).click();
  bad.push(...(await app.page.evaluate(faults)));
  expect(bad).toEqual([]);
});
