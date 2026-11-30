import { test, expect } from '@playwright/test';
import { signIn } from './support/session';
import { addAccount, openNetWorth } from './support/networth';

test.describe('Account Closure - Removed Account No Longer Appears', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, 'closureuser');
    await openNetWorth(page);
  });

  test('closing an account removes it from the totals, chart, breakdown and balance sheet without a reload', async ({ page }) => {
    await addAccount(page, { type: 'Assets', category: 'Bank', name: 'ClosureBugAccount', currency: 'INR', balance: '500' });
    await expect(page.getByRole('tabpanel').getByText('ClosureBugAccount')).toBeVisible();
    await expect(page.getByTestId('bs-total-assets')).toHaveText('₹500');

    await page.getByRole('button', { name: 'Edit account' }).click();
    await page.getByRole('button', { name: 'Remove account? click here' }).click();
    await page.getByRole('button', { name: 'Close Account' }).click();

    await expect(page.getByRole('tabpanel').getByText('ClosureBugAccount')).toHaveCount(0);
    await expect(page.getByText('No accounts yet.')).toBeVisible();

    await page.getByRole('tab', { name: 'Overview' }).click();
    await expect(page.getByText('No net worth data available.')).toBeVisible();
    await expect(page.getByText('No historical data available.')).toBeVisible();
    await expect(page.getByText('No asset data available.')).toBeVisible();
  });
});
