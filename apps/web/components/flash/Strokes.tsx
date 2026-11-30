"use client";
/**
 * Stroke order + handwriting practice for one word, with hanzi-writer (MIT). The stroke data (from Make Me a
 * Hanzi, Arphic Public License) is served from /hanzi/<char>.json in our own public folder — no third-party CDN.
 */
import { Eye, PenLine, Play, RotateCcw, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Writer = {
  animateCharacter: (o?: { onComplete?: () => void }) => void;
  quiz: (o: { onComplete?: (s: { totalMistakes: number }) => void; onMistake?: () => void; onCorrectStroke?: () => void; showHintAfterMisses?: number }) => void;
  cancelQuiz: () => void;
  showOutline: () => void;
  hideOutline: () => void;
  showCharacter: () => void;
  hideCharacter: () => void;
};

const loader = (char: string, onLoad: (d: unknown) => void, onError: (e: unknown) => void) => {
  fetch(`/hanzi/${encodeURIComponent(char)}.json`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then(onLoad, onError);
};

export function Strokes({ word, onClose }: { word: string; onClose: () => void }) {
  const chars = [...word].filter((c) => /\p{Script=Han}/u.test(c));
  const [i, setI] = useState(0);
  const [mode, setMode] = useState<"watch" | "write">("watch");
  const [msg, setMsg] = useState("");
  const [outline, setOutline] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const writer = useRef<Writer | null>(null);
  const char = chars[i] ?? "";

  useEffect(() => {
    if (!box.current || !char) return;
    let gone = false;
    box.current.innerHTML = "";
    setMsg("");
    void import("hanzi-writer").then(({ default: HanziWriter }) => {
      if (gone || !box.current) return;
      const size = Math.min(260, box.current.clientWidth || 260);
      const w = HanziWriter.create(box.current, char, {
        width: size, height: size, padding: 12,
        strokeColor: "#000000", radicalColor: "#b8392a", outlineColor: "#e3d8c6", highlightColor: "#e4422b",
        drawingColor: "#e4422b", drawingWidth: 22, showCharacter: mode === "watch", showOutline: true,
        strokeAnimationSpeed: 1.1, delayBetweenStrokes: 220, charDataLoader: loader as never,
        onLoadCharDataError: () => setMsg("Data goresan untuk karakter ini belum ada."),
      }) as unknown as Writer;
      writer.current = w;
      if (mode === "watch") w.animateCharacter();
      else {
        setMsg("Tulis goresan demi goresan di kotak.");
        w.quiz({
          showHintAfterMisses: 2,
          onMistake: () => setMsg("Belum tepat — coba lagi (petunjuk muncul setelah 2 kali salah)."),
          onCorrectStroke: () => setMsg(""),
          onComplete: (s) => setMsg(s.totalMistakes === 0 ? "Sempurna! Tanpa salah." : `Selesai, ${s.totalMistakes} kali salah.`),
        });
      }
    });
    return () => { gone = true; writer.current?.cancelQuiz?.(); };
  }, [char, mode]);

  useEffect(() => { if (writer.current) (outline ? writer.current.showOutline() : writer.current.hideOutline()); }, [outline]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return createPortal(
    <div className="rd-modal" role="dialog" aria-modal="true" aria-label={`Goresan ${word}`} onClick={onClose}>
      <div className="rd-modal-box st-box" onClick={(e) => e.stopPropagation()}>
        <div className="st-head">
          <b className="han">{word}</b>
          <button className="circle-btn" onClick={onClose} aria-label="Tutup"><X size={20} strokeWidth={2.6} /></button>
        </div>
        {chars.length > 1 && (
          <div className="seg st-chars" role="group" aria-label="Karakter">
            {chars.map((c, k) => <button key={k} className="han" aria-pressed={k === i} onClick={() => setI(k)}>{c}</button>)}
          </div>
        )}
        <div className="st-stage" ref={box} />
        <p className="st-msg" role="status">{msg || " "}</p>
        <div className="st-tools">
          {mode === "watch" ? (
            <>
              <button className="pill" onClick={() => writer.current?.animateCharacter()}><Play size={16} strokeWidth={2.4} /> Putar lagi</button>
              <button className="pill dark" onClick={() => setMode("write")}><PenLine size={16} strokeWidth={2.4} /> Latihan menulis</button>
            </>
          ) : (
            <>
              <button className="pill" onClick={() => { setMode("watch"); }}><Play size={16} strokeWidth={2.4} /> Lihat animasi</button>
              <button className="pill" onClick={() => { setMode("watch"); setTimeout(() => setMode("write"), 0); }}><RotateCcw size={16} strokeWidth={2.4} /> Ulang</button>
              <button className="pill" aria-pressed={outline} onClick={() => setOutline((o) => !o)}><Eye size={16} strokeWidth={2.4} /> Bayangan</button>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
