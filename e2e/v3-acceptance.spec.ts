import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { city, expect, lineId, lived, personId, test } from './support';

test.describe('Sartha v3 Acceptance Suite (WP-5 / Gate 3 & Gate 6A)', () => {
  for (const [cityName, langTag, scriptRe] of [
    ['Bhubaneswar', 'od-IN', /[\u0B00-\u0B7F]/],
    ['Chennai', 'ta-IN', /[\u0B80-\u0BFF]/],
  ] as const) {
    test(`1. Unscripted Barber in ${cityName} (${langTag}) custom situation prep @desktop`, async ({ app }) => {
      const diary = city(cityName);
      await app.open('/', { diaries: [diary] });
      await app.button('Someone else').click();
      await app.phone.getByPlaceholder(/barber/i).fill('Barber');
      await app.phone.getByPlaceholder(/Indiranagar/i).fill('Station Road');
      await app.phone.getByPlaceholder(/short on the sides/i).fill('Short on the sides, trim a little');
      await app.button('Add').click();

      await expect(app.phone.getByRole('heading', { level: 1 })).toHaveText('Barber · Station Road');
      await expect.poll(async () => {
        const d = await app.diary();
        return (d.lines ?? []).filter((l) => l.situation === 'Short on the sides, trim a little').length;
      }).toBeGreaterThanOrEqual(4);

      const saved = await app.diary();
      const prepLines = (saved.lines ?? []).filter((l) => l.situation === 'Short on the sides, trim a little');
      expect(prepLines.filter((l) => l.who === 'you').length).toBeGreaterThanOrEqual(3);
      expect(prepLines.filter((l) => l.who === 'them').length).toBeGreaterThanOrEqual(1);
      for (const l of prepLines) {
        expect(l.nativeScript).toMatch(scriptRe);
        expect(l.nativeScript).not.toMatch(/[\u0C80-\u0CFF]/); // zero Kannada leakage
        expect(l.sound.en).toBeTruthy();
        expect(l.sound.hi).toMatch(/[\u0900-\u097F]/);
      }
    });
  }

  test('2. Recall-from-meaning first Practise: alone vs peeked, and 2-IST-day Known progression', async ({ app }) => {
    const diary = city();
    const teaId = personId(diary, 'tea');
    const oneTeaId = lineId(diary, 'tea', 'One tea, please');
    const howMuchId = lineId(diary, 'tea', 'How much?');

    await app.change('practice', (b) => ({ ...b, mocked: false }));

    // Case A: Peeked (`Show sound` first -> records `how: 'peeked'`)
    await app.open(`/practise/${teaId}/${howMuchId}`, { diaries: [diary], mic: 'heard' });
    await expect(app.phone.locator('.word')).toContainText('· · ·');
    await app.button('Show sound').click();
    await expect(app.phone.locator('.word')).not.toContainText('· · ·');
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it. That came through', { timeout: 20_000 });
    let saved = await app.diary();
    expect(saved.tries!.find((tr) => tr.lineId === howMuchId)?.how).toBe('peeked');

    // Case B: Direct recall without peeking (`how: 'alone'`) -> Day 1 stays `Getting there`, Day 2 reaches `Known`
    await app.at(`/practise/${teaId}/${oneTeaId}`);
    await expect(app.phone.locator('.word')).toContainText('· · ·');
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it — recalled on your own', { timeout: 20_000 });
    saved = await app.diary();
    const day1Tries = saved.tries!.filter((tr) => tr.lineId === oneTeaId);
    expect(day1Tries).toHaveLength(1);
    expect(day1Tries[0].how).toBe('alone');

    // Backdate first try by 2 IST days and recall again -> `Known`
    await app.page.evaluate((targetLineId) => {
      const diaries = JSON.parse(localStorage.getItem('lets_talk_diaries_v2') ?? '[]');
      const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString();
      diaries[0].tries = diaries[0].tries.map((tr: { lineId: string; at: string }) =>
        tr.lineId === targetLineId ? { ...tr, at: twoDaysAgo } : tr
      );
      localStorage.setItem('lets_talk_diaries_v2', JSON.stringify(diaries));
    }, oneTeaId);

    await app.page.reload();
    await app.at(`/practise/${teaId}/${oneTeaId}`);
    await app.button('Say it').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it — recalled on your own', { timeout: 20_000 });
    for (let i = 0; i < 8 && !(await app.phone.getByText('Next time you see them').count()); i += 1) {
      await app.phone.getByRole('button', { name: /Next line|Finish/ }).click();
    }
    await expect(app.phone.locator('.res').filter({ hasText: 'ondu tea kodi' })).toContainText('Known');
  });

  test('3. Catch it listening drill works offline once audio is cached and never uses blue', async ({ app }) => {
    const diary = city();
    const teaId = personId(diary, 'tea');
    const sugarId = lineId(diary, 'tea', 'Shall I add sugar?');

    await app.open(`/practise/${teaId}/${sugarId}`, { diaries: [diary] });
    await expect(app.phone).toContainText('Listen, then pick what they meant');
    // Warm the local TTS cache while online
    await app.button(/Hear it|Play again/).click();
    await expect(app.button(/Hear it slower|Play again/)).toBeEnabled({ timeout: 15_000 });

    // Step back to PersonPage, go offline, and re-open the `them` line via SPA router
    await app.phone.locator('.backb').click();
    await expect(app.phone.locator('#person')).toBeVisible();
    await app.page.context().setOffline(true);

    await app.phone.locator('button.ln', { hasText: 'Shall I add sugar?' }).click();
    await expect(app.phone).toContainText('Listen, then pick what they meant');
    await app.button(/Hear it|Play again/).click();
    await expect(app.phone.locator('.fb')).not.toContainText('No signal');
    await app.button('Shall I add sugar?').click();
    await expect(app.phone.locator('.fb')).toContainText('Got it. You caught what they meant');
    await expect(app.phone.locator('.hit')).toHaveCount(0);
    const wordColor = await app.phone.locator('.word').evaluate((e) => getComputedStyle(e).color);
    expect(wordColor).toBe('rgb(23, 24, 28)'); // --ink, never #0A2BD6 blue
    await app.page.context().setOffline(false);
  });

  test('5. PastTalk transcript + speaker swap + keep line + LineSheet delete/undo/fix meaning', async ({ app }) => {
    const diary = lived();
    const teaId = personId(diary, 'tea');
    diary.encounters[0].personId = teaId;
    diary.encounters[0].turns.push({
      id: 'unkept-turn-1',
      speaker: 'local',
      originalText: 'ಬಿಸಿ ಬಿಸಿ ಇದೆ',
      originalLanguage: 'kn-IN',
      translatedText: 'It is piping hot',
      englishMeaning: 'It is piping hot',
      nativeScript: 'ಬಿಸಿ ಬಿಸಿ ಇದೆ',
      romanized: 'bisi bisi ide',
      setuIntermediaryNote: '',
      timestamp: new Date().toISOString(),
    });

    await app.open(`/person/${teaId}`, { diaries: [diary] });
    await expect(app.phone).toContainText('Past talks');
    await app.phone.locator('button.opt').first().click();
    await expect(app.phone.locator('#past-talk')).toBeVisible();

    // Keep the unkept turn
    await app.button('Keep line').first().click();
    await expect(app.phone).toContainText('It is piping hot');

    // Swap speaker on the local turn (`Was you` -> flips to `Was Seller`)
    const wasYouBefore = await app.button('Was you').count();
    await app.button('Was you').first().click();
    await expect(app.button('Was you')).toHaveCount(wasYouBefore - 1);
    await expect(app.phone).toContainText('Was Seller');

    // Back to PersonPage -> open LineManageSheet (`···` / `More about this line`)
    await app.phone.locator('.backb').click();
    await expect(app.phone.locator('#person')).toBeVisible();

    await app.phone.getByRole('button', { name: /More about this line/ }).first().click();
    await app.button('Delete line').click();
    await expect(app.phone).toContainText('Line removed');
    await app.button('Undo').click();
    await expect(app.phone).not.toContainText('Line removed');

    // Delete again and verify it stays hidden across reload
    const countBeforeDelete = await app.phone.getByRole('button', { name: /More about this line/ }).count();
    await app.phone.getByRole('button', { name: /More about this line/ }).first().click();
    await app.button('Delete line').click();
    await app.page.reload();
    await expect(app.phone.getByRole('button', { name: /More about this line/ })).toHaveCount(countBeforeDelete - 1);

    // Fix meaning preserves TryRecord history via aliases
    await app.change('bridge', (b) => ({
      ...b,
      mocked: false,
      nativeScript: 'ಒಂದು ಫಿಲ್ಟರ್ ಕಾಫಿ ಕೊಡಿ',
      translatedText: 'ಒಂದು ಫಿಲ್ಟರ್ ಕಾಫಿ ಕೊಡಿ',
      meaning: 'One filter coffee, please',
      sound: 'ondu filter coffee kodi',
    }));
    await app.phone.getByRole('button', { name: /More about this line/ }).first().click();
    await app.button('Fix meaning').click();
    await app.phone.getByRole('dialog').getByRole('textbox').fill('One filter coffee, please');
    await app.button('Update line').click();
    await expect(app.phone).toContainText('One filter coffee, please');
  });

  test('6. Free-input Pretend ("The tap in my kitchen is leaking"), Sample banner, 0-try isolation & 503 missing-key notice', async ({ app }) => {
    const diary = city();
    const landlordId = personId(diary, 'landlord');
    await app.open(`/talk/${landlordId}/pretend`, { diaries: [diary] });

    // Sample mode banner is visible when SARVAM_MOCK_MODE=true
    await expect(app.phone.locator('.sampleBar')).toContainText('Sample mode');
    await expect(app.theirs).toContainText('Nothing here counts as real talk');

    // Type open-ended sentence in Pretend
    await app.button('Say or type your own line').click();
    await app.phone.getByRole('dialog').getByRole('textbox').fill('The tap in my kitchen is leaking');
    await app.button('Send').click();
    await expect(app.theirs.locator('.big')).not.toBeEmpty({ timeout: 15_000 });

    // Zero TryRecords and zero real encounters recorded in Pretend
    const afterPretend = await app.diary();
    expect(afterPretend.tries ?? []).toEqual([]);
    expect(afterPretend.encounters).toEqual([]);
    expect(afterPretend.knownWords ?? []).toEqual([]);

    // Explicit Keep line saves phrase as starter without creating TryRecords
    await app.theirs.getByRole('button', { name: 'Keep line' }).click();
    await expect(app.theirs).toContainText('Kept');
    expect((await app.diary()).tries ?? []).toEqual([]);

    // Simulate HTTP 503 MISSING_API_KEY -> shows honest setup error, never silent canned fallback
    await app.page.route('**/api/sarvam/simulate', (r) =>
      r.fulfill({
        status: 503,
        json: {
          error: 'Live translation is not configured on this server.',
          code: 'MISSING_API_KEY',
          guardrailStatus: { mockMode: false },
        },
      })
    );
    await app.button('Say or type your own line').click();
    await app.phone.getByRole('dialog').getByRole('textbox').fill('Can a plumber come at 5pm?');
    await app.button('Send').click();
    await expect(app.yours).toContainText('Live translation is not set up on this server.');
  });

  test('7. Portable JSON backup Save a copy & Bring back a copy round-trip in Place', async ({ app }) => {
    const seeded = lived();
    await app.open('/place', { diaries: [seeded] });

    const downloadPromise = app.page.waitForEvent('download');
    await app.button('Save a copy').click();
    const download = await downloadPromise;
    const tmpFile = path.join(os.tmpdir(), `sartha-e2e-backup-${Date.now()}.json`);
    await download.saveAs(tmpFile);
    const exportedJson = JSON.parse(fs.readFileSync(tmpFile, 'utf8'));
    expect(exportedJson.version).toBe(3);
    expect(exportedJson.diaries).toHaveLength(1);

    // Replace storage with a fresh Chennai diary, reload, then import the Bengaluru backup and verify restoration
    const freshChennai = city('Chennai');
    await app.page.evaluate((chennai) => {
      localStorage.setItem('lets_talk_diaries_v2', JSON.stringify([chennai]));
      localStorage.setItem('lets_talk_active_id_v2', chennai.id);
    }, freshChennai);
    await app.page.reload();
    await expect(app.phone).toContainText('Chennai');

    await app.phone.locator('input[type=file]').setInputFiles(tmpFile);
    await expect(app.phone).toContainText('Copy brought back.');
    await expect(app.phone).toContainText('Bengaluru');
    fs.unlinkSync(tmpFile);
  });
});
