'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { appRoutes } from '@/lib/config';
import { classifyAnchor } from '@/lib/ctaLinks';
import { readStoredCampaign, track, trackPageview, withCampaign } from '@/lib/analytics';

const CALCULATOR_PATH = /^\/calculators\/([a-z0-9-]+)\/?$/;

function ctaLocation(anchor: Element): string {
  if (anchor.closest('header')) return 'header';
  if (anchor.closest('footer')) return 'footer';
  return 'page';
}

export default function AnalyticsTracker() {
  const pathname = usePathname();
  const landed = useRef(false);
  const usedCalculators = useRef(new Set<string>());

  useEffect(() => {
    trackPageview(!landed.current);
    landed.current = true;
  }, [pathname]);

  useEffect(() => {
    const appOrigin = new URL(appRoutes.app).origin;

    const onLinkActivated = (event: Event) => {
      const anchor = (event.target as Element | null)?.closest?.('a');
      if (!anchor || !(anchor instanceof HTMLAnchorElement)) return;
      const kind = classifyAnchor(anchor.href, window.location.origin, appOrigin);
      if (!kind) return;
      if (kind.toApp) {
        anchor.href = withCampaign(anchor.href, readStoredCampaign());
      }
      if (kind.cta) {
        track('cta_clicked', { cta: kind.cta, location: ctaLocation(anchor) });
      }
    };

    const onInput = (event: Event) => {
      const match = CALCULATOR_PATH.exec(window.location.pathname);
      const target = event.target as Element | null;
      if (!match || !target?.closest?.('main')) return;
      if (usedCalculators.current.has(match[1])) return;
      usedCalculators.current.add(match[1]);
      track('calculator_used', { calculator: match[1] });
    };

    document.addEventListener('click', onLinkActivated, true);
    document.addEventListener('auxclick', onLinkActivated, true);
    document.addEventListener('input', onInput, true);
    document.addEventListener('change', onInput, true);
    return () => {
      document.removeEventListener('click', onLinkActivated, true);
      document.removeEventListener('auxclick', onLinkActivated, true);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('change', onInput, true);
    };
  }, []);

  return null;
}
