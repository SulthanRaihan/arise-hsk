import { describe, expect, it } from "vitest";
import { dailyGoalBonus, xpForCardReview, xpForParagraph, xpForReading, xpForWritingPicture } from "./xp.ts";

describe("XP rules (PRD table)", () => {
  it("flashcard: 1 XP only for Bisa/Gampang", () => {
    expect(xpForCardReview(1)).toBeNull();
    expect(xpForCardReview(2)).toBeNull();
    expect(xpForCardReview(3)).toEqual({ amount: 1, track: "flashcard", reason: "card_review" });
    expect(xpForCardReview(4)?.amount).toBe(1);
  });

  it("reading: 2 XP per correct item", () => {
    expect(xpForReading(0)).toBeNull();
    expect(xpForReading(5)?.amount).toBe(10);
    expect(xpForReading(-1)).toBeNull();
  });

  it("picture writing: score ÷ 10, capped at 10", () => {
    expect(xpForWritingPicture(100)?.amount).toBe(10);
    expect(xpForWritingPicture(85)?.amount).toBe(8);
    expect(xpForWritingPicture(9)).toBeNull();
    expect(xpForWritingPicture(250)?.amount).toBe(10);
  });

  it("paragraph: score ÷ 5, capped at 20", () => {
    expect(xpForParagraph(100)?.amount).toBe(20);
    expect(xpForParagraph(73)?.amount).toBe(14);
    expect(xpForParagraph(4)).toBeNull();
  });

  it("daily goal bonus fires once, when crossing the goal", () => {
    expect(dailyGoalBonus(18, 20, 20)).toEqual({ amount: 5, track: "all", reason: "daily_goal" });
    expect(dailyGoalBonus(20, 25, 20)).toBeNull(); // already reached earlier today
    expect(dailyGoalBonus(10, 15, 20)).toBeNull();
  });
});
