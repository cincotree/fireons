import { test, expect } from '@playwright/test';
import { createUserToken } from './support/session';

async function arriveAsNewMember(page: import('@playwright/test').Page, prefix: string) {
  const token = await createUserToken(prefix, true, 1800, false);
  await page.goto(`/auth/callback/#token=${token}`);
  await expect(page).toHaveURL(/\/claim-username/, { timeout: 30000 });
}

test.describe('Claiming a username', () => {
  test('a new member is asked to claim a generated username and can keep it', async ({ page }) => {
    await arriveAsNewMember(page, 'keep');
    const input = page.getByLabel('Username');
    await page.getByRole('button', { name: 'Shuffle' }).click();
    await expect(input).toHaveValue(/^[A-Za-z0-9_]{3,20}$/);
    const generated = await input.inputValue();
    expect(generated).toMatch(/^[A-Za-z0-9_]{3,20}$/);
    await expect(page.getByTestId('profile-glyph').first()).toBeVisible();

    await page.getByRole('button', { name: 'Claim username' }).click();

    await expect(page).toHaveURL(/\/networth/);
    await expect(page.getByTestId('nav-username')).toHaveText(generated);
    await expect(page.getByTestId('profile-glyph').first()).toBeVisible();
  });

  test('a member can choose their own username', async ({ page }) => {
    await arriveAsNewMember(page, 'own');
    const chosen = `Ledger_${Date.now().toString().slice(-8)}`;

    await page.getByLabel('Username').fill(chosen);
    await page.getByRole('button', { name: 'Claim username' }).click();

    await expect(page).toHaveURL(/\/networth/);
    await expect(page.getByTestId('nav-username')).toHaveText(chosen);
  });

  test('shuffle suggests a different generated username', async ({ page }) => {
    await arriveAsNewMember(page, 'shuffle');
    const input = page.getByLabel('Username');
    const before = await input.inputValue();

    await page.getByRole('button', { name: 'Shuffle' }).click();

    await expect(input).not.toHaveValue(before);
    await expect(input).toHaveValue(/^[A-Za-z0-9_]{3,20}$/);
  });

  test('an invalid username is rejected before saving', async ({ page }) => {
    await arriveAsNewMember(page, 'bad');

    await page.getByLabel('Username').fill('no spaces!');
    await page.getByRole('button', { name: 'Claim username' }).click();

    await expect(page.locator('p[role="alert"]')).toContainText('3 to 20');
    await expect(page).toHaveURL(/\/claim-username/);
  });

  test('a username someone else has is refused, ignoring case', async ({ browser }) => {
    const first = await browser.newPage();
    await arriveAsNewMember(first, 'first');
    const taken = `Taken_${Date.now().toString().slice(-8)}`;
    await first.getByLabel('Username').fill(taken);
    await first.getByRole('button', { name: 'Claim username' }).click();
    await expect(first).toHaveURL(/\/networth/);

    const second = await browser.newPage();
    await arriveAsNewMember(second, 'second');
    await second.getByLabel('Username').fill(taken.toLowerCase());
    await second.getByRole('button', { name: 'Claim username' }).click();

    await expect(second.locator('p[role="alert"]')).toContainText('taken');
    await expect(second).toHaveURL(/\/claim-username/);
  });
});
