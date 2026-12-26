/** Sending hours in business time (India, no daylight saving). */
const OFFSET = 330 * 60_000;

export type Hours = { send_start_hour: number; send_end_hour: number; send_sundays: boolean };

export function withinSendingHours(h: Hours, at = new Date()): boolean {
  const local = new Date(at.getTime() + OFFSET);
  if (!h.send_sundays && local.getUTCDay() === 0) return false;
  return local.getUTCHours() >= h.send_start_hour && local.getUTCHours() < h.send_end_hour;
}

/** The next moment an automatic message may go out. */
export function nextSendingTime(h: Hours, from = new Date()): Date {
  if (withinSendingHours(h, from)) return from;
  const local = new Date(from.getTime() + OFFSET);
  for (let day = 0; day <= 8; day++) {
    const open = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + day, h.send_start_hour));
    const at = new Date(open.getTime() - OFFSET);
    if (at > from && withinSendingHours(h, at)) return at;
  }
  return new Date(from.getTime() + 24 * 3600_000);
}
