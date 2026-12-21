const SURFACE = "website";
const KEY = process.env.NEXT_PUBLIC_ANALYTICS_KEY;
const HOST = (process.env.NEXT_PUBLIC_ANALYTICS_HOST || "https://eu.i.posthog.com").replace(/\/$/, "");

export const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign", "ref"] as const;
export type CampaignKey = (typeof CAMPAIGN_KEYS)[number];
export type Campaign = Partial<Record<CampaignKey, string>>;

const CAMPAIGN_PATTERN = /^[a-z0-9][a-z0-9-]{0,39}$/;
const CAMPAIGN_STORAGE_KEY = "fireons_campaign";
const EXCLUDED_PATH_PREFIXES = ["/admin", "/ingestion-test", "/auth/callback", "/embed"];
const MAX_VALUE_LENGTH = 100;

export type AnalyticsEvent =
  | "$pageview"
  | "cta_clicked"
  | "calculator_used"
  | "waitlist_submitted"
  | "account_added"
  | "net_worth_viewed"
  | "professionals_searched";

const ALLOWED_PROPERTIES = new Set<string>([
  "path",
  "referrer_host",
  "cta",
  "location",
  "calculator",
  "audience",
  "account_type",
  "method",
  "has_accounts",
  "account_count_bucket",
  "has_query",
  "filters_used",
  ...CAMPAIGN_KEYS,
]);

type PropertyValue = string | number | boolean;
export type EventProperties = Record<string, PropertyValue | null | undefined>;

export function parseCampaign(search: string): Campaign {
  const params = new URLSearchParams(search);
  const campaign: Campaign = {};
  for (const key of CAMPAIGN_KEYS) {
    const value = params.get(key)?.trim().toLowerCase();
    if (value && CAMPAIGN_PATTERN.test(value)) {
      campaign[key] = value;
    }
  }
  return campaign;
}

export function sanitizePath(pathname: string): string {
  const path = pathname.split("?")[0].split("#")[0];
  return path.startsWith("/") ? path : `/${path}`;
}

export function isExcludedPath(pathname: string): boolean {
  const path = sanitizePath(pathname);
  return EXCLUDED_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

export function referrerHost(referrer: string, ownHost: string): string | undefined {
  if (!referrer) return undefined;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    const own = ownHost.toLowerCase().split(":")[0];
    if (host === own || host.endsWith(".fireons.com") || host === "fireons.com") return undefined;
    return host;
  } catch {
    return undefined;
  }
}

export function categoryCountBucket(count: number): string {
  if (count <= 0) return "0";
  if (count <= 3) return "1-3";
  if (count <= 10) return "4-10";
  return "11+";
}

export function filterProperties(properties: EventProperties): Record<string, PropertyValue> {
  const result: Record<string, PropertyValue> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (!ALLOWED_PROPERTIES.has(key) || value === null || value === undefined) continue;
    if (typeof value === "string") {
      if (value.length > 0 && value.length <= MAX_VALUE_LENGTH) result[key] = value;
    } else if (typeof value === "boolean" || Number.isFinite(value)) {
      result[key] = value;
    }
  }
  return result;
}

export function isTrackingAllowed(): boolean {
  if (typeof window === "undefined" || !KEY) return false;
  const nav = window.navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  const doNotTrack = nav.doNotTrack === "1" || nav.msDoNotTrack === "1" || (window as { doNotTrack?: string }).doNotTrack === "1";
  return !doNotTrack && nav.globalPrivacyControl !== true;
}

export function storeCampaign(campaign: Campaign): void {
  if (!isTrackingAllowed() || Object.keys(campaign).length === 0) return;
  try {
    window.sessionStorage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(campaign));
  } catch {
    return;
  }
}

export function readStoredCampaign(): Campaign {
  if (!isTrackingAllowed()) return {};
  try {
    const raw = window.sessionStorage.getItem(CAMPAIGN_STORAGE_KEY);
    return raw ? parseCampaign(new URLSearchParams(JSON.parse(raw) as Record<string, string>).toString()) : {};
  } catch {
    return {};
  }
}

export function clearStoredCampaign(): void {
  try {
    window.sessionStorage.removeItem(CAMPAIGN_STORAGE_KEY);
  } catch {
    return;
  }
}

export function withCampaign(href: string, campaign: Campaign): string {
  if (Object.keys(campaign).length === 0) return href;
  const hashIndex = href.indexOf("#");
  const hash = hashIndex === -1 ? "" : href.slice(hashIndex);
  const [base, query = ""] = (hashIndex === -1 ? href : href.slice(0, hashIndex)).split("?");
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(campaign)) {
    params.set(key, value);
  }
  return `${base}?${params.toString()}${hash}`;
}

let anonymousId: string | null = null;

function pageLoadId(): string {
  if (!anonymousId) {
    anonymousId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random()).slice(2);
  }
  return anonymousId;
}

export function track(event: AnalyticsEvent, properties: EventProperties = {}): void {
  if (!isTrackingAllowed() || isExcludedPath(window.location.pathname)) return;
  const path = sanitizePath(window.location.pathname);
  const filtered = filterProperties(properties);
  const payload = {
    api_key: KEY,
    event,
    distinct_id: pageLoadId(),
    properties: {
      ...filtered,
      ...(typeof filtered.referrer_host === "string" ? { $referring_domain: filtered.referrer_host } : {}),
      surface: SURFACE,
      $pathname: path,
      $host: window.location.host,
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: "fireons-web",
    },
  };
  fetch(`${HOST}/capture/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    keepalive: true,
    credentials: "omit",
  }).catch(() => undefined);
}

export function trackPageview(landing: boolean): void {
  if (!isTrackingAllowed() || isExcludedPath(window.location.pathname)) return;
  const properties: EventProperties = { path: sanitizePath(window.location.pathname) };
  if (landing) {
    const campaign = parseCampaign(window.location.search);
    storeCampaign(campaign);
    Object.assign(properties, campaign, { referrer_host: referrerHost(document.referrer, window.location.host) });
  }
  track("$pageview", properties);
}
