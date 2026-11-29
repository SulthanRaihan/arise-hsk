import { describe, expect, it } from "vitest";
import { parseLessons } from "./hsk4a-lessons.ts";

describe("New HSK Course 4A word list", () => {
  const words = parseLessons();

  it("parses every line of the 词语表", () => {
    expect(words.length).toBe(389);
    expect(words.filter((w) => w.beyond).length).toBe(34);
  });

  it("only uses lessons 1–10, and every lesson has words", () => {
    const lessons = new Set(words.flatMap((w) => w.lessons));
    expect([...lessons].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("keeps words that belong to two lessons", () => {
    expect(words.find((w) => w.hanzi === "就是")?.lessons).toEqual([2, 10]);
    expect(words.find((w) => w.hanzi === "等")?.lessons).toEqual([3, 5]);
  });

  it("has no duplicate words", () => {
    expect(new Set(words.map((w) => w.hanzi)).size).toBe(words.length);
  });
});
