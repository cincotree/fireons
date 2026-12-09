export function localeFor(currency: string): string {
  return currency === "INR" ? "en-IN" : "en-US";
}

const DIRHAM_SIGN = "\u20C3";

export function formatMoney(amount: number, currency: string, fractionDigits = 2): string {
  const formatted = new Intl.NumberFormat(localeFor(currency), {
    style: "currency",
    currency,
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(amount);
  return currency === "AED" ? formatted.replace("AED", DIRHAM_SIGN).replace(/\s+/, "\u00A0") : formatted;
}

export function formatDigits(amount: number, currency: string): string {
  return Math.round(amount).toLocaleString(localeFor(currency));
}

export function currencySymbol(currency: string): string {
  if (currency === "AED") return DIRHAM_SIGN;
  const parts = new Intl.NumberFormat(localeFor(currency), {
    style: "currency",
    currency,
  }).formatToParts(0);
  return parts.find((p) => p.type === "currency")?.value ?? currency;
}

export function formatCompact(amount: number, currency: string, signed = false): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? "−" : signed ? "+" : "";
  const symbol = currencySymbol(currency);
  if (currency === "INR") {
    if (abs >= 1e7) return `${sign}${symbol}${(abs / 1e7).toFixed(2)} Cr`;
    if (abs >= 1e5) return `${sign}${symbol}${(abs / 1e5).toFixed(2)} L`;
    return `${sign}${symbol}${Math.round(abs).toLocaleString("en-IN")}`;
  }
  const compact = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: abs >= 1e3 ? 2 : 0,
  }).format(abs);
  return `${sign}${symbol}${compact}`;
}

export function formatShortDate(date: Date): string {
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
