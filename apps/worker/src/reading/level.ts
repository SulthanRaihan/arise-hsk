/**
 * Level check (PRD risk "kosakata di luar level HSK 4"): segment the text with the HSK 1–4 word list
 * (greedy longest match) and count the Chinese characters no known word covers.
 */
export type Lexicon = { words: Set<string>; chars: Set<string>; maxLen: number; ids: Map<string, { id: number; level: number }> };

export function makeLexicon(rows: { id: number; hanzi: string; hskLevel: number }[]): Lexicon {
  const words = new Set<string>();
  const chars = new Set<string>();
  const ids = new Map<string, { id: number; level: number }>();
  let maxLen = 1;
  for (const r of rows) {
    // the syllabus writes optional parts in brackets and alternatives with ｜: 差（一）点儿, 爸爸｜爸
    const forms = r.hanzi.split(/[｜|/]/).flatMap((f) => [f.replace(/[（(].*?[）)]/g, ""), f.replace(/[（()）]/g, "")]);
    for (const f of forms.map((x) => x.replace(/[^\p{Script=Han}]/gu, "")).filter(Boolean)) {
      words.add(f);
      for (const c of f) chars.add(c);
      if (!ids.has(f) || (ids.get(f)!.level !== 4 && r.hskLevel === 4)) ids.set(f, { id: r.id, level: r.hskLevel });
      maxLen = Math.max(maxLen, f.length);
    }
  }
  return { words, chars, maxLen, ids };
}

const isHan = (c: string) => /\p{Script=Han}/u.test(c);

/**
 * words found + characters that are truly foreign: not covered by a known word AND not part of any
 * HSK 1–4 word (话, 机, 觉 alone are fine — they are taught inside 说话, 机场, 睡觉).
 */
export function segment(text: string, lex: Lexicon) {
  const chars = [...text];
  const found: string[] = [];
  const unknown: string[] = []; // characters outside every HSK 1–4 word
  let han = 0;
  for (let i = 0; i < chars.length;) {
    if (!isHan(chars[i]!)) { i++; continue; }
    let hit = "";
    for (let len = Math.min(lex.maxLen, chars.length - i); len >= 1; len--) {
      const w = chars.slice(i, i + len).join("");
      if (lex.words.has(w)) { hit = w; break; }
    }
    if (hit) { found.push(hit); han += hit.length; i += hit.length; }
    else { if (!lex.chars.has(chars[i]!)) unknown.push(chars[i]!); han++; i++; }
  }
  return { found, unknown, han, ratio: han ? unknown.length / han : 0 };
}

/** HSK 4 vocab ids that appear in the text (for "soal memakai kosakata yang sedang dipelajari") */
export function hsk4Ids(found: string[], lex: Lexicon): number[] {
  const out = new Set<number>();
  for (const w of found) {
    const v = lex.ids.get(w);
    if (v && v.level === 4) out.add(v.id);
  }
  return [...out];
}
