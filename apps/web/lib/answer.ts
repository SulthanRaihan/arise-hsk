/**
 * Checking a typed flashcard answer.
 * Pinyin: tone marks, tone numbers or no tones at all are accepted; ü may be typed as v or u.
 * "close" = the right syllables with a wrong or missing tone (only when the user typed tones).
 */
const TONE_MARK: Record<string, [string, number]> = {};
for (const [base, marks] of Object.entries({ a: "āáǎà", e: "ēéěè", i: "īíǐì", o: "ōóǒò", u: "ūúǔù", ü: "ǖǘǚǜ" })) {
  [...marks].forEach((m, i) => (TONE_MARK[m] = [base, i + 1]));
}

/** "ànzhào" / "an4 zhao4" / "anzhao" → { letters: "anzhao", tones: "44" | "" } */
function parsePinyin(raw: string) {
  let letters = "", tones = "";
  for (const ch of raw.normalize("NFC").toLowerCase().replace(/v/g, "ü")) {
    if (TONE_MARK[ch]) { letters += TONE_MARK[ch][0]; tones += TONE_MARK[ch][1]; }
    else if (/[1-5]/.test(ch)) tones += ch === "5" ? "" : ch;
    else if (/[a-zü]/.test(ch)) letters += ch;
  }
  return { letters: letters.replace(/ü/g, "u"), tones };
}

export type Check = "right" | "close" | "wrong";

export function checkPinyin(typed: string, correct: string): Check {
  const t = parsePinyin(typed);
  if (!t.letters) return "wrong";
  // the syllabus may list two readings: "shú/shóu"
  const readings = correct.split(/[/｜|,，]/).map(parsePinyin);
  if (readings.some((r) => r.letters === t.letters && (!t.tones || t.tones === r.tones))) return "right";
  if (readings.some((r) => r.letters === t.letters)) return "close";
  return "wrong";
}

export function checkHanzi(typed: string, correct: string): Check {
  const t = typed.replace(/[\s，。！？、]/g, "");
  if (!t) return "wrong";
  const forms = correct.split(/[｜|/]/).flatMap((f) => [f.replace(/[（(].*?[）)]/g, ""), f.replace(/[（()）]/g, "")]);
  return forms.includes(t) ? "right" : "wrong";
}

export const suggestedRating = (c: Check) => (c === "right" ? 3 : c === "close" ? 2 : 1) as 1 | 2 | 3;
