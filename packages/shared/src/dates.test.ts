import { describe, expect, it } from "vitest";
import { localDate, nextStreak, startOfLocalDay, visibleStreak } from "./dates.ts";

describe("local dates", () => {
  it("uses the user's timezone, not UTC", () => {
    const t = new Date("2026-11-29T17:30:00Z"); // 01:30 on the 30th in Shanghai
    expect(localDate("Asia/Shanghai", t)).toBe("2026-11-30");
    expect(localDate("UTC", t)).toBe("2026-11-29");
    expect(localDate("Asia/Jakarta", t)).toBe("2026-11-30"); // 00:30 WIB
  });

  it("start of day is local midnight", () => {
    const t = new Date("2026-11-29T17:30:00Z");
    expect(startOfLocalDay("Asia/Shanghai", t).toISOString()).toBe("2026-11-29T16:00:00.000Z");
    expect(startOfLocalDay("Asia/Jakarta", t).toISOString()).toBe("2026-11-29T17:00:00.000Z");
    expect(startOfLocalDay("UTC", t).toISOString()).toBe("2026-11-29T00:00:00.000Z");
  });
});

describe("streak", () => {
  it("starts at 1, grows on consecutive days, resets after a gap", () => {
    expect(nextStreak(null, "2026-11-29", 0)).toBe(1);
    expect(nextStreak("2026-11-28", "2026-11-29", 4)).toBe(5);
    expect(nextStreak("2026-11-29", "2026-11-29", 5)).toBe(5);
    expect(nextStreak("2026-11-26", "2026-11-29", 5)).toBe(1);
    expect(nextStreak("2026-11-30", "2026-12-01", 9)).toBe(10); // across a month end
  });

  it("shows 0 once a day has been missed", () => {
    expect(visibleStreak("2026-11-28", "2026-11-29", 3)).toBe(3);
    expect(visibleStreak("2026-11-27", "2026-11-29", 3)).toBe(0);
  });
});
