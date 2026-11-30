import { getBaseHttpUrl } from "@/utils/api";

export const REFRESH_WHEN_SECONDS_LEFT = 15 * 60;
export const REFRESH_RETRY_MS = 60 * 1000;

export function secondsLeft(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const { exp } = JSON.parse(json);
    return typeof exp === "number" ? exp - Date.now() / 1000 : null;
  } catch {
    return null;
  }
}

export async function refreshTokenIfDue(): Promise<boolean> {
  const token = localStorage.getItem("token");
  if (!token) return false;
  const remaining = secondsLeft(token);
  if (remaining === null || remaining > REFRESH_WHEN_SECONDS_LEFT) return false;
  try {
    const response = await fetch(`${getBaseHttpUrl()}/api/auth/refresh`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) return false;
    const data = await response.json();
    if (typeof data.access_token !== "string" || localStorage.getItem("token") !== token) return false;
    localStorage.setItem("token", data.access_token);
    return true;
  } catch {
    return false;
  }
}
