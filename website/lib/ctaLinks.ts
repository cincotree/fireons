export type CtaKind = 'join' | 'sign_in' | 'get_started' | 'waitlist';

export interface AnchorClassification {
  cta: CtaKind | null;
  toApp: boolean;
}

export function classifyAnchor(href: string, siteOrigin: string, appOrigin: string): AnchorClassification | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const path = url.pathname.replace(/\/$/, '');
  if (url.origin === appOrigin) {
    if (path === '/register') return { cta: 'join', toApp: true };
    if (path === '/login') return { cta: 'sign_in', toApp: true };
    return { cta: null, toApp: true };
  }
  if (url.origin === siteOrigin) {
    if (path === '/get-started') return { cta: 'get_started', toApp: false };
    if (path === '/waitlist') return { cta: 'waitlist', toApp: false };
  }
  return null;
}
