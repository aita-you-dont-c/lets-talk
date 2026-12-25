import { expect, test, type Page } from '@playwright/test';

async function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      // Ignore benign headless audio autoplay / missing favicon noise if any
      if (!text.includes('NotAllowedError') && !text.includes('play() failed')) {
        consoleErrors.push(text);
      }
    }
  });

  return { pageErrors, consoleErrors };
}

test.describe("Let's Talk — Automated E2E Suite", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      window.localStorage.clear();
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
      page.getByRole('button', { name: /Switch city diary\. Current: Bengaluru, Kannada/i })
    ).toBeVisible();

    // Bottom 3-stage navigation is visible and meets touch-target ergonomics
    const nav = page.getByRole('navigation', { name: "Let's Talk stages" });
    await expect(nav).toBeVisible();
    for (const label of ['Prep', 'Live Bridge', 'Leisure']) {
      const btn = nav.getByRole('button', { name: label });
      await expect(btn).toBeVisible();
      const box = await btn.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    }

    // No horizontal overflow
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2
    );
    expect(hasOverflow).toBe(false);

    // Responsive shell verification
    const desktopRail = page.getByRole('complementary', {
      name: /Desktop insights and simulation controls/i,
    });
    if (testInfo.project.name.includes('desktop')) {
      await expect(desktopRail).toBeVisible();
    } else {
      await expect(desktopRail).toBeHidden();
      // Mobile telemetry drawer opens & closes cleanly
      await page.getByRole('button', { name: /Open insights and telemetry drawer/i }).click();
      const drawer = page.getByRole('dialog', { name: /Insights and telemetry drawer/i });
      await expect(drawer).toBeVisible();
      await page.getByRole('button', { name: /Close telemetry drawer/i }).click();
      await expect(drawer).toBeHidden();
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('switches and creates a new City Diary with persistence across reload', async ({ page }) => {
    const { pageErrors } = await attachErrorCollectors(page);
    await page.goto('/');

    await page
      .getByRole('button', { name: /Switch city diary\. Current: Bengaluru, Kannada/i })
      .click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    // Open "New City Diary" view and pick Chennai — Tamil preset
    await dialog.getByRole('button', { name: /New City Diary/i }).click();
    await dialog.getByRole('button', { name: /Chennai/i }).first().click();

    // Header should now reflect Chennai, Tamil
    await expect(
      page.getByRole('button', { name: /Switch city diary\. Current: Chennai, Tamil/i })
    ).toBeVisible();

    const activeId = await page.evaluate(() =>
      window.localStorage.getItem('setu_diary_active_id_v1')
    );
    expect(activeId).toBeTruthy();

    expect(pageErrors).toEqual([]);
  });

  test('completes full 3-stage loop: Prep -> Live Bridge (Text + Flip + Sim Stranger + Feedback) -> Leisure Practice', async ({
    page,
  }) => {
    const { pageErrors } = await attachErrorCollectors(page);
    await page.goto('/');

    const nav = page.getByRole('navigation', { name: "Let's Talk stages" });

    // --- STAGE 1: PREP MODE ---
    await nav.getByRole('button', { name: 'Prep' }).click();
    const prepTabs = page.getByRole('tablist', { name: /Prep phrase categories/i });
    await expect(prepTabs).toBeVisible();

    // Play a slow pronunciation clip (mock TTS returns valid WAV at 0 credits)
    const slowBtn = page.getByRole('button', { name: /Play slow pronunciation for/i }).first();
    await expect(slowBtn).toBeVisible();
    await slowBtn.click();

    // Generate a custom Prep Pack
    const topicInput = page.getByPlaceholder(/Metro ticket, Vegetable market, Pharmacy/i);
    await topicInput.fill('Auto meter');
    await topicInput.press('Enter');
    await expect(page.getByText(/Auto meter/i).first()).toBeVisible();

    // --- STAGE 2: LIVE BRIDGE MODE ---
    await nav.getByRole('button', { name: 'Live Bridge' }).click();

    // Launch a 1-click Simulated Local Stranger scenario
    await page.getByRole('button', { name: 'Auto Ride to Indiranagar', exact: true }).click();
    await expect(page.getByText(/Simulated Stranger/i).first()).toBeVisible();

    // Send a text turn through the bridge API
    const bridgeInput = page.getByRole('textbox', { name: /Type message to translate/i });
    await bridgeInput.fill('Please go by meter to Indiranagar');
    await page.getByRole('button', { name: /Send message/i }).click();

    // Wait for translated card controls (Flip Screen & 👍 feedback) and verify Tone % is valid (0-100%)
    const flipBtn = page.getByRole('button', { name: /Open flip-screen card for local person/i }).last();
    await expect(flipBtn).toBeVisible();
    await expect(page.getByText(/Tone \d{1,3}%/).last()).toBeVisible();
    await expect(page.getByText(/Tone \d{4,}%/)).toHaveCount(0);

    // Test 1-tap 👍 feedback
    const helpfulBtn = page.getByRole('button', { name: /Helpful translation/i }).last();
    await helpfulBtn.click();

    // Test Flip-Screen modal & 180° toggle
    await flipBtn.click();
    const flipDialog = page.getByRole('dialog', {
      name: /Flip-screen card to show local person/i,
    });
    await expect(flipDialog).toBeVisible();
    await flipDialog.getByRole('button', { name: /Flip 180°/i }).click();
    await expect(flipDialog.getByRole('button', { name: /Reset 0°/i })).toBeVisible();
    await flipDialog.getByRole('button', { name: /Close flip-screen card/i }).click();
    await expect(flipDialog).toBeHidden();

    // --- STAGE 3: LEISURE MODE & PRACTICE DRILL ---
    await nav.getByRole('button', { name: 'Leisure' }).click();
    const leisureTabs = page.getByRole('tablist', { name: /Leisure review sections/i });
    await expect(leisureTabs).toBeVisible();

    // Open Practice Drill tab
    await leisureTabs.getByRole('tab', { name: /Practice Drill/i }).click();
    const practiceInput = page.getByPlaceholder(/Speak or type/i);
    await expect(practiceInput).toBeVisible();
    await practiceInput.fill('Swalpa kammi maadi');
    await page.getByRole('button', { name: /Check Mastery & Politeness/i }).click();

    // Verify Sarvam Prism calibrated mastery & politeness bars appear
    await expect(
      page.getByRole('progressbar', { name: /Calibrated mastery confidence/i })
    ).toBeVisible();
    await expect(
      page.getByRole('progressbar', { name: /Calibrated politeness confidence/i })
    ).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
