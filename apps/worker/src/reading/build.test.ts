import { describe, expect, it } from "vitest";
import { BLANK, type P1SentencePayload, type P2Payload, type P3Payload } from "@arise/shared";
import { build, normalizeBlank } from "./build.ts";
import { makeLexicon, segment } from "./level.ts";

const seq = (...xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]!; };

const p1 = {
  topic: "sekolah",
  distractor: "街道",
  sentences: [
    { text: "（ ）一下，同学，请不要在自习室里大声讨论。", answer: "打扰", explanation: "打扰一下 dipakai untuk minta permisi." },
    { text: "从1月1日起，我市60岁以上的老年人可以____乘坐公共汽车。", answer: "免费", explanation: "免费 artinya gratis, tanpa bayar." },
    { text: "我父母都很幽默，爱开玩笑，他们（）的对话总是十分有趣。", answer: "之间", explanation: "他们之间 artinya di antara mereka." },
    { text: "如果你当时没那么粗心，（　）结果会完全不一样。", answer: "也许", explanation: "也许 artinya mungkin atau barangkali." },
    { text: "最近几周天天加班，（　）辛苦，等到年底我给大家放几天假。", answer: "实在", explanation: "实在辛苦 artinya sungguh melelahkan." },
  ],
};

describe("reading question builder", () => {
  it("normalises every way of writing a gap", () => {
    expect(normalizeBlank("a（ ）b")).toBe(`a${BLANK}b`);
    expect(normalizeBlank("a____b")).toBe(`a${BLANK}b`);
    expect(normalizeBlank("a()b")).toBe(`a${BLANK}b`);
  });

  it("builds a P1 set with shuffled letters and a matching key", () => {
    const r = build("reading_p1_sentence", p1, seq(0.9, 0.1, 0.5, 0.3, 0.7));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const payload = r.value.payload as P1SentencePayload;
    expect(payload.options.map((o) => o.key)).toEqual(["A", "B", "C", "D", "E", "F"]);
    r.value.answerKey.answers.forEach((letter, i) => {
      expect(payload.options.find((o) => o.key === letter)!.text).toBe(p1.sentences[i]!.answer);
    });
    // the distractor is the one letter no item uses
    const unused = payload.options.filter((o) => !r.value.answerKey.answers.includes(o.key));
    expect(unused.map((o) => o.text)).toEqual(["街道"]);
  });

  it("rejects a P1 set whose distractor repeats an answer or whose item has two gaps", () => {
    const bad = { ...p1, distractor: "免费", sentences: [{ ...p1.sentences[0]!, text: "（ ）一下，（ ）同学，请不要在自习室里大声讨论。" }, ...p1.sentences.slice(1)] };
    const r = build("reading_p1_sentence", bad);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.join()).toMatch(/6 different words/);
    expect(r.problems.join()).toMatch(/exactly one/);
  });

  it("checks P2 passage length and shuffles options", () => {
    const short = { topic: "x", passage: "今天天气很好。", questions: [{ question: "今天：", options: ["下雨", "很冷", "天气好", "刮风"], answer_index: 2, explanation: "Teks bilang suhunya berubah drastis." }] };
    expect(build("reading_p2_short", short).ok).toBe(false);
    const ok = { ...short, passage: "最近气温变得太快了！昨天最高温度才10℃，我穿着厚外套都觉得冷，今天最高温竟然达到了25℃，虽然我只穿了一件衬衫，但还是热得直出汗。" };
    const r = build("reading_p2_short", ok, seq(0.1, 0.9, 0.4));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const q = (r.value.payload as P2Payload).questions[0]!;
    expect(q.options.find((o) => o.key === r.value.answerKey.answers[0])!.text).toBe("天气好");
  });

  it("never gives P3 answers in A-B-C order", () => {
    const p3 = {
      topic: "x",
      passage: "一位作家花了四个月的时间，[[1]]，去了41个城市的56家动物园，然后根据这段经历，写了一本与动物园有关的书。有人问这位作家为什么专门去逛动物园，[[2]]，一直想把全中国的动物园都逛一遍。他认为只有了解动物，[[3]]，才能使我们成为更好的人。",
      sentences: [{ text: "走遍了中国几乎所有的省", explanation: "Subjeknya adalah sang penulis itu." }, { text: "他说自己从小就很喜欢动物园", explanation: "Menjawab pertanyaan kenapa ke kebun binatang." }, { text: "尊重生命", explanation: "Setelah memahami hewan, lalu menghormati kehidupan." }],
    };
    for (let k = 0; k < 20; k++) {
      const r = build("reading_p3", p3);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.value.answerKey.answers.join("")).not.toBe("ABC");
      const opts = (r.value.payload as P3Payload).options;
      r.value.answerKey.answers.forEach((letter, i) => expect(opts.find((o) => o.key === letter)!.text).toBe(p3.sentences[i]!.text));
    }
  });
});

describe("HSK level check", () => {
  const lex = makeLexicon([
    { id: 1, hanzi: "我们", hskLevel: 1 }, { id: 2, hanzi: "学习", hskLevel: 1 }, { id: 3, hanzi: "汉语", hskLevel: 1 },
    { id: 4, hanzi: "说话", hskLevel: 1 }, { id: 5, hanzi: "积累", hskLevel: 4 },
  ]);
  it("accepts characters taught inside known words and flags foreign ones", () => {
    const s = segment("我们学习汉语，积累话。龘", lex);
    expect(s.unknown).toEqual(["龘"]);
    expect(s.found).toContain("积累");
  });
});
