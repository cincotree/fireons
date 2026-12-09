import { test, expect, Page } from '@playwright/test';
import { signIn } from './support/session';

const storedToken = (page: Page) => page.evaluate(() => window.localStorage.getItem('token'));

const expiry = (token: string): number => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).exp;

test.describe('Sliding session refresh', () => {
  test('a token close to expiry is swapped for a fresh one while the user is active', async ({ page }) => {
    const original = await signIn(page, 'refreshdue', true, 300);
    await page.goto('/networth');
    await expect(page.getByRole('heading', { name: 'Your net worth', exact: true })).toBeVisible();

    await expect.poll(async () => (await storedToken(page)) !== original).toBe(true);

    const refreshed = (await storedToken(page)) as string;
    expect(expiry(refreshed) - expiry(original)).toBeGreaterThan(20 * 60);
    await page.reload();
    await expect(page).toHaveURL(/\/networth/);
  });

  test('a token with plenty of life left is left alone', async ({ page }) => {
    let refreshCalls = 0;
    await page.route(/\/auth\/refresh$/, (route) => {
      refreshCalls += 1;
      return route.continue();
    });
    const original = await signIn(page, 'refreshfresh');
    await page.goto('/networth');
    await expect(page.getByRole('heading', { name: 'Your net worth', exact: true })).toBeVisible();
    await page.mouse.click(5, 5);

    expect(await storedToken(page)).toBe(original);
    expect(refreshCalls).toBe(0);
  });

  test('a failed refresh keeps the current token and the user stays signed in', async ({ page }) => {
    await page.route(/\/auth\/refresh$/, (route) =>
      route.fulfill({ status: 401, contentType: 'application/json', body: '{"detail":"Session expired, please sign in again"}' })
    );
    const original = await signIn(page, 'refreshfail', true, 300);
    await page.goto('/networth');
    await expect(page.getByRole('heading', { name: 'Your net worth', exact: true })).toBeVisible();
    await page.mouse.click(5, 5);

    expect(await storedToken(page)).toBe(original);
    await expect(page).toHaveURL(/\/networth/);
  });
});
