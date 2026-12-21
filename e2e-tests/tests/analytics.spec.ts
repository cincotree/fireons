import { test, expect, type Page } from '@playwright/test';
import * as appAnalytics from '../../frontend/src/utils/analytics';
import * as siteAnalytics from '../../website/lib/analytics';
import { classifyAnchor } from '../../website/lib/ctaLinks';
import { signIn } from './support/session';

const CAPTURE_URL = 'https://analytics.e2e.test/capture/';

interface CapturedEvent {
  event: string;
  distinct_id: string;
  properties: Record<string, unknown>;
}

async function captureAnalytics(page: Page): Promise<CapturedEvent[]> {
  const events: CapturedEvent[] = [];
  await page.route(CAPTURE_URL, async (route) => {
    events.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":1}' });
  });
  return events;
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
}

for (const [label, analytics] of [
  ['app', appAnalytics],
  ['website', siteAnalytics],
] as const) {
  test.describe(`${label} analytics helpers`, () => {
    test('campaign parsing keeps only valid allow-listed values and drops the rest', () => {
      expect(
        analytics.parseCampaign('?utm_source=Reddit&utm_medium=social&ref=pat%40example.com&email=pat@example.com')
      ).toEqual({ utm_source: 'reddit', utm_medium: 'social' });
      for (const bad of ['', '-lead', 'has%20space', 'x'.repeat(41), 'semi%3Bcolon']) {
        expect(analytics.parseCampaign(`?utm_source=${bad}`)).toEqual({});
      }
    });

    test('paths lose query and fragment, and private pages are excluded', () => {
      expect(analytics.sanitizePath('/auth/callback/?token=abc#token=secret')).toBe('/auth/callback/');
      for (const path of ['/admin/jobs', '/ingestion-test', '/auth/callback/', '/embed/retirement']) {
        expect(analytics.isExcludedPath(path)).toBe(true);
      }
      expect(analytics.isExcludedPath('/networth')).toBe(false);
    });

    test('property filtering drops unknown keys and empty values', () => {
      expect(
        analytics.filterProperties({ cta: 'join', has_accounts: true, email: 'pat@example.com', amount: 1200, location: '' })
      ).toEqual({ cta: 'join', has_accounts: true });
    });

    test('adding a campaign keeps the existing query and fragment', () => {
      expect(analytics.withCampaign('/calculators/ppf?age=30#result', { ref: 'share' })).toBe(
        '/calculators/ppf?age=30&ref=share#result'
      );
    });
  });
}

test('website links are classified for campaign handoff and CTA tracking', () => {
  const site = 'https://www.fireons.com';
  const app = 'https://app.fireons.com';

  expect(classifyAnchor(`${app}/register`, site, app)).toEqual({ cta: 'join', toApp: true });
  expect(classifyAnchor(`${site}/waitlist?type=professional`, site, app)).toEqual({ cta: 'waitlist', toApp: false });
  expect(classifyAnchor(`${site}/about`, site, app)).toBeNull();
  expect(classifyAnchor('https://example.com/register', site, app)).toBeNull();
});

test.describe('analytics in the app', () => {
  test('a page view carries only the path, the allow-listed campaign and no personal data', async ({ page }) => {
    const events = await captureAnalytics(page);

    await page.goto('/login/?utm_source=Reddit&utm_campaign=bad%20value&email=pat@example.com&error=x#token=secret123');
    await settle(page);

    const pageviews = events.filter((entry) => entry.event === '$pageview');
    expect(pageviews).toHaveLength(1);
    const properties = pageviews[0].properties;
    expect(properties.path).toBe('/login/');
    expect(properties.utm_source).toBe('reddit');
    expect(properties).not.toHaveProperty('utm_campaign');
    expect(properties.surface).toBe('app');
    expect(properties.$process_person_profile).toBe(false);
    const serialised = JSON.stringify(events);
    for (const secret of ['pat@example.com', 'secret123', 'bad value', 'error=x']) {
      expect(serialised).not.toContain(secret);
    }
  });

  test('the campaign survives to the provider links and the login page, and invalid values are dropped', async ({ page }) => {
    await captureAnalytics(page);

    await page.goto('/register/?utm_source=reddit&utm_medium=social&ref=share');
    const google = page.getByRole('link', { name: 'Continue with Google' });
    await expect(google).toHaveAttribute('href', /utm_source=reddit/);
    await expect(google).toHaveAttribute('href', /utm_medium=social/);
    await expect(google).toHaveAttribute('href', /ref=share/);

    await page.getByRole('link', { name: 'Login' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('link', { name: 'Continue with Reddit' })).toHaveAttribute('href', /utm_source=reddit/);

    await page.evaluate(() => window.sessionStorage.clear());
    await page.goto('/register/?utm_source=bad%20value&ref=-bad');
    const href = await page.getByRole('link', { name: 'Continue with Google' }).getAttribute('href');
    expect(href).not.toContain('utm_source');
    expect(href).not.toContain('ref=');
  });

  test('Do Not Track sends nothing and passes no campaign on', async ({ page }) => {
    const events = await captureAnalytics(page);
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'doNotTrack', { value: '1', configurable: true });
    });

    await page.goto('/register/?utm_source=reddit');
    await settle(page);

    expect(events).toHaveLength(0);
    const href = await page.getByRole('link', { name: 'Continue with Google' }).getAttribute('href');
    expect(href).not.toContain('utm_source');
  });

  test('viewing net worth sends buckets only, never amounts, and admin pages send nothing', async ({ page }) => {
    const events = await captureAnalytics(page);
    await signIn(page, 'analytics');

    await page.goto('/networth');
    await expect(page.getByRole('heading', { name: /net worth/i }).first()).toBeVisible();
    await settle(page);

    const viewed = events.filter((entry) => entry.event === 'net_worth_viewed');
    expect(viewed).toHaveLength(1);
    expect(viewed[0].properties.has_accounts).toBe(false);
    expect(viewed[0].properties.account_count_bucket).toBe('0');
    expect(Object.keys(viewed[0].properties).sort()).toEqual(
      [
        '$geoip_disable',
        '$host',
        '$lib',
        '$pathname',
        '$process_person_profile',
        'account_count_bucket',
        'has_accounts',
        'surface',
      ].sort()
    );

    const before = events.length;
    await page.goto('/admin/login');
    await settle(page);
    expect(events.length).toBe(before);
  });

});
