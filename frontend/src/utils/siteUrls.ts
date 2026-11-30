const PRODUCTION_WEBSITE_URL = "https://www.fireons.com";
const PRODUCTION_COOKIE_DOMAIN = ".fireons.com";
const LOCAL_WEBSITE_URL = "http://localhost:3001";

function isLocalEnvironment(): boolean {
  const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
  return !!apiBaseUrl && new URL(apiBaseUrl).hostname === "localhost";
}

export function websiteUrl(): string {
  return isLocalEnvironment() ? LOCAL_WEBSITE_URL : PRODUCTION_WEBSITE_URL;
}

export function sharedCookieDomain(): string | undefined {
  return isLocalEnvironment() ? undefined : PRODUCTION_COOKIE_DOMAIN;
}
