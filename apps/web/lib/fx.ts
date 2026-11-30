/**
 * Anime-style reactions from Sakuga VFX (MIT, github.com/finktheartist/sakuga-vfx), vendored in
 * public/sakuga-vfx/core.js. That core draws every effect on one canvas over the page; we call it from our
 * own controls. Everything here is a no-op until the script has loaded, on the server, and when the user
 * prefers reduced motion (the core checks that itself).
 */
type Opts = Record<string, unknown>;
type SakugaFX = {
  P: { fill: string; shade: string; line: string; accent: string; ink: string; sfx: [string, string] };
  at: (el: Element, fx?: number, fy?: number) => { x: number; y: number; w: number; h: number };
  puff: (x: number, y: number, o?: Opts) => void;
  burst: (x: number, y: number, o?: Opts) => void;
  shards: (x: number, y: number, o?: Opts) => void;
  ticks: (x: number, y: number, o?: Opts) => void;
  lines: (x: number, y: number, o?: Opts) => void;
  ring: (x: number, y: number, o?: Opts) => void;
  slash: (x: number, y: number, o?: Opts) => void;
  kira: (x: number, y: number, o?: Opts) => void;
  wob: (x: number, y: number, o?: Opts) => void;
  sfx: (name: "don" | "gogo" | "kachi" | "pon" | "shu" | "zuza", x: number, y: number, o?: Opts) => void;
  hollow: () => Opts;
  dotted: () => Opts;
};

const get = (): SakugaFX | null => (typeof window === "undefined" ? null : ((window as unknown as { SakugaFX?: SakugaFX }).SakugaFX ?? null));

/** Arise colours instead of the default lavender: black lines, pink shade, blue accent */
export function themeFx() {
  const f = get();
  if (!f) return;
  Object.assign(f.P, { fill: "#ffffff", shade: "#f7cdb9", line: "#000000", accent: "#e4422b", ink: "#000000", sfx: ["#000000", "#ffffff"] });
}

let lastSfx = 0;
/** sound-effect lettering at most every 350 ms, so fast clicking doesn't paper the screen */
const letter = (f: SakugaFX, name: Parameters<SakugaFX["sfx"]>[0], x: number, y: number, o?: Opts) => {
  const now = performance.now();
  if (now - lastSfx < 350) return;
  lastSfx = now;
  f.sfx(name, x, y, o);
};

/** confirm / submit: impact burst, clouds off the corners, ドン! */
export function impact(el: Element) {
  const f = get(); if (!f) return;
  const b = f.at(el);
  f.burst(b.x, b.y, { r: Math.max(34, b.w * 0.38), spikes: 14 });
  f.puff(b.x - b.w / 2, b.y + b.h / 3, { n: 4, size: 11, vx: -28, vy: -10 });
  f.puff(b.x + b.w / 2, b.y + b.h / 3, { n: 4, size: 11, vx: 28, vy: -10 });
  letter(f, "don", b.x + b.w * 0.32, b.y - b.h * 0.9, { size: 58, rot: -0.16 });
}

/** a pick (chip, tile, option, tab): wedges and a little puff */
export function pop(el: Element, word = false) {
  const f = get(); if (!f) return;
  const b = f.at(el);
  f.ticks(b.x + b.w / 2 - 4, b.y - b.h / 2 + 4, { n: 3, r: 10, len: 8 });
  f.puff(b.x - b.w / 2 + 6, b.y + b.h / 2 - 4, { n: 2, size: 6, vx: -10, vy: -8, life: 0.5 });
  if (word) letter(f, "pon", b.x + b.w * 0.45, b.y - b.h * 0.7, { size: 40, ...f.hollow() });
}

/** a right answer / good rating: sparkle, crystals, ズザッ */
export function success(el: Element) {
  const f = get(); if (!f) return;
  const b = f.at(el);
  f.slash(b.x, b.y, { len: Math.min(180, b.w * 0.9), ang: -0.45, thick: 12 });
  f.shards(b.x, b.y - b.h * 0.2, { n: 8, speed: 210 });
  f.kira(b.x - b.w * 0.42, b.y - b.h * 0.42, { r: 10 });
  f.kira(b.x + b.w * 0.4, b.y - b.h * 0.3, { r: 7 });
  letter(f, "zuza", b.x + b.w * 0.25, b.y - b.h * 0.65, { size: 56, ...f.dotted() });
}

/** a miss: one wobble, no fanfare */
export function miss(el: Element) {
  const f = get(); if (!f) return;
  const b = f.at(el);
  f.wob(b.x - b.w / 2 - 6, b.y, { dir: -1, r: 14 });
  f.wob(b.x + b.w / 2 + 6, b.y, { dir: 1, r: 14 });
}

/** a card leaving or turning: speed lines and シュッ */
export function swoosh(el: Element, dir: 1 | -1 = 1) {
  const f = get(); if (!f) return;
  const b = f.at(el);
  f.lines(b.x - dir * b.w * 0.5, b.y, { n: 6, dir: dir > 0 ? Math.PI : 0, len: 40, spread: b.h * 0.4 });
}

/** typing: dust from the caret */
export function dust(x: number, y: number) {
  const f = get(); if (!f) return;
  f.puff(x, y, { n: 2 + Math.round(Math.random()), size: 5 + Math.random() * 3, vx: (Math.random() - 0.5) * 30, vy: -14, life: 0.55, spread: 0.6 });
  if (Math.random() < 0.12) f.shards(x, y, { n: 2, speed: 90, size: 3, life: 0.5 });
}

/** XP gained: rumbling ゴゴゴ next to the number */
export function rumble(el: Element) {
  const f = get(); if (!f) return;
  const b = f.at(el);
  f.ring(b.x, b.y + b.h / 2, { rx: b.w * 0.6, ry: 8 });
  letter(f, "kachi", b.x - b.w * 0.2, b.y - b.h, { size: 44, ...f.hollow() });
}

/** page coordinates of the caret in a textarea / text input (mirror-element measurement) */
export function caretPoint(el: HTMLTextAreaElement | HTMLInputElement): { x: number; y: number } {
  const cs = getComputedStyle(el);
  const m = document.createElement("div");
  for (const p of ["fontFamily", "fontSize", "fontWeight", "letterSpacing", "lineHeight", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderLeftWidth", "boxSizing", "textIndent", "wordBreak"] as const) {
    (m.style as unknown as Record<string, string>)[p] = cs[p] as string;
  }
  const area = el instanceof HTMLTextAreaElement;
  Object.assign(m.style, { position: "absolute", visibility: "hidden", top: "0", left: "-9999px", width: `${el.clientWidth}px`, whiteSpace: area ? "pre-wrap" : "pre", overflowWrap: "break-word" });
  m.textContent = el.value.slice(0, el.selectionEnd ?? el.value.length);
  const mark = document.createElement("span");
  mark.textContent = "​";
  m.appendChild(mark);
  document.body.appendChild(m);
  const r = el.getBoundingClientRect();
  const x = r.left + mark.offsetLeft - el.scrollLeft + scrollX;
  const y = r.top + mark.offsetTop - el.scrollTop + scrollY + parseFloat(cs.fontSize) * 0.6;
  m.remove();
  return { x: Math.min(r.right + scrollX - 8, x), y: Math.min(r.bottom + scrollY - 6, y) };
}
