import { test, expect } from '@playwright/test';
import * as appAnalytics from '../../frontend/src/utils/analytics';
import * as siteAnalytics from '../../website/lib/analytics';
import { classifyAnchor } from '../../website/lib/ctaLinks';
import { captureAnalytics } from './support/analytics';

for (const [label, analytics] of [
  ['app', appAnalytics],
  ['website', siteAnalytics],
] as const) {
  test.describe(`${label} analytics helpers`, () => {
    test('campaign parsing and property filtering keep only valid allow-listed values', () => {
      expect(
        analytics.parseCampaign('?utm_source=Reddit&utm_medium=social&ref=pat%40example.com&email=pat@example.com')
      ).toEqual({ utm_source: 'reddit', utm_medium: 'social' });
      for (const bad of ['', '-lead', 'has%20space', 'x'.repeat(41), 'semi%3Bcolon']) {
        expect(analytics.parseCampaign(`?utm_source=${bad}`)).toEqual({});
      }
      expect(analytics.filterProperties({ cta: 'join', email: 'pat@example.com', amount: 1200, location: '' })).toEqual({
        cta: 'join',
      });
    });

    test('paths lose query and fragment, and private pages are excluded', () => {
      expect(analytics.sanitizePath('/auth/callback/?token=abc#token=secret')).toBe('/auth/callback/');
      for (const path of ['/admin/jobs', '/ingestion-test', '/auth/callback/', '/embed/retirement']) {
        expect(analytics.isExcludedPath(path)).toBe(true);
      }
      expect(analytics.isExcludedPath('/networth')).toBe(false);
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
  test('Do Not Track sends nothing and passes no campaign on', async ({ page }) => {
    const events = await captureAnalytics(page);
    await page.addInitScript(() => {
      Object.defineProperty(window.navigator, 'doNotTrack', { value: '1', configurable: true });
    });

    await page.goto('/register/?utm_source=reddit');
    await page.waitForLoadState('networkidle');

    expect(events).toHaveLength(0);
    const href = await page.getByRole('link', { name: 'Continue with Google' }).getAttribute('href');
    expect(href).not.toContain('utm_source');
  });
});
