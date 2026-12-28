import { test as base, expect, type Locator, type Page } from '@playwright/test';
import type { Diary, PersonKind, UserLanguage } from '../src/types';
import { CITIES } from '../src/lib/content/people';
import { addPerson, createCity, effectivePersonIds, recordSaid, recordTry, type ChatRecord } from '../src/lib/storage/sartha';
import { BASE } from '../src/lib/router';

export { expect, BASE };

export const city = (name = 'Bengaluru'): Diary => createCity(CITIES.find((c) => c.name.en === name)!);
export const personId = (diary: Diary, kind: PersonKind) => diary.people!.find((p) => p.kind === kind)!.id;
export const lineId = (diary: Diary, kind: PersonKind, meaning: string) =>
  diary.lines!.find((l) => effectivePersonIds(l).includes(personId(diary, kind)) && l.meaning.en === meaning)!.id;

/** Bengaluru after a few weeks: tea and auto met, a few lines through. */
export function lived(name = 'Bengaluru', daysAgo = 1): Diary {
  let diary = city(name);
  const [tea, auto] = diary.people!.map((p) => p.id);
  const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  for (const id of [auto, tea]) {
    let chat: ChatRecord = { diaryId: diary.id, personId: id, encounterId: `enc-${id}`, guessed: false, before: {} };
    for (const [i, line] of diary.lines!.filter((l) => effectivePersonIds(l).includes(id)).slice(0, 4).entries()) {
      const said = recordSaid(diary, chat, {
        personId: id,
        encounterId: chat.encounterId,
        turn: {
          id: `${id}-${i}`,
          speaker: line.who === 'you' ? 'user' : 'local',
          originalText: line.nativeScript,
          originalLanguage: diary.languageCode,
          translatedText: line.meaning.en!,
          nativeScript: line.nativeScript,
          romanized: line.sound.en!,
          setuIntermediaryNote: '',
          timestamp: at,
        },
        keep: { who: line.who, source: line.who === 'you' ? 'phone' : 'them', meaning: line.meaning.en! },
        user: 'en-IN',
      });
      ({ diary, chat } = said);
    }
  }
  const first = diary.lines!.find((l) => effectivePersonIds(l).includes(tea) && l.who === 'you')!;
  return recordTry(diary, first.id, true, []);
}

export const withPerson = (diary: Diary, label: string) => addPerson(diary, { kind: 'other', label });

interface OpenOptions {
  diaries?: Diary[];
  language?: UserLanguage;
  loud?: boolean;
  begun?: boolean;
  /** heard: Chrome's stand-in voice. refused: the browser says no. ask: not asked yet. */
  mic?: 'heard' | 'refused' | 'ask' | 'none';
  extra?: Record<string, unknown>;
}

export class Sartha {
  readonly phone: Locator;
  readonly yours: Locator;
  readonly theirs: Locator;
  constructor(readonly page: Page) {
    this.phone = page.locator('.phone');
    this.yours = page.locator('#youSide');
    this.theirs = page.locator('#themSide');
  }

  button(name: string | RegExp) {
    return this.phone.getByRole('button', { name, exact: typeof name === 'string' });
  }

  async open(path: string, { diaries = [], language = 'en-IN', loud = false, begun = true, mic = 'refused', extra = {} }: OpenOptions = {}) {
    const kept: Record<string, unknown> = { ...extra };
    if (diaries.length) {
      kept.lets_talk_diaries_v2 = diaries;
      kept.lets_talk_active_id_v2 = diaries[0].id;
      kept.sartha_profile_v1 = { language, loud, begun };
    }
    await this.page.addInitScript(
      ({ kept, mic }) => {
        if (!sessionStorage.getItem('e2e-seeded')) {
          for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
          sessionStorage.setItem('e2e-seeded', '1');
        }
        const state = { heard: 'granted', ask: 'prompt', refused: 'denied', none: 'prompt' }[mic];
        const query = navigator.permissions.query.bind(navigator.permissions);
        navigator.permissions.query = ((d: PermissionDescriptor) =>
          (d.name as string) === 'microphone' ? Promise.resolve({ state } as PermissionStatus) : query(d)) as typeof query;
        if (mic === 'refused') navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('No', 'NotAllowedError'));
        if (mic === 'none') navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('No', 'NotFoundError'));
      },
      { kept, mic }
    );
    await this.page.goto(BASE + path);
    await expect(this.phone.locator('.screen')).toBeVisible();
  }

  async at(path: string) {
    await this.page.goto(BASE + path);
    await expect(this.phone.locator('.screen')).toBeVisible();
  }

  path() {
    return new URL(this.page.url()).pathname.slice(BASE.length) || '/';
  }

  kept<T>(key: string): Promise<T> {
    return this.page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);
  }

  diary = async (): Promise<Diary> => (await this.kept<Diary[]>('lets_talk_diaries_v2'))[0];

  /** Changes what the server says, for one route. */
  async change(route: string, change: (body: Record<string, unknown>, n: number) => Record<string, unknown> | null) {
    let n = 0;
    await this.page.route(`**/api/sarvam/${route}`, async (r) => {
      const response = await r.fetch();
      const next = change(await response.json(), (n += 1));
      if (!next) return r.fulfill({ response });
      await r.fulfill({ response, json: next });
    });
  }

  /** The server refuses, the way it does when calls run out. */
  async refuse(route: string, code: 'DAILY_CAP' | 'SESSION_CAP' | 'BURST_LIMIT' | 'broken') {
    await this.page.route(`**/api/sarvam/${route}`, (r) =>
      code === 'broken' ? r.fulfill({ status: 500, json: { error: 'x' } }) : r.fulfill({ status: 429, json: { error: 'x', code } })
    );
  }

  /** Says a typed line to them. */
  async type(text: string) {
    await this.phone.getByRole('button', { name: /^Type( instead)?$/ }).first().click();
    await this.phone.getByRole('textbox').fill(text);
    await this.phone.getByRole('textbox').press('Enter');
    await expect(this.phone.getByRole('dialog')).toHaveCount(0);
  }
}

export const test = base.extend<{ app: Sartha }>({
  app: async ({ page }, use) => {
    const wrong: string[] = [];
    page.on('pageerror', (e) => wrong.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) wrong.push(m.text());
    });
    await use(new Sartha(page));
    expect(wrong, 'errors in the browser').toEqual([]);
  },
});
