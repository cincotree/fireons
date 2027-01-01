import { test, expect, type APIRequestContext } from '@playwright/test';
import { BACKEND_URL, signIn } from './support/session';
import { openBalanceSheet, openNetWorth } from './support/networth';

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function addAccount(request: APIRequestContext, token: string, name: string, amount: string, date = daysAgo(0)) {
  const headers = { Authorization: `Bearer ${token}` };
  const created = await request.post(`${BACKEND_URL}/api/accounts`, { headers, data: { name, currency: 'INR' } });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const balance = await request.post(`${BACKEND_URL}/api/accounts/${id}/balance`, {
    headers,
    data: { amount, currency: 'INR', date },
  });
  expect(balance.ok()).toBeTruthy();
}

test.describe('Net worth dashboard', () => {
  test('shows what you own, your largest holdings and accounts that need a newer statement', async ({ page, request }) => {
    const token = await signIn(page, 'dashboard');
    await addAccount(request, token, 'Assets:Investment:MutualFund:Sample AMC:F1:Sample AMC Flexi Cap Fund', '600000');
    await addAccount(request, token, 'Assets:Fixed deposits:Sample Bank FD', '300000');
    await addAccount(request, token, 'Assets:Bank:Sample Bank:0001', '100000');
    await addAccount(request, token, 'Assets:Gold:Family jewellery', '100000', daysAgo(200));
    await addAccount(request, token, 'Assets:Investment:MutualFund:Sample AMC:F2:Sample AMC Opportunities Fund', '100000');

    await openNetWorth(page);

    const allocation = page.getByTestId('allocation');
    await expect(allocation.getByTestId('allocation-in')).toContainText('50%');
    await expect(allocation.getByTestId('allocation-debt')).toContainText('25%');
    await expect(allocation.getByTestId('allocation-gold')).toContainText('8%');
    await expect(allocation.getByTestId('allocation-unknown')).toContainText('8%');

    const untyped = page.getByTestId('untyped-funds');
    await expect(untyped).toContainText('1 fund needs a type');
    await page.getByLabel('Type of Sample AMC Opportunities Fund').selectOption('Debt');
    await expect(untyped).toBeHidden();
    await expect(allocation.getByTestId('allocation-unknown')).toHaveCount(0);
    await expect(allocation.getByTestId('allocation-debt')).toContainText('33%');

    const holdings = page.getByTestId('top-holdings').getByRole('listitem');
    await expect(holdings.first()).toContainText('Sample AMC Flexi Cap Fund');
    await expect(holdings.first()).toContainText('50%');

    await expect(page.getByTestId('stale-notice')).toContainText('1 account hasn’t been updated in over 90 days');
    await expect(page.getByTestId('monthly-grid').getByTestId('monthly-summary')).toBeVisible();

    await openBalanceSheet(page);
    await page.getByTestId('bs-group-Gold').click();
    await expect(page.getByText(/over 90 days ago/)).toBeVisible();
  });

  test('hiding amounts keeps the percentages and stays hidden after a reload', async ({ page, request }) => {
    const token = await signIn(page, 'dashboardhide');
    await addAccount(request, token, 'Assets:Investment:MutualFund:Sample AMC:F1:Sample AMC Flexi Cap Fund', '750000');
    await addAccount(request, token, 'Assets:Bank:Sample Bank:0002', '250000');

    await openNetWorth(page);
    await expect(page.getByTestId('networth-value')).toHaveText('₹10,00,000');

    await page.getByTestId('hide-amounts').click();
    await expect(page.getByTestId('hide-amounts')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('networth-value')).toHaveText('••••');
    await expect(page.getByTestId('total-assets')).toHaveText('••••');
    await expect(page.getByTestId('allocation-in')).toHaveText(/Indian stocks\s*75%$/);
    await expect(page.getByTestId('top-holdings')).not.toContainText('₹');

    await page.reload();
    await expect(page.getByTestId('networth-value')).toHaveText('••••');

    await openBalanceSheet(page);
    await expect(page.getByTestId('bs-total-assets')).toHaveText('••••');

    await page.getByTestId('hide-amounts').click();
    await expect(page.getByTestId('bs-total-assets')).toHaveText('₹10,00,000');
  });
});
