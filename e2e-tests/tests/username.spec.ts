import { test, expect, type Page } from '@playwright/test';
import { chooseCurrency } from './support/currency';
import { signIn } from './support/session';

const unique = (prefix: string) => `${prefix}_${Date.now().toString().slice(-8)}`;

async function openProfile(page: Page, prefix: string) {
  await signIn(page, prefix);
  await page.goto('/networth');
  await page.getByRole('link', { name: 'Your profile' }).click();
  await expect(page).toHaveURL(/\/profile/, { timeout: 30000 });
  await expect(page.getByLabel('Username')).toBeVisible();
}

test.describe('Changing your username', () => {
  test('signing in does not force a username step', async ({ page }) => {
    await signIn(page, 'noclaim');

    await page.goto('/networth');

    await expect(page).toHaveURL(/\/networth/, { timeout: 30000 });
    await expect(page.getByTestId('nav-username')).toBeVisible();
    await expect(page.getByTestId('profile-glyph').first()).toBeVisible();
  });

  test('a member can change their username from the profile page, and again later', async ({ page }) => {
    await openProfile(page, 'change');
    const first = unique('Ledger');

    await page.getByLabel('Username').fill(first);
    await page.getByRole('button', { name: 'Save username' }).click();

    await expect(page).toHaveURL(/\/networth/);
    await expect(page.getByTestId('nav-username')).toHaveText(first);

    await page.getByRole('link', { name: 'Your profile' }).click();
    await expect(page.getByLabel('Username')).toHaveValue(first);
    const second = unique('Budget');
    await page.getByLabel('Username').fill(second);
    await page.getByRole('button', { name: 'Save username' }).click();

    await expect(page.getByTestId('nav-username')).toHaveText(second);
    await page.reload();
    await expect(page.getByTestId('nav-username')).toHaveText(second);
  });

  test('shuffle suggests a different generated username', async ({ page }) => {
    await openProfile(page, 'shuffle');
    const input = page.getByLabel('Username');
    const before = await input.inputValue();

    await page.getByRole('button', { name: 'Shuffle' }).click();

    await expect(input).not.toHaveValue(before);
    await expect(input).toHaveValue(/^[A-Za-z0-9_]{3,20}$/);
  });

  test('an invalid username is rejected before saving', async ({ page }) => {
    await openProfile(page, 'bad');
    const before = await page.getByTestId('nav-username').innerText();

    await page.getByLabel('Username').fill('no spaces!');
    await page.getByRole('button', { name: 'Save username' }).click();

    await expect(page.locator('p[role="alert"]')).toContainText('3 to 20');
    await expect(page.getByTestId('nav-username')).toHaveText(before);
  });

  test('a username someone else has is refused, ignoring case', async ({ browser }) => {
    const first = await browser.newPage();
    await openProfile(first, 'first');
    const taken = unique('Taken');
    await first.getByLabel('Username').fill(taken);
    await first.getByRole('button', { name: 'Save username' }).click();
    await expect(first).toHaveURL(/\/networth/);

    const second = await browser.newPage();
    await openProfile(second, 'second');
    await second.getByLabel('Username').fill(taken.toLowerCase());
    await second.getByRole('button', { name: 'Save username' }).click();

    await expect(second.locator('p[role="alert"]')).toContainText('taken');
    await expect(second).toHaveURL(/\/profile/);
  });

  test('the profile page needs a signed-in user', async ({ page }) => {
    await page.goto('/profile');

    await expect(page).toHaveURL(/\/login/, { timeout: 30000 });
  });

  test('the base currency set on the profile is the one net worth opens in', async ({ page }) => {
    await openProfile(page, 'basecur');
    await expect(page.getByTestId('primary-currency-select')).toContainText('INR');

    await chooseCurrency(page.getByTestId('primary-currency-select'), 'GBP');
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

    await page.goto('/networth');
    await expect(page.getByTestId('display-currency-select')).toContainText('GBP');
  });
});
