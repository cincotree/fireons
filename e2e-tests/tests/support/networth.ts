import { expect, type Page } from '@playwright/test';
import { chooseCurrency } from './currency';

export interface NewAccount {
  type: 'Assets' | 'Liabilities';
  category: string;
  name: string;
  currency: string;
  balance: string;
  note?: string;
}

export async function openNetWorth(page: Page) {
  await page.goto('/networth');
  await expect(page.getByRole('heading', { name: 'Your net worth', exact: true })).toBeVisible({ timeout: 15000 });
}

export async function openBalanceSheet(page: Page) {
  await page.getByRole('tab', { name: 'Balance sheet' }).click();
  await expect(page.getByRole('heading', { name: /^Balance sheet/ })).toBeVisible();
}

export async function addAccount(page: Page, account: NewAccount) {
  await openBalanceSheet(page);
  await page.getByRole('button', { name: 'Add account', exact: true }).first().click();
  const form = page.locator('form[data-add-form]');
  await form.getByTestId(account.type === 'Assets' ? 'account-type-asset' : 'account-type-liability').click();
  const categories = await form.getByTestId('account-category-select').locator('option').allTextContents();
  if (categories.includes(account.category)) {
    await form.getByTestId('account-category-select').selectOption(account.category);
  } else {
    await form.getByTestId('account-category-select').selectOption('__new');
    await form.getByTestId('account-category-new-input').fill(account.category);
  }
  await form.getByTestId('account-name-input').fill(account.name);
  if (account.note) await form.getByTestId('account-note-input').fill(account.note);
  await chooseCurrency(form.getByTestId('account-currency-select'), account.currency);
  await form.getByTestId('account-balance-input').fill(account.balance);
  await form.getByTestId('account-submit').click();
  await expect(page.getByRole('status')).toContainText(`Added ${account.name} to ${account.category}.`);
  await expect(form).toHaveCount(0);
}

export async function expandAllCategories(page: Page) {
  const expand = page.getByRole('button', { name: 'Expand all' });
  if (await expand.isVisible()) await expand.click();
  await expect(page.getByRole('button', { name: 'Collapse all' })).toBeVisible();
}
