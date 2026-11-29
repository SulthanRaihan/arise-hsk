import { describe, expect, it } from "vitest";
import { leagueWeek, rankGroup } from "./league.ts";

const p = (name: string, xp: number) => ({ name, xp });

describe("league ranking", () => {
  it("promotes the top 3 and demotes the bottom 2 in a group of 5+", () => {
    const r = rankGroup([p("a", 50), p("b", 40), p("c", 30), p("d", 20), p("e", 10), p("f", 5)], 2);
    expect(r.map((x) => x.zone)).toEqual(["up", "up", "up", "stay", "down", "down"]);
    expect(r[0]!.newTier).toBe(3);
    expect(r[5]!.newTier).toBe(1);
  });
  it("never demotes in a small group, from Bronze, or anyone with 0 XP", () => {
    expect(rankGroup([p("a", 9), p("b", 5), p("c", 3), p("d", 1)], 3).some((x) => x.zone === "down")).toBe(false);
    expect(rankGroup([p("a", 9), p("b", 8), p("c", 7), p("d", 6), p("e", 5)], 0).some((x) => x.zone === "down")).toBe(false);
    const r = rankGroup([p("a", 9), p("b", 8), p("c", 7), p("d", 6), p("e", 0)], 2);
    expect(r.at(-1)!.zone).toBe("stay");
  });
  it("does not promote with 0 XP or out of Legend", () => {
    expect(rankGroup([p("a", 0), p("b", 0)], 1).every((x) => x.zone === "stay")).toBe(true);
    expect(rankGroup([p("a", 99)], 7)[0]!.zone).toBe("stay");
  });
  it("breaks XP ties by name so the order is stable", () => {
    expect(rankGroup([p("zed", 10), p("amy", 10)], 0).map((x) => x.name)).toEqual(["amy", "zed"]);
  });
});

describe("league week", () => {
  it("starts on Monday 00:00 in the given timezone", () => {
    // Wednesday 2026-12-02 10:00 Shanghai
    const w = leagueWeek("Asia/Shanghai", new Date("2026-12-02T02:00:00Z"));
    expect(w.weekStart).toBe("2026-11-30");
    expect(w.start.toISOString()).toBe("2026-11-29T16:00:00.000Z");
    expect(w.end.toISOString()).toBe("2026-12-06T16:00:00.000Z");
  });
  it("treats Sunday night as the end of the same week", () => {
    expect(leagueWeek("Asia/Shanghai", new Date("2026-12-06T15:59:00Z")).weekStart).toBe("2026-11-30");
    expect(leagueWeek("Asia/Shanghai", new Date("2026-12-06T16:00:00Z")).weekStart).toBe("2026-12-07");
  });
});
