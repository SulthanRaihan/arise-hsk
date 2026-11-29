import { describe, expect, it } from "vitest";
import { normalizePinyin, numberedToMarked } from "./pinyin.ts";

describe("CC-CEDICT pinyin → tone marks", () => {
  it.each([
    ["ai4 qing2", "àiqíng"],
    ["lu:4 se4", "lǜsè"],
    ["xiu1 xi5", "xiūxi"],
    ["gou3", "gǒu"],
    ["hui4", "huì"],
    ["liu2", "liú"],
    ["Bei3 jing1", "Běijīng"],
  ])("%s → %s", (input, out) => expect(numberedToMarked(input)).toBe(out));

  it("normalizes for comparison", () => {
    expect(normalizePinyin("Běi jīng")).toBe(normalizePinyin("běijīng"));
    expect(normalizePinyin("xī'ān")).toBe("xīān");
  });
});
