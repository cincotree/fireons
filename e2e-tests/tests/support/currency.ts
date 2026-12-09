import type { Locator } from '@playwright/test';

export async function chooseCurrency(trigger: Locator, code: string) {
  await trigger.click();
  await trigger.page().getByRole('option', { name: new RegExp(`\\b${code}\\b`) }).click();
}
