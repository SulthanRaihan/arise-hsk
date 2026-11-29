/**
 * Reading a listening question aloud with the device's own Mandarin voice (speechSynthesis).
 * Man / woman get different voices when the device has both, otherwise a lower / higher pitch.
 * Quality depends on the device: macOS, iOS and most Android phones ship a zh-CN voice.
 */
export type SpokenLine = { speaker: "男" | "女" | "旁白"; text: string };

function zhVoices() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return window.speechSynthesis.getVoices().filter((v) => /^zh[-_](CN|Hans)/i.test(v.lang) || v.lang.toLowerCase() === "zh");
}

/** some platforms fill the voice list a moment after the page loads */
export function voicesReady(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window) || window.speechSynthesis.getVoices().length) return resolve();
    window.speechSynthesis.addEventListener("voiceschanged", () => resolve(), { once: true });
    setTimeout(resolve, 1200);
  });
}

const MALE = /male|man|yunxi|yunyang|kangkang|liang|yu-shu|reed|eddy|rocko|grandpa|男/i;
const FEMALE = /female|woman|ting|xiaoxiao|huihui|yaoyao|lili|mei-jia|sinji|shelley|sandy|flo|grandma|女/i;

export function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/** speak the lines, then each question as "问：…". Resolves when done or stopped. */
export function speakListening(lines: SpokenLine[], questions: string[], rate = 0.9, onLine?: (i: number) => void): Promise<void> {
  if (!canSpeak()) return Promise.resolve();
  const synth = window.speechSynthesis;
  synth.cancel();
  const voices = zhVoices();
  const male = voices.find((v) => MALE.test(v.name) && !FEMALE.test(v.name));
  const female = voices.find((v) => FEMALE.test(v.name)) ?? voices.find((v) => v !== male);
  const narrator = female ?? voices[0];
  const parts: (SpokenLine & { pause?: number })[] = [
    ...lines,
    ...questions.map((q) => ({ speaker: "旁白" as const, text: `问：${q}`, pause: 700 })),
  ];
  return new Promise((resolve) => {
    let i = 0;
    const next = () => {
      if (i >= parts.length) return resolve();
      const p = parts[i]!;
      const u = new SpeechSynthesisUtterance(p.text);
      u.lang = "zh-CN";
      u.rate = rate;
      const v = p.speaker === "男" ? male : p.speaker === "女" ? female : narrator;
      if (v) u.voice = v;
      // no distinct male voice on this device: lower the pitch instead
      u.pitch = p.speaker === "男" && !male ? 0.7 : p.speaker === "女" && !male ? 1.2 : 1;
      onLine?.(i < lines.length ? i : -1);
      u.onend = () => { i++; setTimeout(next, parts[i]?.pause ?? 350); };
      u.onerror = () => resolve();
      synth.speak(u);
    };
    next();
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
