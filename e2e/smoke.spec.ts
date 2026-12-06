import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

test.describe('PrepSync E2E Walkthrough', () => {
  test('public Landing, Login, and Signup pages load and validate cleanly', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/PrepSync/i);
    await expect(page.locator('body')).toBeVisible();

    await page.goto('/login');
    await expect(page.getByText(/Welcome back/i)).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();

    await page.goto('/signup');
    await expect(page.getByRole('heading', { name: /Create your account/i })).toBeVisible();
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('#password')).toBeVisible();
    await expect(page.locator('#confirm-password')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('full authenticated E2E click-through across Workspace and Community Hub', async ({
    browser,
  }) => {
    const email = process.env.E2E_EMAIL;
    const password = process.env.E2E_PASSWORD;
    test.skip(!email || !password, 'Set E2E_EMAIL and E2E_PASSWORD to run full E2E walkthrough');

    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      permissions: [],
    });
    const page = await context.newPage();

    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Login & Dashboard + Weakness Radar
    await signIn(page, email!, password!);
    await expect(page.getByRole('heading', { name: /Weakness Radar/i })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Domain Readiness/i).first()).toBeVisible();
    await expect(page.getByText(/Weekly Sessions/i).first()).toBeVisible();

    // 2. AI Interview -> Code Run -> Notes -> Resume -> Evaluation Report
    await page.getByRole('button', { name: /New Session/i }).first().click();
    await expect(page.getByRole('heading', { name: /Start AI Interview/i })).toBeVisible();
    await page.getByRole('button', { name: /^Start Interview$/i }).click();

    await page.waitForURL(/\/ai-room\/[a-f0-9]+/i, { timeout: 25000 });
    const aiRoomUrl = page.url();
    await expect(page.getByText(/AI Interviewer/i)).toBeVisible({ timeout: 15000 });

    // Run code in Code Editor tab
    const codeTextarea = page.locator('textarea[placeholder*="Write and test your solution"]');
    await codeTextarea.fill('console.log("PREPSYNC_E2E_OK");');
    await page.getByRole('button', { name: /Run/i }).click();
    await expect(page.getByText(/PREPSYNC_E2E_OK/)).toBeVisible({ timeout: 20000 });

    // Switch to Scratchpad Notes and save text
    await page.getByRole('button', { name: /Scratchpad Notes/i }).click();
    const notesBox = page.locator('textarea').last();
    await notesBox.fill('E2E Note: Hash map gives O(n) lookup.');
    await page.waitForTimeout(300);

    // Navigate to History and click Resume
    await page.goto('/history');
    await expect(page.getByRole('button', { name: /^Resume$/i }).first()).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole('button', { name: /^Resume$/i }).first().click();
    await page.waitForURL(aiRoomUrl, { timeout: 15000 });
    await expect(page.getByText(/AI Interviewer/i)).toBeVisible({ timeout: 15000 });

    // Confirm Scratchpad Note persisted across navigation/reload
    await page.getByRole('button', { name: /Scratchpad Notes/i }).click();
    await expect(page.locator('textarea').last()).toHaveValue(
      'E2E Note: Hash map gives O(n) lookup.',
    );

    // End AI session -> Evaluation Report
    await page.getByRole('button', { name: /End & Evaluate/i }).click();
    await page.waitForURL(/\/ai-room\/[a-f0-9]+\/report/i, { timeout: 30000 });
    await expect(page.getByText(/Evaluation Report|Overall Score|Interview Breakdown/i).first()).toBeVisible({
      timeout: 15000,
    });

    // 3. DMs -> + New modal -> Start Peer Room redirect -> /peer-room/:inviteCode
    await page.goto('/dms');
    await expect(page.getByRole('heading', { name: /Messages/i }).first()).toBeVisible({
      timeout: 15000,
    });
    await page.getByRole('button', { name: /\+ New/i }).click();
    await expect(page.getByRole('heading', { name: /New Direct Message/i })).toBeVisible();

    const firstPeerMsgBtn = page.getByRole('button', { name: /Message/i }).first();
    if (await firstPeerMsgBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await firstPeerMsgBtn.click();
      await page.waitForURL(/\/dms\/[a-f0-9]+/i, { timeout: 15000 });
      const startPeerBtn = page.getByRole('button', { name: /Start Peer Room/i });
      if (await startPeerBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
        await startPeerBtn.click();
        await page.waitForURL(/\/peer-room\/[A-Z0-9]{6}/, { timeout: 15000 });
      } else {
        await page.goto('/peer-room');
        await page.getByRole('button', { name: /Create Room/i }).click();
      }
    } else {
      await page.getByRole('button', { name: 'Close' }).click();
      await page.goto('/peer-room');
      await page.getByRole('button', { name: /Create Room/i }).click();
    }

    // 4. Peer Room (Lobby -> Guest joins in 2nd tab -> Monaco + Whiteboard + VideoCall -> End + Rating)
    await expect(page.getByRole('heading', { name: /Waiting for Partner/i })).toBeVisible({ timeout: 15000 });
    const inviteCodeText = (await page.locator('span.font-mono.text-accent').first().innerText()).trim();
    expect(inviteCodeText).toMatch(/^[A-Z0-9]{6}$/);

    const guestContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const guestPage = await guestContext.newPage();
    guestPage.on('pageerror', (err) => pageErrors.push(`Guest: ${err.message}`));

    await guestPage.goto(`/room/${inviteCodeText}`);
    await expect(guestPage.getByRole('heading', { name: /Join Peer Room/i })).toBeVisible({ timeout: 15000 });
    await guestPage.locator('input[placeholder="Your display name"]').fill('E2E Guest Partner');
    await guestPage.getByRole('button', { name: /Join as Guest/i }).click();

    // Wait for Active Peer Room view on both Host and Guest
    await expect(page.getByRole('button', { name: /Switch Roles/i })).toBeVisible({ timeout: 20000 });
    await expect(guestPage.getByRole('button', { name: /End Room/i })).toBeVisible({ timeout: 20000 });

    // Check Monaco Editor & Whiteboard panels
    await expect(page.getByRole('button', { name: /Code Editor/i })).toBeVisible();
    await page.getByRole('button', { name: /Whiteboard/i }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Code Editor/i }).click();

    // Test Switch Roles & End Room
    await page.getByRole('button', { name: /Switch Roles/i }).click();
    await page.getByRole('button', { name: /End Room/i }).click();
    await expect(page.getByRole('heading', { name: /Session Ended/i })).toBeVisible({ timeout: 15000 });

    // Test interactive star rating on Ended view
    await page.getByRole('button', { name: /Rate 5 stars/i }).click();
    await expect(page.getByText(/Thanks for rating \(5\/5\)!/i)).toBeVisible();

    await guestContext.close();

    // 5. History & Settings (Profile, Security, Preferences toggles)
    await page.goto('/history');
    await expect(page.locator('table')).toBeVisible({ timeout: 15000 });

    await page.goto('/settings');
    await expect(page.getByRole('button', { name: /Profile/i })).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Security/i }).click();
    await expect(page.getByRole('button', { name: /Update Password/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Revoke All Other Sessions/i })).toBeVisible();

    await page.getByRole('button', { name: /Preferences/i }).click();
    await page.getByRole('button', { name: /Toggle sound effects/i }).click();
    await page.getByRole('button', { name: /Toggle email notifications/i }).click();

    // 6. Community Hub routes
    for (const path of [
      '/community/feed',
      '/community/explore',
      '/community/watch',
      '/community/live',
    ]) {
      await page.goto(path);
      await expect(page.locator('body')).toBeVisible();
      await page.waitForTimeout(400);
    }

    expect(serverErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
