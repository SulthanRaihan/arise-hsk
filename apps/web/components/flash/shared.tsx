"use client";
import { WithPinyin } from "@/components/WithPinyin";
import { PenLine } from "lucide-react";
import { Strokes } from "./Strokes";
import { posLabel } from "@/lib/format";
import { Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CardStatus, DecksResponse, Direction, Vocab } from "@/lib/api";

export type Mode = "srs" | "browse";
/** "all" | "weak" | "lesson:<n>" | "page:<n>" — the same strings the API takes */
export type Deck = string;
export type Settings = { mode: Mode; direction: Direction; deck: Deck; shuffle: boolean; autoSpeak: boolean; typing: boolean };

const KEY = "arise.flash.v1";
const DEFAULTS: Settings = { mode: "srs", direction: "hanzi_to_meaning", deck: "all", shuffle: false, autoSpeak: false, typing: false };

/** settings remembered between visits (per browser) */
export function useSettings() {
  const [s, setS] = useState<Settings>(DEFAULTS);
  const current = useRef(s);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (saved && typeof saved === "object") setS((current.current = { ...DEFAULTS, ...saved }));
    } catch { /* ignore broken storage */ }
  }, []);
  // saved only when the user changes something, so a first render can never overwrite what was stored
  const set = useCallback((patch: Partial<Settings>) => {
    const next = { ...current.current, ...patch };
    current.current = next;
    setS(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  }, []);
  return [s, set] as const;
}

/** "1,2,3,5" → "1–3, 5" */
const ranges = (ns: number[]) => {
  const out: string[] = [];
  for (let i = 0; i < ns.length; i++) {
    let j = i;
    while (j + 1 < ns.length && ns[j + 1] === ns[j]! + 1) j++;
    out.push(j > i + 1 ? `${ns[i]}–${ns[j]}` : j === i + 1 ? `${ns[i]}, ${ns[j]}` : `${ns[i]}`);
    i = j;
  }
  return out.join(", ");
};

export function deckLabel(deck: Deck, decks?: DecksResponse | null) {
  const [kind, rest = ""] = deck.split(":");
  const ns = rest.split(",").map(Number).filter((n) => n > 0).sort((a, b) => a - b);
  if (kind === "weak") return "Kata lemah";
  if (kind === "lesson") {
    if (ns.length === 1) {
      const l = decks?.lessons.find((x) => x.lesson === ns[0]);
      return `Pelajaran ${ns[0]}${l ? ` · ${l.zh}` : ""}`;
    }
    return ns.length === 10 ? "Semua pelajaran 4A" : `Pelajaran ${ranges(ns)}`;
  }
  if (kind === "page") {
    if (ns.length === 1) {
      const p = decks?.pages.find((x) => x.page === ns[0]);
      return `Halaman ${ns[0]}${p ? ` · ${p.from}–${p.to}` : ""}`;
    }
    return ns.length === 21 ? "Semua halaman (1–21)" : `Halaman ${ranges(ns)}`;
  }
  return "Semua HSK 4";
}

/** Fisher–Yates */
export function shuffled<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export function speak(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-CN"; u.rate = 0.85;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().replace("_", "-").startsWith("zh-cn"))
    ?? window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("zh"));
  if (voice) u.voice = voice;
  window.speechSynthesis.speak(u);
}

/**
 * Global shortcuts. Ignored while typing in a field or holding Cmd/Ctrl/Alt, and Space/Enter are left
 * to a focused button or link so one press never triggers two actions.
 */
export function useHotkeys(handler: (e: KeyboardEvent) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.key === " " || e.key === "Enter") && t?.closest("button, a")) return;
      ref.current(e);
    };
    // a mouse/touch click shouldn't leave the button focused, or the next Space/Enter would press it again
    const onClick = (e: MouseEvent) => {
      if (e.detail > 0) (e.target as HTMLElement | null)?.closest<HTMLElement>("button")?.blur();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick, true); // capture: runs even when a handler stops propagation
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("click", onClick, true); };
  }, []);
}

const STATUS: Record<CardStatus, { label: string; cls: string }> = {
  new: { label: "BARU", cls: "st-new" },
  learning: { label: "DIPELAJARI", cls: "st-learning" },
  review: { label: "HAFAL", cls: "st-review" },
  weak: { label: "LEMAH", cls: "st-weak" },
};

export function meaning(v: Vocab) {
  return { text: v.meaningId ?? v.meaningEn ?? "—", english: !v.meaningId && !!v.meaningEn };
}

/** both faces of one card; flipping is a 3D turn */
export function CardView({ v, direction, flipped, onFlip, status, enter }: {
  v: Vocab; direction: Direction; flipped: boolean; onFlip: () => void;
  status?: CardStatus | null; enter: "right" | "left" | "none";
}) {
  const m = meaning(v);
  const [strokes, setStrokes] = useState(false);
  // W opens stroke order for the card on screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "w" || e.key === "W") && !e.metaKey && !e.ctrlKey && !(e.target as HTMLElement)?.closest?.("input, textarea")) setStrokes(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const hanziFirst = direction === "hanzi_to_meaning";
  const note = v.examples.find((ex) => ex.usageNote)?.usageNote;
  const level = v.hskLevel === 4 ? null : v.hskLevel === 0 ? "LUAR SILABUS" : `HSK ${v.hskLevel}`;
  const speakBtn = (
    <button className="speak" aria-label="Dengarkan (S)" title="Dengarkan (S)" onClick={(e) => { e.stopPropagation(); speak(v.hanzi); }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9v6h4l5 4V5L8 9z" fill="#000" /><path d="M16.5 8.5a5 5 0 0 1 0 7" /><path d="M19 6a8.5 8.5 0 0 1 0 12" />
      </svg>
    </button>
  );
  return (
    <>
    {strokes && <Strokes word={v.hanzi} onClose={() => setStrokes(false)} />}
    <div className={`fc-slide ${enter !== "none" ? `enter-${enter}` : ""}`}>
    <div className={`fc-card ${flipped ? "flipped" : ""}`}
      onClick={onFlip} role="button" tabIndex={-1} aria-label={flipped ? "Kartu, sisi jawaban" : "Kartu, ketuk untuk membalik"}>
      <div className="fc-face front" aria-hidden={flipped}>
        <div className="fc-tags">
          {status && <span className={`badge ${STATUS[status].cls}`}>{STATUS[status].label}</span>}
          {level && <span className="badge lvl">{level}</span>}
        </div>
        {hanziFirst ? (
          <>{speakBtn}<div className="fc-hanzi">{v.hanzi}</div></>
        ) : (
          <div className="fc-meaning front">{m.text}{m.english && <small>(bahasa Inggris)</small>}</div>
        )}
        <div className="fc-hint"><span className="hint-key">ketuk · spasi · ↑↓ untuk membalik</span><span className="hint-touch">ketuk untuk membalik · geser untuk pindah</span></div>
      </div>
      <div className="fc-face back" aria-hidden={!flipped}>
        {speakBtn}
        <button className="speak stroke-btn" aria-label="Urutan goresan & latihan menulis (W)" title="Urutan goresan & latihan menulis (W)"
          onClick={(e) => { e.stopPropagation(); setStrokes(true); }}><PenLine size={19} strokeWidth={2.4} /></button>
        <div className="fc-head">
          <div className="fc-hanzi sm">{v.hanzi}</div>
          <div className="fc-pinyin">{v.pinyin}</div>
          {v.pos && <div className="fc-pos" title={posLabel(v.pos).long}>{posLabel(v.pos).short}</div>}
        </div>
        <div className="fc-meaning">
          {m.text}
          {m.english && <small>Arti Indonesia belum tersedia — sementara bahasa Inggris</small>}
          {v.meaningId && v.meaningEn && <small>{v.meaningEn}</small>}
        </div>
        {v.examples.length > 0 && (
          <div className="fc-examples">
            {v.examples.slice(0, 3).map((ex, i) => (
              <div key={i} className="ex">
                <div className="zh">
                  {ex.zh}
                  <button className="ex-speak" aria-label="Dengarkan kalimat" onClick={(e) => { e.stopPropagation(); speak(ex.zh); }}><Volume2 size={15} strokeWidth={2.4} /></button>
                </div>
                {ex.pinyin && <div className="muted">{ex.pinyin}</div>}
                {ex.translationId && <div>{ex.translationId}</div>}
              </div>
            ))}
          </div>
        )}
        {note && <p className="fc-note"><b>Catatan:</b> <WithPinyin text={note} /></p>}
      </div>
    </div>
    </div>
    </>
  );
}

export function Keys({ items }: { items: [string, string][] }) {
  return (
    <p className="keys" aria-label="Pintasan keyboard">
      {items.map(([k, label]) => <span key={k}><kbd>{k}</kbd> {label}</span>)}
    </p>
  );
}
