/** The user's calendar date ("YYYY-MM-DD") in their IANA timezone. */
export function localDate(tz: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** UTC instant of 00:00 today in the user's timezone (quota/streak resets, "XP today"). */
export function startOfLocalDay(tz: string, now: Date = new Date()): Date {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(now).map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!);
  const offset = asUtc - Math.floor(now.getTime() / 1000) * 1000; // tz offset at `now`
  return new Date(Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!) - offset);
}

const dayNumber = (ymd: string) => Math.round(Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10)) / 864e5);

/**
 * Daily streak after activity on `today`:
 * same day → unchanged; the day after the last active day → +1; any gap (or first time) → 1.
 */
export function nextStreak(lastActive: string | null, today: string, current: number): number {
  if (!lastActive) return 1;
  const gap = dayNumber(today) - dayNumber(lastActive);
  if (gap <= 0) return Math.max(current, 1);
  return gap === 1 ? current + 1 : 1;
}

/** Streak to *display*: it is already broken if the last active day is before yesterday. */
export function visibleStreak(lastActive: string | null, today: string, current: number): number {
  if (!lastActive) return 0;
  return dayNumber(today) - dayNumber(lastActive) <= 1 ? current : 0;
}
