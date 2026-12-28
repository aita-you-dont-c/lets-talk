import type { Page } from '@playwright/test';
import { CITIES } from '../src/lib/content/people';
import { createCity } from '../src/lib/storage/sartha';
import { READER_LANGUAGES } from '../src/lib/i18n/languages';
import { BASE, expect, personId, test } from './support';

/* Audit fix #1: a city's name on Home never splits inside a word (பெங்க/ளூரு), and nothing spills out of the
   phone, for every reader language and every city, at the two small phone sizes. Sample mode only. */

/** Words of an element that render across more than one line, plus whether it is wider than its box. */
function brokenWords(page: Page, selector: string) {
  return page.evaluate((sel) => {
    const out: Array<{ text: string; broken: string[]; overflow: boolean; outside: boolean }> = [];
    const phone = document.querySelector('.phone')!.getBoundingClientRect();
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      const broken: string[] = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? '';
        for (const m of text.matchAll(/\S+/g)) {
          const range = document.createRange();
          range.setStart(node, m.index!);
          range.setEnd(node, m.index! + m[0].length);
          const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.top)));
          if (tops.size > 1) broken.push(m[0]);
        }
      }
      const box = el.getBoundingClientRect();
      out.push({
        text: el.textContent ?? '',
        broken,
        // Wider than the row it sits in (the title's own box is only as wide as its text).
        overflow: (() => {
          const row = el.closest<HTMLElement>('.top') ?? el.parentElement!;
          const css = getComputedStyle(row);
          return el.scrollWidth > row.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) + 1;
        })(),
        outside: box.left < phone.left - 1 || box.right > phone.right + 1,
      });
    }
    return out;
  }, selector);
}

const diaries = CITIES.map((c) => createCity(c));

for (const size of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]) {
  for (const reader of READER_LANGUAGES) {
    test(`Home city name stays whole: ${reader.code} at ${size.width}×${size.height}`, async ({ app }) => {
      test.setTimeout(90_000);
      await app.page.setViewportSize(size);
      await app.open('/', { diaries, language: reader.code });
      let checked = 0;
      for (const diary of diaries) {
        await app.page.evaluate((id) => localStorage.setItem('lets_talk_active_id_v2', id), diary.id);
        await app.page.goto(BASE + '/');
        // A reader whose own language a city speaks is sent elsewhere; that city has no Home for them.
        if (!(await app.phone.locator('#home').isVisible())) continue;
        await app.page.evaluate(() => document.fonts.ready);
        await expect(app.phone.locator('#home .city')).toBeVisible();
        const [city] = await brokenWords(app.page, '#home .city');
        expect(city.broken, `${reader.code} ${diary.city}: "${city.text}" splits inside a word`).toEqual([]);
        expect(city.overflow, `${reader.code} ${diary.city}: "${city.text}" is wider than its row`).toBe(false);
        expect(city.outside, `${reader.code} ${diary.city}: "${city.text}" spills out of the phone`).toBe(false);
        const [link] = await brokenWords(app.page, '#home .top > .link');
        expect(link.outside, `${reader.code} ${diary.city}: "${link.text}" spills out of the phone`).toBe(false);
        checked += 1;
      }
      expect(checked).toBeGreaterThanOrEqual(CITIES.length - 3);
    });
  }
}

test('who-said labels on a person page are never split inside a word, in any reader language', async ({ app }) => {
  test.setTimeout(90_000);
  await app.page.setViewportSize({ width: 360, height: 640 });
  const diary = diaries.find((d) => d.languageCode === 'mr-IN')!;
  await app.open('/', { diaries: [diary] });
  for (const reader of READER_LANGUAGES) {
    for (const kind of ['tea', 'auto'] as const) {
      await app.page.evaluate((code) => {
        const profile = JSON.parse(localStorage.getItem('sartha_profile_v1') ?? '{}');
        localStorage.setItem('sartha_profile_v1', JSON.stringify({ ...profile, language: code }));
      }, reader.code);
      await app.page.goto(`${BASE}/person/${personId(diary, kind)}`);
      if (!(await app.phone.locator('.ln .w').first().isVisible())) continue;
      await app.page.evaluate(() => document.fonts.ready);
      for (const label of await brokenWords(app.page, '.ln .w')) {
        expect(label.broken, `${reader.code} ${kind}: "${label.text}" splits inside a word`).toEqual([]);
      }
    }
  }
});
