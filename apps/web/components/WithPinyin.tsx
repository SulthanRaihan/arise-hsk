"use client";
/**
 * Text with pinyin after every run of Chinese characters, grouped by word: 办理护照 bànlǐ hùzhào.
 * pinyin-pro (MIT, ~1 MB dictionary) is loaded only when the first explanation is shown; until then the
 * plain text is rendered. A run already followed by its own pinyin in brackets is left alone.
 */
import { useEffect, useState } from "react";
import { HSK_WORDS } from "@arise/shared";

type Pinyin = (text: string) => string;

// group syllables by word with the HSK 1–4 list (greedy longest match): 办理护照 → bànlǐ hùzhào
const WORDS = new Set(HSK_WORDS.split(" "));
const MAX = Math.max(...[...WORDS].map((w) => w.length));
function words(run: string) {
  const out: string[] = [];
  for (let i = 0; i < run.length;) {
    let len = Math.min(MAX, run.length - i);
    while (len > 1 && !WORDS.has(run.slice(i, i + len))) len--;
    out.push(run.slice(i, i + len));
    i += len;
  }
  return out;
}
const PARTICLE: Record<string, string> = { 了: "le", 着: "zhe", 得: "de", 地: "de", 的: "de", 过: "guo", 吗: "ma", 呢: "ne", 吧: "ba" };
let loaded: Pinyin | null = null;
let loading: Promise<Pinyin> | null = null;
function loadPinyin() {
  // read the whole run at once so pinyin-pro sees the context (下雨了 → le, not liǎo), then group by word
  loading ??= import("pinyin-pro").then((m) => (loaded = (run: string) => {
    if (PARTICLE[run]) return PARTICLE[run]; // a lone particle in an explanation ("tidak perlu 了") is the particle, not liǎo
    const syl = m.pinyin(run, { toneType: "symbol", type: "array" });
    let i = 0;
    return words(run).map((w) => { const s = syl.slice(i, i + w.length).join(""); i += w.length; return s; }).join(" ");
  }));
  return loading;
}

const HAN = /(\p{Script=Han}+)/u;
// "门票 (ménpiào)" or "门票（ménpiào）": the writer already gave the pinyin (tone marks, not a translation)
const HAS_PINYIN = /^\s*[(（]\s*[a-zü'\s]*[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ][a-zāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜü'\s]*[)）]/;

export function WithPinyin({ text }: { text: string }) {
  const [py, setPy] = useState<Pinyin | null>(() => loaded); // a function value must be wrapped, or React would call it
  useEffect(() => {
    if (py || !HAN.test(text)) return;
    let live = true;
    void loadPinyin().then((f) => live && setPy(() => f));
    return () => { live = false; };
  }, [py, text]);

  if (!py) return <>{text}</>;
  const parts = text.split(HAN);
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const next = parts[i + 1] ?? "";
        return HAS_PINYIN.test(next)
          ? <span key={i} className="han">{part}</span>
          : <span key={i} className="py-run"><span className="han">{part}</span><span className="py" lang="zh-Latn-pinyin"> {py(part)}</span>{/^[A-Za-z0-9]/.test(next) ? " " : ""}</span>;
      })}
    </>
  );
}

/** only the pinyin of a Chinese sentence, as a line under it: 那台打印机。→ nà tái dǎyìnjī. */
export function PinyinOf({ text }: { text: string }) {
  const [py, setPy] = useState<Pinyin | null>(() => loaded);
  useEffect(() => {
    if (py || !HAN.test(text)) return;
    let live = true;
    void loadPinyin().then((f) => live && setPy(() => f));
    return () => { live = false; };
  }, [py, text]);
  if (!py || !HAN.test(text)) return null;
  const PUNCT: Record<string, string> = { "，": ", ", "。": ". ", "！": "! ", "？": "? ", "、": ", ", "：": ": ", "；": "; " };
  const line = text.split(HAN).map((part, i) => (i % 2 ? py(part) + " " : part.replace(/[，。！？、：；]/g, (c) => PUNCT[c]!)))
    .join("").replace(/\s+([,.!?:;])/g, "$1").replace(/\s+/g, " ").trim();
  return <>{line}</>;
}
