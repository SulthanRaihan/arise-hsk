const MARKS: Record<string, string[]> = {
  a: ["ā", "á", "ǎ", "à"], e: ["ē", "é", "ě", "è"], i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"], u: ["ū", "ú", "ǔ", "ù"], ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

/** "ai4 qing2" / "lu:4" → "àiqíng" / "lǜ" (standard tone-mark placement rules) */
export function numberedToMarked(numbered: string): string {
  return numbered
    .split(/\s+/)
    .map((syl) => {
      const m = syl.match(/^([a-zA-Z:üÜ]+)([1-5])$/);
      if (!m) return syl.replace(/u:/g, "ü");
      let s = m[1]!.replace(/u:/gi, "ü").replace(/v/g, "ü");
      const tone = Number(m[2]);
      if (tone === 5) return s;
      const lower = s.toLowerCase();
      let idx = lower.indexOf("a");
      if (idx < 0) idx = lower.indexOf("e");
      if (idx < 0 && lower.includes("ou")) idx = lower.indexOf("o");
      if (idx < 0) {
        for (let i = lower.length - 1; i >= 0; i--) if ("aeiouü".includes(lower[i]!)) { idx = i; break; }
      }
      if (idx < 0) return s;
      const v = lower[idx]!;
      const marked = MARKS[v]![tone - 1]!;
      return s.slice(0, idx) + (s[idx] === v ? marked : marked.toUpperCase()) + s.slice(idx + 1);
    })
    .join("");
}

/** compare pinyin ignoring case, spaces, apostrophes and the neutral-tone dot */
export function normalizePinyin(p: string): string {
  return p.normalize("NFC").toLowerCase().replace(/[\s'’·\-]/g, "");
}
