import { test, expect, type APIRequestContext } from '@playwright/test';
import { BACKEND_URL, signIn } from './support/session';

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function addAccount(request: APIRequestContext, token: string, name: string, amount: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post(`${BACKEND_URL}/api/accounts`, { headers, data: { name, currency: 'INR' } });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const balance = await request.post(`${BACKEND_URL}/api/accounts/${id}/balance`, {
    headers,
    data: { amount, currency: 'INR', date: today() },
  });
  expect(balance.ok()).toBeTruthy();
}

test.describe('FIRE Health', () => {
  test('scores a plan from the accounts and asks about a fund it cannot place', async ({ page, request }) => {
    const token = await signIn(page, 'firehealth');
    await addAccount(request, token, 'Assets:Bank:Sample Bank:0001', '600000');
    await addAccount(request, token, 'Assets:Investment:MutualFund:Sample AMC:F1:Sample AMC Flexi Cap Fund', '4000000');
    await addAccount(request, token, 'Assets:Investment:MutualFund:Sample AMC:F2:Sample AMC Liquid Fund', '1000000');
    await addAccount(request, token, 'Assets:Investment:MutualFund:Sample AMC:F3:Sample AMC Opportunities Fund', '50000');

    await page.goto('/fire-health');

    const untyped = page.getByTestId('untyped-funds');
    await expect(untyped).toContainText('Sample AMC Opportunities Fund');
    await page.getByLabel('Type of Sample AMC Opportunities Fund').selectOption('Indian stocks');
    await expect(untyped).toBeHidden();

    await expect(page.getByTestId('your-money')).toContainText('₹50.5 L');
    await expect(page.getByTestId('fire-score')).toHaveText('?');

    await page.getByLabel('Your age').fill('35');
    await page.getByLabel('Age you want to stop working').fill('50');
    await page.getByLabel('Monthly expenses').fill('80000');
    await page.getByLabel('Monthly investment').fill('120000');

    await expect(page.getByTestId('fire-age')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('fire-score')).toHaveText(/^\d+$/);
    await expect(page.getByTestId('score-label')).toHaveText(/Excellent|Good|Needs work|At risk/);
    await expect(page.getByTestId('test-stats')).toContainText('of 46');

    await page.getByRole('button', { name: 'How your score is worked out' }).click();
    await expect(page.getByTestId('score-breakdown')).toContainText('Plan strength');
    await expect(page.getByTestId('score-breakdown')).toContainText('Early years');
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByTestId('score-breakdown')).toBeHidden();

    await page.getByRole('button', { name: 'Asset mix' }).click();
    await expect(page.getByTestId('mix-verdict')).toHaveText('Pick a style to compare');
    await page.getByRole('radio', { name: 'Cautious' }).click();
    await expect(page.getByTestId('mix-verdict')).toContainText('more in growth than Cautious');

    await page.reload();
    await expect(page.getByLabel('Your age')).toHaveValue('35');
    await expect(page.getByTestId('fire-age')).toBeVisible({ timeout: 20000 });
  });

  test('without investments it sends the user to Net Worth instead of scoring', async ({ page, request }) => {
    const token = await signIn(page, 'firehealthempty');
    await addAccount(request, token, 'Assets:Bank:Sample Bank:0002', '200000');

    await page.goto('/fire-health');

    await expect(page.getByTestId('fh-no-money')).toContainText('Add your investments first');
    await page.getByLabel('Your age').fill('35');
    await page.getByLabel('Age you want to stop working').fill('50');
    await page.getByLabel('Monthly expenses').fill('80000');
    await page.getByLabel('Monthly investment').fill('120000');
    await expect(page.getByTestId('fire-score')).toHaveCount(0);
    await page.getByTestId('fh-no-money').getByRole('link', { name: 'Go to Net Worth' }).click();
    await expect(page).toHaveURL(/networth/);
  });

  test('a signed-out visitor is sent to log in', async ({ page }) => {
    await page.goto('/fire-health');

    await expect(page).toHaveURL(/.*login/);
  });
});
