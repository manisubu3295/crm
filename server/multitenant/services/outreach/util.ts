/** Small shared helpers for the outreach API. */

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

export const BUSINESS_TZ = "Asia/Kolkata";

/** ISO 8601 in the business timezone, e.g. 2026-12-26T14:30:00+05:30 */
export function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = new Date(value);
  return new Date(d.getTime() + 330 * 60_000).toISOString().replace(/\.\d{3}Z$/, "+05:30");
}

/** Returns E.164 (+918508716957), or null if the number can't be understood.
 * Bare 10-digit mobile numbers are assumed to be Indian. */
export function toE164(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  if (/^00[1-9]\d{7,14}$/.test(cleaned)) return `+${cleaned.slice(2)}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^0[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(cleaned)) return `+${cleaned}`;
  return null;
}

/** Last 10 digits — how numbers are matched against older, non-E.164 rows. */
export function phoneKey(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  return digits.length >= 8 ? digits.slice(-10) : null;
}

/** SQL expression matching phoneKey() for a column. */
export const sqlPhoneKey = (col: string) => `right(regexp_replace(coalesce(${col},''), '\\D', '', 'g'), 10)`;
