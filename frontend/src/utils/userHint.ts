import { sharedCookieDomain } from "@/utils/siteUrls";

const COOKIE_NAME = "fireons_user";
const MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

function attributes(): string {
  const domain = sharedCookieDomain();
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  return `; Path=/; SameSite=Lax${domain ? `; Domain=${domain}` : ""}${secure}`;
}

export function setUserHint(username: string) {
  document.cookie = `${COOKIE_NAME}=${encodeURIComponent(username)}; Max-Age=${MAX_AGE_SECONDS}${attributes()}`;
}

export function clearUserHint() {
  document.cookie = `${COOKIE_NAME}=; Max-Age=0${attributes()}`;
}
