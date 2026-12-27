import { expect, test, type Locator, type Page } from '@playwright/test';

const KANNADA_RE = /[\u0C80-\u0CFF]/;
const TAMIL_RE = /[\u0B80-\u0BFF]/;

type Rect = { x: number; y: number; width: number; height: number };

function intersectionArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return ox * oy;
}

async function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore benign headless audio autoplay / missing favicon noise
      if (!text.includes('NotAllowedError') && !text.includes('play() failed')) {
        consoleErrors.push(text);
      }
    }
  });

  return { pageErrors, consoleErrors };
}

async function expectUnobstructed(locator: Locator, label: string) {
  await expect(locator, `${label} should be visible`).toBeVisible();
  await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await expect.poll(async () => {
    return locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const cx = Math.max(0, Math.min(window.innerWidth - 1, r.left + r.width / 2));
      const cy = Math.max(0, Math.min(window.innerHeight - 1, r.top + r.height / 2));
      const topEl = document.elementFromPoint(cx, cy);
      return Boolean(topEl && (topEl === el || el.contains(topEl) || topEl.contains(el)));
    });
  }, { message: `${label} center point should not be occluded`, timeout: 5000 }).toBe(true);
}

async function readModelCount(container: Locator, modelName: string): Promise<number> {
  const valueText = await container.evaluate((el, target) => {
    const spans = Array.from(el.querySelectorAll('span'));
    const idx = spans.findIndex((s) => (s.textContent || '').trim() === target);
    if (idx < 0 || idx + 1 >= spans.length) return '0';
    return (spans[idx + 1].textContent || '0').trim();
  }, modelName);
  return Number.parseInt(valueText, 10) || 0;
}

test.describe("Let's Talk S1–S8b — Automated E2E & UX-01..UX-12 Regression Suite", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (window.name !== '__lets_talk_e2e_seeded__') {
        window.localStorage.clear();
        window.sessionStorage.clear();
        window.name = '__lets_talk_e2e_seeded__';
      }
    });
  });

  test('@smoke loads starter diary, PWA manifest, and responsive shell with zero overflow', async ({
    page,
  }, testInfo) => {
    const { pageErrors, consoleErrors } = await attachErrorCollectors(page);

    const manifestRes = await page.request.get('/manifest.json');
    expect(manifestRes.ok()).toBeTruthy();
    const manifest = await manifestRes.json();
    expect(manifest.name).toBeTruthy();

    await page.goto('/');

    // Pre-seeded Bengaluru — Kannada starter diary is immediately visible
    await expect(
      page.getByRole('button', {
        name: /Active diary: Bengaluru Kannada\. Tap to switch city\./i,
      })
    ).toBeVisible();

    // Bottom 3-stage navigation is visible and meets touch-target ergonomics (>=48px)
    const nav = page.getByRole('navigation', { name: 'Primary diary modes' });
    await expect(nav).toBeVisible();
    for (const label of ['Prep', 'Bridge', 'Leisure']) {
      const btn = nav.getByRole('button', { name: label, exact: true });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box?.height ?? 0, `${label} nav height`).toBeGreaterThanOrEqual(48);
    }

    // No horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    // Responsive shell verification
    const desktopRail = page.getByRole('complementary', {
      name: /Insights and simulated launcher rail/i,
    });
    if (testInfo.project.name.includes('desktop')) {
      await expect(desktopRail).toBeVisible();
    } else {
      await expect(desktopRail).toBeHidden();
      // Mobile telemetry drawer opens & closes cleanly
      await page.getByRole('button', { name: /Open Insights and Simulator/i }).click();
      const drawer = page.getByRole('dialog', { name: /Insights and simulator drawer/i });
      await expect(drawer).toBeVisible();
      await page.getByRole('button', { name: /Close insights drawer/i }).click();
      await expect(drawer).toBeHidden();
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('UX-01: bottom CTAs are unobstructed and no internal Pins toolbar is rendered', async ({
    page,
  }) => {
    const { pageErrors } = await attachErrorCollectors(page);

    await page.goto('/');

    // Wait for initial sample/telemetry banner so layout has settled
    await expect(page.getByText(/Sample mode/i)).toBeVisible();

    // Consumer build must never render the internal review/pins toolbar
    await expect(page.getByRole('toolbar', { name: 'Design annotation controls' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Pins \(/i })).toHaveCount(0);

    // Home CTA unobstructed
    const switchBtn = page.getByRole('button', { name: /Switch or add city/i });
    await expectUnobstructed(switchBtn, 'Switch or add city CTA');

    // Prep CTA unobstructed
    const nav = page.getByRole('navigation', { name: 'Primary diary modes' });
    await nav.getByRole('button', { name: 'Prep', exact: true }).click();
    const takeToBridgeBtn = page.getByRole('button', { name: /Take to Bridge/i });
    await expectUnobstructed(takeToBridgeBtn, 'Take to Bridge CTA');

    // Bridge keyboard Send message CTA unobstructed
    await takeToBridgeBtn.click();
    await page.getByRole('button', { name: 'Toggle keyboard text input' }).click();
    const composerInput = page.getByPlaceholder(/Type to speak polite Kannada/i);
    await composerInput.fill('Hello, how much to Indiranagar?');
    const sendBtn = page.getByRole('button', { name: 'Send message' });
    await expectUnobstructed(sendBtn, 'Send message CTA');

    // Start Listening button also unobstructed when composer is closed
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    const startMicBtn = page.getByRole('button', { name: /Start Listening \(Mic\)/i });
    await expectUnobstructed(startMicBtn, 'Start Listening (Mic) CTA');

    expect(pageErrors).toEqual([]);
  });

  test('UX-02: returning Chennai (Tamil) Prep keeps Refresher, tabs, card actions, and Prev/Next un-squashed and non-overlapping', async ({
    page,
  }) => {
    const { pageErrors } = await attachErrorCollectors(page);
    await page.goto('/');

    // Switch to pre-seeded returning Chennai (Tamil) diary
    await page
      .getByRole('button', {
        name: /Active diary: Bengaluru Kannada\. Tap to switch city\./i,
      })
      .click();
    const switcher = page.getByRole('dialog', { name: 'City Diary Switcher' });
    await expect(switcher).toBeVisible();
    await switcher.getByRole('button', { name: /Chennai/i }).first().click();

    await expect(
      page.getByRole('button', {
        name: /Active diary: Chennai Tamil\. Tap to switch city\./i,
      })
    ).toBeVisible();

    // Open Prep
    await page.getByRole('navigation', { name: 'Primary diary modes' }).getByRole('button', { name: 'Prep', exact: true }).click();

    // Assert Quick Refresher and Prep filter tablist are both >= 36px tall (never squashed)
    const refresherHeading = page.getByText(/Quick Refresher/i).first();
    await expect(refresherHeading).toBeVisible();
    const refresherBox = await refresherHeading.evaluate((el) => {
      const container = el.closest('div.rounded-xl');
      const r = (container ?? el).getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    expect(refresherBox.height, 'Quick Refresher height').toBeGreaterThanOrEqual(36);

    const prepTabs = page.getByRole('tablist', { name: 'Prep situation filter' });
    await expect(prepTabs).toBeVisible();
    const tabsBox = await prepTabs.boundingBox();
    expect(tabsBox?.height ?? 0, 'Prep situation filter tablist height').toBeGreaterThanOrEqual(36);

    // Select Auto / Transit (multi-line Tamil card, 1 card total)
    await prepTabs.getByRole('tab', { name: 'Auto / Transit' }).click();
    await expect(page.getByText('Card 1 of 1')).toBeVisible();

    // Verify Tamil script rendered on card
    const card = page.locator('article').first();
    await expect(card).toBeVisible();
    const cardText = await card.innerText();
    expect(TAMIL_RE.test(cardText), 'Expected Tamil script on Chennai Prep card').toBe(true);

    // Assert card action buttons (1.0× / 0.75× / Pin) do NOT overlap Prev / Next
    const normalBtn = card.getByRole('button', { name: '1.0×', exact: true });
    const slowBtn = card.getByRole('button', { name: '0.75×', exact: true });
    const pinBtn = card.getByRole('button', { name: /^Pin(ned)?$/ });
    const prevBtn = page.getByRole('button', { name: 'Prev', exact: true });
    const nextBtn = page.getByRole('button', { name: 'Next', exact: true });

    await expect(prevBtn).toBeDisabled();
    await expect(nextBtn).toBeDisabled();

    const nBox = await normalBtn.boundingBox();
    const sBox = await slowBtn.boundingBox();
    const pBox = await pinBtn.boundingBox();
    const prevBox = await prevBtn.boundingBox();
    const nextBox = await nextBtn.boundingBox();

    expect(nBox && sBox && pBox && prevBox && nextBox).toBeTruthy();
    const cardButtonsBottom = Math.max(
      nBox!.y + nBox!.height,
      sBox!.y + sBox!.height,
      pBox!.y + pBox!.height
    );
    const prevNextTop = Math.min(prevBox!.y, nextBox!.y);
    expect(
      cardButtonsBottom,
      `Card buttons bottom (${cardButtonsBottom}) should be <= Prev/Next top (${prevNextTop})`
    ).toBeLessThanOrEqual(prevNextTop + 0.5);

    // Play slow pronunciation clip (mock TTS returns valid WAV at 0 credits)
    await slowBtn.click();

    expect(pageErrors).toEqual([]);
  });

  test('UX-03, UX-04, UX-05, UX-06, UX-07, UX-09: Bridge mic clarity, chip spacing, 3-line cards, simulated auto reply, and Souvenir capture', async ({
    page,
  }, testInfo) => {
    const { pageErrors } = await attachErrorCollectors(page);
    const isMobile = testInfo.project.name.includes('mobile');

    await page.goto('/');

    // Open Live Bridge from bottom nav
    await page.getByRole('navigation', { name: 'Primary diary modes' }).getByRole('button', { name: 'Bridge', exact: true }).click();

    // UX-03 & UX-09: Start Listening (Mic), header Back / End & Pocket, zero "Saaras v4" in Bridge screen
    await expect(page.getByRole('button', { name: /Start Listening \(Mic\)/i })).toBeVisible();
    const backBtn = page.getByRole('button', { name: 'Back to diary' });
    await expect(backBtn).toContainText('Back');
    const endBtn = page.getByRole('button', { name: 'End & Pocket' });
    await expect(endBtn).toBeVisible();

    const mainText = await page.getByRole('main').innerText();
    expect(mainText).not.toContain('Saaras v4');

    // Toggle Hands-Free <-> Manual (both >= 48px tall) and assert LiveMicMeter sublabel updates
    const handsFreeBtn = page.getByRole('button', { name: 'Hands-Free', exact: true });
    const manualBtn = page.getByRole('button', { name: 'Manual', exact: true });
    const hfBox = await handsFreeBtn.boundingBox();
    const manBox = await manualBtn.boundingBox();
    expect(hfBox?.height ?? 0, 'Hands-Free toggle height').toBeGreaterThanOrEqual(48);
    expect(manBox?.height ?? 0, 'Manual toggle height').toBeGreaterThanOrEqual(48);

    await manualBtn.click();
    await expect(page.getByRole('status').filter({ hasText: /Mic OFF/i }).first()).toContainText(
      /My Turn.*Local's Turn/i
    );
    await handsFreeBtn.click();
    await expect(page.getByRole('status').filter({ hasText: /Mic OFF/i }).first()).toContainText(
      /Start Listening \(Mic\)/i
    );

    // UX-07: +3 rescues and Keyboard button have 0 px² intersection
    const rescuesBtn = page.getByRole('button', { name: '+3 rescues' });
    const keyboardBtn = page.getByRole('button', { name: 'Toggle keyboard text input' });
    const rBox = await rescuesBtn.boundingBox();
    const kBox = await keyboardBtn.boundingBox();
    expect(rBox && kBox).toBeTruthy();
    if (isMobile) {
      expect(rBox!.height, '+3 rescues height').toBeGreaterThanOrEqual(48);
      expect(kBox!.height, 'Keyboard button height').toBeGreaterThanOrEqual(48);
    }
    expect(
      intersectionArea(rBox!, kBox!),
      '+3 rescues and Keyboard button must not overlap'
    ).toBe(0);

    // UX-04: Open keyboard fallback & send user message
    await keyboardBtn.click();
    const composerInput = page.getByPlaceholder(/Type to speak polite Kannada/i);
    await composerInput.fill('How much to Indiranagar by meter?');
    await page.getByRole('button', { name: 'Send message' }).click();

    const userTurnCard = page.locator('article').filter({ hasText: 'You → Kannada' }).last();
    await expect(userTurnCard).toBeVisible();
    const nativeEl = userTurnCard.locator('[lang="kn"]').first();
    await expect(nativeEl).toBeVisible();
    const nativeText = (await nativeEl.innerText()).trim();
    expect(KANNADA_RE.test(nativeText), 'User turn should render Kannada Indic script').toBe(true);

    // Verify 3 distinct lines (Indic, Romanized, English meaning) and no duplicate Indic script
    const turnParagraphs = await userTurnCard.locator('div.flex-col.gap-1\\.5 p').allInnerTexts();
    expect(turnParagraphs.length, 'Expected romanized + English meaning lines').toBeGreaterThanOrEqual(2);
    const [romanizedLine, englishLine] = turnParagraphs;
    expect(romanizedLine.trim().length).toBeGreaterThan(0);
    expect(englishLine.trim().length).toBeGreaterThan(0);
    expect(KANNADA_RE.test(englishLine), 'English line must not duplicate Kannada script').toBe(
      false
    );

    // Test Flip-Screen overlay and 180° toggle on the card
    await userTurnCard.getByRole('button', { name: 'Flip', exact: true }).click();
    const flipDialog = page.getByRole('dialog', {
      name: 'Flip and Glance card for local counterpart',
    });
    await expect(flipDialog).toBeVisible();
    const rotateBtn = flipDialog.getByRole('button', { name: 'Rotate card 180 degrees' });
    await rotateBtn.click();
    await expect(rotateBtn).toHaveAttribute('aria-pressed', 'true');
    await flipDialog.getByRole('button', { name: 'Back to Live Bridge' }).click();
    await expect(flipDialog).toBeHidden();

    // Go back Home and launch Simulated Local Stranger scenario
    await backBtn.click();
    await page.getByRole('button', { name: /Try Simulated Stranger/i }).click();
    await expect(page.getByText('Simulated', { exact: true }).first()).toBeVisible();

    // UX-05: Send 1 user turn & confirm driver replies in character (not echoing user question)
    await page.getByRole('button', { name: 'Toggle keyboard text input' }).click();
    const userQuestion = 'How much to Indiranagar by auto?';
    await page.getByPlaceholder(/Type to speak polite Kannada/i).fill(userQuestion);
    await page.getByRole('button', { name: 'Send message' }).click();

    // Expect a second Local → English reply (opening turn + new simulated reply)
    const localCards = page.locator('article').filter({ hasText: 'Local → English' });
    await expect(localCards).toHaveCount(2);
    const replyCard = localCards.last();
    await expect(replyCard.getByRole('button', { name: 'Flip', exact: true })).toBeVisible();
    await expect(replyCard).toContainText(/120|rupees|meter|hop in|sit down|sir/i);
    const replyText = await replyCard.innerText();
    expect(replyText.toLowerCase()).not.toContain(userQuestion.toLowerCase());

    // Verify again no "Saaras v4" anywhere in simulated Bridge screen
    expect(await page.getByRole('main').innerText()).not.toContain('Saaras v4');

    // UX-06: End & Pocket -> Souvenir captures >= 1 phrase & renders 3-line saved turns
    await page.getByRole('button', { name: 'End & Pocket' }).click();
    await expect(page.getByText('Saved to Bengaluru Diary', { exact: true })).toBeVisible();
    await expect(page.getByText(/Auto-captured [1-9]\d* phrases?/i)).toBeVisible();
    await expect(page.getByText(/Summary unavailable right now/i)).toHaveCount(0);

    // Verify Conversation Turns section shows 3 distinct lines per saved turn
    const turnHeading = page.getByRole('heading', { name: /Conversation Turns/i });
    await expect(turnHeading).toBeVisible();
    const savedTurnsSection = turnHeading.locator('..');
    const firstSavedIndic = savedTurnsSection.locator('[lang="kn"]').first();
    await expect(firstSavedIndic).toBeVisible();
    const firstSavedTurnCard = firstSavedIndic.locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
    const savedTurnPs = await firstSavedTurnCard.locator('p').allInnerTexts();
    // [speaker label, romanized, English meaning]
    expect(savedTurnPs.length, 'Expected speaker label + romanized + English lines').toBeGreaterThanOrEqual(3);
    expect(KANNADA_RE.test(savedTurnPs[savedTurnPs.length - 1])).toBe(false);

    expect(pageErrors).toEqual([]);
  });

  test('UX-08: City Switcher duplicate-diary guard triggers on preset chip and empty City Name shows alert', async ({
    page,
  }) => {
    const { pageErrors } = await attachErrorCollectors(page);
    await page.goto('/');

    await page
      .getByRole('button', {
        name: /Active diary: Bengaluru Kannada\. Tap to switch city\./i,
      })
      .click();
    const switcher = page.getByRole('dialog', { name: 'City Diary Switcher' });
    await expect(switcher).toBeVisible();

    await switcher.getByRole('button', { name: /New City Diary/i }).click();

    // Preset duplicate guard
    await switcher.getByRole('button', { name: 'Bengaluru (Kannada)', exact: true }).click();
    const dupAlert = switcher.getByRole('alert').filter({ hasText: /already have a Bengaluru/i });
    await expect(dupAlert).toBeVisible();
    await expect(dupAlert.getByRole('button', { name: 'Open existing' })).toBeVisible();
    await expect(dupAlert.getByRole('button', { name: 'Create separate' })).toBeVisible();

    // Clear City Name and submit empty form -> inline role="alert" validation error
    const cityInput = switcher.getByLabel('City Name');
    await cityInput.fill('');
    await switcher.getByRole('button', { name: /Create Diary/i }).click();
    await expect(switcher.getByRole('alert').filter({ hasText: 'Enter a city name' })).toBeVisible();

    // Create a brand new Hyderabad diary successfully & verify persistence across reload
    await switcher.getByRole('button', { name: 'Hyderabad (Telugu)', exact: true }).click();
    await expect(
      page.getByRole('button', {
        name: /Active diary: Hyderabad Telugu\. Tap to switch city\./i,
      })
    ).toBeVisible();

    const activeId = await page.evaluate(() =>
      window.localStorage.getItem('lets_talk_active_id_v2')
    );
    expect(activeId).toBeTruthy();

    // Reload and verify Hyderabad persists
    await page.reload();
    await expect(
      page.getByRole('button', {
        name: /Active diary: Hyderabad Telugu\. Tap to switch city\./i,
      })
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('UX-10, UX-11, UX-12: Leisure Register & pluralization, Practice privacy cue & scoring, and client-side Insights telemetry', async ({
    page,
  }, testInfo) => {
    const { pageErrors } = await attachErrorCollectors(page);
    const isDesktop = testInfo.project.name.includes('desktop');

    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Primary diary modes' });

    // Perform a quick Bridge text turn + Prep audio clip so session telemetry records > 0 calls
    await nav.getByRole('button', { name: 'Prep', exact: true }).click();
    await page.getByRole('button', { name: '0.75×' }).first().click();

    await nav.getByRole('button', { name: 'Bridge', exact: true }).click();
    await page.getByRole('button', { name: 'Toggle keyboard text input' }).click();
    await page.getByPlaceholder(/Type to speak polite Kannada/i).fill('Please speak slowly');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.locator('article').filter({ hasText: 'You → Kannada' }).last()).toBeVisible();
    await page.getByRole('button', { name: 'Back to diary' }).click();

    // UX-11 & UX-12: Open Leisure
    await nav.getByRole('button', { name: 'Leisure', exact: true }).click();
    const leisureTabs = page.getByRole('tablist', { name: 'Leisure archive views' });
    await expect(leisureTabs).toBeVisible();

    // Assert Register: context appears on Phrasebook cards
    await expect(page.getByText(/Register:/i).first()).toBeVisible();

    // Assert Encounters tab has valid singular/plural turn count (no "1 turns" typo)
    await leisureTabs.getByRole('tab', { name: 'Encounters' }).click();
    const mainEncountersText = await page.getByRole('main').innerText();
    expect(mainEncountersText).not.toMatch(/\b1 turns\b/i);
    expect(mainEncountersText).toMatch(/\b\d+ turns?\b/i);

    // Back to Phrasebook -> open Practice 1 Phrase
    await leisureTabs.getByRole('tab', { name: 'Phrasebook' }).click();
    await page.getByRole('button', { name: 'Practice 1 Phrase' }).first().click();

    const practiceDialog = page.getByRole('dialog', { name: '1-Phrase spoken practice drill' });
    await expect(practiceDialog).toBeVisible();
    await expect(practiceDialog.getByText('Processed live · never saved').first()).toBeVisible();

    // Run muted text practice evaluation
    await practiceDialog.getByRole('button', { name: 'Toggle text practice input' }).click();
    await practiceDialog.locator('#drill-text-input').fill('Swalpa kammi maadi');
    await practiceDialog.getByRole('button', { name: 'Check', exact: true }).click();

    await expect(
      practiceDialog.getByRole('meter', { name: 'Clarity / Intelligibility' })
    ).toBeVisible();
    await expect(
      practiceDialog.getByRole('meter', { name: 'Politeness / Register' })
    ).toBeVisible();

    await practiceDialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(practiceDialog).toBeHidden();

    // UX-10: Verify client-side session telemetry recorded > 0 calls in Insights
    let telemetryContainer: Locator;
    if (isDesktop) {
      telemetryContainer = page.getByRole('complementary', {
        name: /Insights and simulated launcher rail/i,
      });
    } else {
      await page.getByRole('button', { name: /Open Insights and Simulator/i }).click();
      telemetryContainer = page.getByRole('dialog', {
        name: /Insights and simulator drawer/i,
      });
    }

    await expect(telemetryContainer).toBeVisible();
    const totalCalls =
      (await readModelCount(telemetryContainer, 'Sarvam 105B')) +
      (await readModelCount(telemetryContainer, 'Saaras v4')) +
      (await readModelCount(telemetryContainer, 'Bulbul v4 Flash')) +
      (await readModelCount(telemetryContainer, 'Mayura Translate')) +
      (await readModelCount(telemetryContainer, 'Sarvam Prism'));

    expect(
      totalCalls,
      `Expected > 0 recorded session telemetry calls across Sarvam models, got ${totalCalls}`
    ).toBeGreaterThan(0);

    expect(pageErrors).toEqual([]);
  });

  test('Spoken practice keeps the mic open until Stop & Check, scores the attempt, and releases the mic on close', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        const stream = await original(constraints);
        (window as unknown as { __micTracks: MediaStreamTrack[] }).__micTracks = stream.getTracks();
        return stream;
      };
    });
    const micState = () =>
      page.evaluate(
        () => (window as unknown as { __micTracks?: MediaStreamTrack[] }).__micTracks?.[0]?.readyState
      );

    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Primary diary modes' })
      .getByRole('button', { name: 'Leisure', exact: true })
      .click();
    await page.getByRole('button', { name: 'Practice 1 Phrase' }).first().click();
    const dialog = page.getByRole('dialog', { name: '1-Phrase spoken practice drill' });

    await dialog.getByRole('button', { name: /Tap to Speak/i }).click();
    const stopBtn = dialog.getByRole('button', { name: /Stop & Check/i });
    await expect(stopBtn).toBeVisible();
    await page.waitForTimeout(1500); // record long enough to pass the minimum clip length
    expect(await micState(), 'Mic must stay open while recording').toBe('live');

    await stopBtn.click();
    await expect(dialog.getByRole('meter', { name: 'Clarity / Intelligibility' })).toBeVisible();
    expect(await micState(), 'Mic must close after Stop & Check').toBe('ended');

    // Closing mid-recording must also release the mic
    await dialog.getByRole('button', { name: 'Try Again' }).click();
    await dialog.getByRole('button', { name: /Tap to Speak/i }).click();
    await expect(stopBtn).toBeVisible();
    await expect.poll(micState).toBe('live');
    await dialog.getByRole('button', { name: 'Close practice drill' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(micState).toBe('ended');
  });
});
