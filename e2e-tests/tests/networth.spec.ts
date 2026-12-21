import { test, expect } from '@playwright/test';
import { chooseCurrency } from './support/currency';
import { createUserToken, signIn } from './support/session';
import { addAccount, openBalanceSheet, openNetWorth } from './support/networth';
import { captureAnalytics } from './support/analytics';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8020';

async function seedExchangeRate(
  request: import('@playwright/test').APIRequestContext,
  fromCurrency: string,
  toCurrency: string,
  rate: number
) {
  const response = await request.post(`${BACKEND_URL}/api/exchange-rates`, {
    data: { from_currency: fromCurrency, to_currency: toCurrency, rate },
  });
  expect(response.ok()).toBeTruthy();
}

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test.describe('Net worth page', () => {
  let token: string;

  test.beforeEach(async ({ page }) => {
    token = await signIn(page, 'networthuser');
    await openNetWorth(page);
  });

  test('an asset added on the balance sheet shows on both tabs', async ({ page }) => {
    const events = await captureAnalytics(page);
    const stamp = Date.now();
    const name = `Checking${stamp}`;
    const category = `Bank${stamp}`;

    await addAccount(page, { type: 'Assets', category, name, currency: 'USD', balance: '10000', note: 'Ending 1234' });

    const group = page.getByTestId(`bs-group-${category}`);
    await expect(group).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('tabpanel').getByText(name)).toBeVisible();
    await expect(page.getByText('Ending 1234 · $10,000.00 USD')).toBeVisible();

    await chooseCurrency(page.getByTestId('display-currency-select'), 'USD');
    await expect(page.getByTestId('bs-total-assets')).toHaveText('$10,000');
    await expect(page.getByTestId('bs-net-worth')).toContainText('$10,000');

    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('networth-value')).toHaveText('$10,000');
    await expect(page.getByTestId('total-assets')).toHaveText('$10,000');
    await expect(page.getByRole('button', { name: new RegExp(`^${category}, \\$10K`) })).toBeVisible();

    const added = events.filter((entry) => entry.event === 'account_added');
    expect(added).toHaveLength(1);
    expect(added[0].properties.account_type).toBe('Assets');
    for (const secret of [name, category, '10000', '1234']) {
      expect(JSON.stringify(events)).not.toContain(secret);
    }
  });

  test('a liability makes net worth negative and shows as owed', async ({ page }) => {
    const stamp = Date.now();
    const category = `CreditCard${stamp}`;

    await addAccount(page, { type: 'Liabilities', category, name: `Visa${stamp}`, currency: 'USD', balance: '5000' });
    await chooseCurrency(page.getByTestId('display-currency-select'), 'USD');

    await expect(page.getByTestId('bs-total-liabilities')).toHaveText('$5,000');
    await expect(page.getByTestId('bs-net-worth')).toContainText('−$5,000');

    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('networth-value')).toHaveText('−$5,000');
    await expect(page.getByTestId('total-liabilities')).toHaveText('$5,000');
    await expect(page.getByTestId('holdings-breakdown')).toContainText('1 account · owed');
  });

  test('the add account form explains what is missing and keeps the entry', async ({ page }) => {
    await openBalanceSheet(page);
    await page.getByRole('button', { name: 'Add account', exact: true }).first().click();
    const form = page.locator('form[data-add-form]');

    await form.getByTestId('account-category-select').selectOption('__new');
    await form.getByTestId('account-submit').click();
    await expect(form.getByText('Name the new category.')).toBeVisible();
    await expect(form.getByText('Enter a name so you can find this account later.')).toBeVisible();
    await expect(form.getByText('Enter the balance.')).toBeVisible();

    await form.getByTestId('account-category-new-input').fill('Bank:Savings');
    await form.getByTestId('account-name-input').fill('Kotak');
    await form.getByTestId('account-balance-input').fill('abc');
    await form.getByTestId('account-submit').click();
    await expect(form.getByText('Remove the colon from the category name.')).toBeVisible();
    await expect(form.getByText('Enter an amount above zero, using digits only.')).toBeVisible();
    await expect(form.getByTestId('account-name-input')).toHaveValue('Kotak');

    await form.getByRole('button', { name: 'Cancel' }).click();
    await expect(form).toHaveCount(0);
    await expect(page.getByText('No accounts yet.')).toBeVisible();
  });

  test('a rejected save shows the server message and adds nothing', async ({ page }) => {
    await page.route('**/api/accounts', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ status: 400, contentType: 'application/json', body: '{"detail":"Account already exists"}' });
      } else {
        await route.continue();
      }
    });
    await openBalanceSheet(page);
    await page.getByRole('button', { name: 'Add account', exact: true }).first().click();
    const form = page.locator('form[data-add-form]');
    await form.getByTestId('account-category-select').selectOption('__new');
    await form.getByTestId('account-category-new-input').fill('Bank');
    await form.getByTestId('account-name-input').fill('Duplicate');
    await form.getByTestId('account-balance-input').fill('100');
    await form.getByTestId('account-submit').click();

    await expect(form.getByRole('alert')).toHaveText('Account already exists');
    await expect(page.getByText('No accounts yet.')).toBeVisible();
  });

  test('selecting a category in Where it sits opens it on the balance sheet', async ({ page }) => {
    const stamp = Date.now();
    const funds = `Funds${stamp}`;
    const bank = `Bank${stamp}`;
    await addAccount(page, { type: 'Assets', category: funds, name: `Index${stamp}`, currency: 'INR', balance: '1500000' });
    await addAccount(page, { type: 'Assets', category: bank, name: `Savings${stamp}`, currency: 'INR', balance: '500000' });
    await page.getByRole('button', { name: 'Collapse all' }).click();

    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('networth-value')).toHaveText('₹20,00,000');
    const breakdown = page.getByTestId('holdings-breakdown');
    await expect(breakdown).toContainText('75% of assets');
    await breakdown.getByRole('button', { name: new RegExp(`^${bank}, ₹5.00 L`) }).click();

    await expect(page).toHaveURL(/#balance-sheet$/);
    await expect(page.getByRole('tab', { name: 'Balance sheet' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId(`bs-group-${bank}`)).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId(`bs-group-${funds}`)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('tabpanel').getByText(`Savings${stamp}`)).toBeVisible();

    await page.reload();
    await expect(page.getByRole('tab', { name: 'Balance sheet' })).toHaveAttribute('aria-selected', 'true');
  });

  test('the chart switches to one line per category and can show a single category', async ({ page }) => {
    const stamp = Date.now();
    const funds = `Funds${stamp}`;
    await addAccount(page, { type: 'Assets', category: funds, name: `Index${stamp}`, currency: 'INR', balance: '1500000' });
    await addAccount(page, { type: 'Liabilities', category: `Loan${stamp}`, name: `Home${stamp}`, currency: 'INR', balance: '500000' });
    await page.getByRole('tab', { name: 'Overview' }).click();

    await expect(page.getByRole('img', { name: 'Net worth over time' })).toBeVisible();
    await page.getByRole('button', { name: 'By category' }).click();
    await expect(page.getByRole('img', { name: 'Value of each category over time, one line per category' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'All categories' })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('group', { name: 'Category' }).getByRole('button', { name: funds }).click();
    await expect(page.getByRole('img', { name: `${funds} value over time` })).toBeVisible();
    await expect(page.getByTestId('networth-label')).toHaveText(funds);
    await expect(page.getByTestId('networth-value')).toHaveText('₹15,00,000');

    await page.getByRole('button', { name: '3M' }).click();
    await expect(page.getByRole('button', { name: '3M' })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Net worth', exact: true }).click();
    await expect(page.getByTestId('networth-label')).toHaveText('Net worth');
    await expect(page.getByTestId('networth-value')).toHaveText('₹10,00,000');
  });

  test('P/L compares each category with its value a year ago', async ({ page, request }) => {
    const stamp = Date.now();
    const category = `Funds${stamp}`;
    await addAccount(page, { type: 'Assets', category, name: `Index${stamp}`, currency: 'INR', balance: '1500000' });

    const accounts = await request.get(`${BACKEND_URL}/api/accounts?display_currency=INR`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const account = (await accounts.json()).find((a: { name: string }) => a.name.endsWith(`Index${stamp}`));
    const seeded = await request.post(`${BACKEND_URL}/api/accounts/${account.id}/balance`, {
      headers: { Authorization: `Bearer ${token}` },
      data: { amount: '1000000', currency: 'INR', date: daysAgo(400) },
    });
    expect(seeded.ok()).toBeTruthy();

    await page.reload();
    const group = page.getByTestId(`bs-group-${category}`);
    await expect(group).toContainText('+₹5.00 L');
    await expect(page.getByTestId('bs-net-worth')).toContainText('+₹5.00 L');
  });

  test('with no accounts the overview offers to import statements or add accounts by hand', async ({ page }) => {
    const events = await captureAnalytics(page);
    await page.reload();
    await expect(page.getByTestId('networth-empty')).toBeVisible();
    const viewed = events.filter((entry) => entry.event === 'net_worth_viewed');
    expect(viewed).toHaveLength(1);
    expect(viewed[0].properties).toMatchObject({ has_accounts: false, account_count_bucket: '0' });

    await expect(page.getByTestId('display-currency-select')).toContainText('INR');
    await expect(page.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    const empty = page.getByTestId('networth-empty');
    await expect(empty.getByRole('heading', { name: 'Add your accounts to see your net worth' })).toBeVisible();
    await expect(page.getByTestId('networth-chart')).toHaveCount(0);

    await empty.getByRole('button', { name: 'Import statements' }).click();
    await expect(page.getByRole('heading', { name: 'Import your statements' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Import your statements' })).not.toBeVisible();

    await empty.getByRole('button', { name: 'manually add accounts' }).click();
    await expect(page).toHaveURL(/#balance-sheet$/);
    const form = page.locator('form[data-add-form]');
    await expect(form).toBeVisible();
    await expect(form.getByTestId('account-category-new-input')).toBeFocused();

    await page.getByRole('tab', { name: 'Overview' }).click();
    await page.getByRole('tab', { name: 'Balance sheet' }).click();
    await expect(form).toHaveCount(0);
  });

  test('switching display currency converts every row, not just totals', async ({ page, request }) => {
    const stamp = Date.now();
    const category = `Bank${stamp}`;
    const rate = 83;
    await seedExchangeRate(request, 'USD', 'INR', rate);

    await addAccount(page, { type: 'Assets', category, name: `USD${stamp}`, currency: 'USD', balance: '1000' });
    await addAccount(page, { type: 'Assets', category, name: `INR${stamp}`, currency: 'INR', balance: '50000' });

    await expect(page.getByText('₹83,000', { exact: true })).toBeVisible();
    await expect(page.getByText('₹50,000', { exact: true })).toBeVisible();
    await expect(page.getByTestId('bs-total-assets')).toHaveText('₹1,33,000');

    await chooseCurrency(page.getByTestId('display-currency-select'), 'USD');
    await expect(page.getByText('$1,000', { exact: true })).toBeVisible();
    await expect(page.getByText(`$${Math.round(50000 / rate).toLocaleString('en-US')}`, { exact: true })).toBeVisible();
  });

  test('triangulated conversion: no direct rate between two currencies still converts via USD', async ({ page, request }) => {
    const stamp = Date.now();
    await seedExchangeRate(request, 'USD', 'EUR', 0.5);
    await seedExchangeRate(request, 'USD', 'JPY', 100);

    await addAccount(page, { type: 'Assets', category: `Bank${stamp}`, name: `EUR${stamp}`, currency: 'EUR', balance: '100' });
    await chooseCurrency(page.getByTestId('display-currency-select'), 'JPY');

    await expect(page.getByTestId('bs-total-assets')).toHaveText('¥20,000');
    await expect(page.getByText('rate unavailable', { exact: true })).not.toBeVisible();
  });

  test('a currency with no conversion path flags the row instead of guessing', async ({ page }) => {
    const stamp = Date.now();
    await addAccount(page, { type: 'Assets', category: `Bank${stamp}`, name: `NoRate${stamp}`, currency: 'GBP', balance: '100' });

    await chooseCurrency(page.getByTestId('display-currency-select'), 'CAD');
    await expect(page.getByText('rate unavailable', { exact: true })).toBeVisible();

    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByTestId('networth-summary').getByText(/exchange rate unavailable for CAD/)).toBeVisible();
  });

  test('users only see their own accounts', async ({ page }) => {
    const stamp = Date.now();
    const first = `User1Account${stamp}`;
    await addAccount(page, { type: 'Assets', category: `Bank${stamp}`, name: first, currency: 'USD', balance: '100' });

    const secondToken = await createUserToken('networthuser2');
    await page.evaluate((value) => window.localStorage.setItem('token', value), secondToken);
    await openNetWorth(page);
    await openBalanceSheet(page);
    await expect(page.getByRole('tabpanel').getByText(first)).toHaveCount(0);
    await expect(page.getByText('No accounts yet.')).toBeVisible();
  });
});
