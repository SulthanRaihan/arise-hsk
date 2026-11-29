/** "Hari ini 14:05" / "Kemarin 09:12" / "27 Nov 18:40" */
export const when = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  const time = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  if (days < 1 && new Date().getDate() === d.getDate()) return `Hari ini ${time}`;
  if (days < 2) return `Kemarin ${time}`;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) + ` ${time}`;
};

/** HSK syllabus part-of-speech tags (名、（动）) → English abbreviations (n, (v)); full names for the tooltip */
const POS: Record<string, [string, string]> = {
  名: ["n", "noun"], 动: ["v", "verb"], 形: ["adj", "adjective"], 副: ["adv", "adverb"], 代: ["pron", "pronoun"],
  量: ["m", "measure word"], 连: ["conj", "conjunction"], 介: ["prep", "preposition"], 助: ["part", "particle"],
  数: ["num", "numeral"], 数量: ["num-m", "numeral + measure word"], 叹: ["interj", "interjection"],
  前缀: ["prefix", "prefix"], 后缀: ["suffix", "suffix"],
};
export function posLabel(pos: string) {
  const parts = pos.split("、").map((p) => {
    const opt = /^[（(].*[）)]$/.test(p), key = p.replace(/[（）()]/g, "");
    const [short, long] = POS[key] ?? [key, key];
    return { short: opt ? `(${short})` : short, long: opt ? `${long} (sometimes)` : long };
  });
  return { short: parts.map((p) => p.short).join(", "), long: parts.map((p) => p.long).join(", ") };
}
