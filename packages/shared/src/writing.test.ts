import { describe, expect, it } from "vitest";
import { instantCheck, type PicturePayload, verdict, type VocabSetPayload } from "./writing.ts";

const picture = { word: { id: 1, hanzi: "结账", pinyin: "jiézhàng", meaning: "membayar tagihan" }, image: { url: "", thumb: "", alt: "", color: null, author: "", authorUrl: "", photoUrl: "" } } satisfies PicturePayload;
const set = {
  topic: { zh: "我的周末", id: "Akhir pekanku" },
  words: ["周末", "放松", "朋友", "电影"].map((hanzi, i) => ({ id: i, hanzi, pinyin: "", meaning: "" })),
} satisfies VocabSetPayload;

describe("writing instant check", () => {
  it("accepts a Chinese sentence with the target word", () => {
    expect(instantCheck("writing_picture", "吃完饭以后，他去前台结账了。", picture).ok).toBe(true);
  });
  it("rejects a sentence without the target word, latin letters, or too short", () => {
    const r = instantCheck("writing_picture", "我们吃饭 ok", picture);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/结账/);
    expect(r.problems.join(" ")).toMatch(/latin/);
    expect(instantCheck("writing_picture", "结账。", picture).problems.join()).toMatch(/pendek/);
  });
  it("needs 80 characters for a paragraph and lists unused words without rejecting", () => {
    const short = instantCheck("writing_vocab_set", "周末我和朋友去看电影。", set);
    expect(short.ok).toBe(false);
    expect(short.missing).toEqual(["放松"]);
    const long = instantCheck("writing_vocab_set", "这个周末我和朋友一起去看电影，".repeat(6), set);
    expect(long.ok).toBe(true);
    expect(long.missing).toEqual(["放松"]);
  });
  it("maps scores to the three banners", () => {
    expect([verdict(90), verdict(70), verdict(40)]).toEqual(["correct", "almost", "wrong"]);
  });
});

import { diffChanges } from "./diff.ts";
describe("answer vs corrected diff", () => {
  it("finds a removed duplicate, a swap and nothing when equal", () => {
    expect(diffChanges("吃了了很多菜", "吃了很多菜")).toEqual([{ wrong: "了了", right: "了" }]);
    const c = diffChanges("做得好很，我很高兴", "做得很好，我很高兴");
    expect(c.length).toBe(1);
    expect("做得好很，我很高兴".includes(c[0]!.wrong)).toBe(true);
    expect(diffChanges("我很好。", "我很好。")).toEqual([]);
  });
  it("anchors an insertion to the character before it", () => {
    expect(diffChanges("停在停车场，", "停在停车场里，")).toEqual([{ wrong: "场", right: "场里" }]);
  });
});
