import type { Page } from '@playwright/test';

export const ANALYTICS_CAPTURE_URL = 'https://analytics.e2e.test/capture/';

export interface CapturedEvent {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}

export async function captureAnalytics(page: Page): Promise<CapturedEvent[]> {
  const events: CapturedEvent[] = [];
  await page.route(ANALYTICS_CAPTURE_URL, async (route) => {
    events.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":1}' });
  });
  return events;
}
