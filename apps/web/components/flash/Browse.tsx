"use client";
import { X, Shuffle, ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type BrowseResponse } from "@/lib/api";
import { CardView, Keys, shuffled, speak, useHotkeys, type Settings } from "./shared";

type Item = BrowseResponse["cards"][number];

/** free study: every word of the deck, forward and back like a book; nothing is scheduled */
export function Browse({ settings, label, onExit, onStudy }: {
  settings: Settings; label: string; onExit: () => void; onStudy: () => void;
}) {
  const { direction, deck, autoSpeak } = settings;
  const [items, setItems] = useState<Item[] | null>(null);
  const [order, setOrder] = useState<number[]>([]); // indexes into items
  const [isShuffled, setIsShuffled] = useState(settings.shuffle);
  const [pos, setPos] = useState(0); // 0..n (n = the "end" panel)
  const [flipped, setFlipped] = useState(false);
  const [enter, setEnter] = useState<"right" | "left" | "none">("right");
  const [turn, setTurn] = useState(0);
  const [error, setError] = useState("");
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let live = true;
    api<BrowseResponse>(`/cards/browse?${new URLSearchParams({ direction, deck })}`)
      .then((r) => {
        if (!live) return;
        const idx = r.cards.map((_, i) => i);
        setItems(r.cards);
        setOrder(settings.shuffle ? shuffled(idx) : idx);
      })
      .catch(() => live && setError("Gagal memuat deck. Periksa koneksi lalu coba lagi."));
    return () => { live = false; window.speechSynthesis?.cancel(); };
  }, [direction, deck, settings.shuffle]);

  const n = order.length;
  const item = items && pos < n ? items[order[pos]!] : undefined;
  const hanziFirst = direction === "hanzi_to_meaning";

  useEffect(() => {
    if (!autoSpeak || !item) return;
    if (hanziFirst ? !flipped : flipped) speak(item.vocab.hanzi);
  }, [autoSpeak, item, flipped, hanziFirst]);

  const go = (to: number) => {
    if (!n) return;
    const next = Math.max(0, Math.min(n, to));
    if (next === pos) return;
    setEnter(next > pos ? "right" : "left");
    setFlipped(false);
    setPos(next);
    setTurn((t) => t + 1);
  };
  const reshuffle = (on: boolean) => {
    const idx = (items ?? []).map((_, i) => i);
    setOrder(on ? shuffled(idx) : idx);
    setIsShuffled(on);
    setEnter("right"); setFlipped(false); setPos(0); setTurn((t) => t + 1);
  };

  useHotkeys((e) => {
    const k = e.key;
    if (k === "Escape") { onExit(); return; }
    if (!items) return;
    if (k === "ArrowRight") { e.preventDefault(); go(pos + 1); }
    else if (k === "ArrowLeft") { e.preventDefault(); go(pos - 1); }
    else if (k === "Home") { e.preventDefault(); go(0); }
    else if (k === "End") { e.preventDefault(); go(n - 1); }
    else if (k === "r" || k === "R") reshuffle(true);
    else if (!item) return;
    else if (k === " " || k === "Enter" || k === "ArrowUp" || k === "ArrowDown") { e.preventDefault(); if (!e.repeat) setFlipped((f) => !f); }
    else if (k === "s" || k === "S") speak(item.vocab.hanzi);
  });

  const counts = useMemo(() => {
    const c = { new: 0, learning: 0, review: 0, weak: 0 };
    items?.forEach((i) => c[i.status]++);
    return c;
  }, [items]);

  if (!items) {
    return (
      <div className="center">
        <p className="deck-info">{error || "Memuat deck…"}</p>
        {error && <button className="big-pill sticker" onClick={onExit}>Kembali</button>}
      </div>
    );
  }
  if (!n) {
    return (
      <div className="center rise">
        <div className="done-stamp">KOSONG</div>
        <p className="deck-info">Deck <b>{label}</b> belum berisi kata.</p>
        <button className="big-pill sticker" onClick={onExit}>Ganti deck</button>
      </div>
    );
  }

  return (
    <div className="session">
      <div className="fc-top">
        <button className="circle-btn sticker" onClick={onExit} aria-label="Keluar (Esc)" title="Keluar (Esc)"><X size={22} strokeWidth={2.6} /></button>
        <input className="fc-slider" type="range" min={1} max={n} value={Math.min(pos + 1, n)} aria-label="Posisi kartu"
          onChange={(e) => go(Number(e.target.value) - 1)} onKeyDown={(e) => e.stopPropagation()} />
        <span className="fc-count">{Math.min(pos + 1, n)}/{n}</span>
      </div>
      <div className="fc-deck">
        {label} · <span title="baru / dipelajari / hafal / lemah">{counts.review} hafal · {counts.learning + counts.weak} dipelajari · {counts.new} baru</span>
      </div>

      <div className="browse-row">
        <button className="circle-btn nav sticker" onClick={() => go(pos - 1)} disabled={pos === 0} aria-label="Sebelumnya (←)" title="Sebelumnya (←)"><ArrowLeft size={22} strokeWidth={2.6} /></button>
        <div className="fc-stage"
          onTouchStart={(e) => { const t = e.touches[0]!; touch.current = { x: t.clientX, y: t.clientY }; }}
          onTouchEnd={(e) => {
            const s = touch.current; touch.current = null;
            if (!s) return;
            const t = e.changedTouches[0]!, dx = t.clientX - s.x, dy = t.clientY - s.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(pos + (dx < 0 ? 1 : -1));
          }}>
          {item ? (
            <CardView key={`${item.vocab.id}-${turn}`} v={item.vocab} direction={direction} flipped={flipped}
              onFlip={() => setFlipped((f) => !f)} status={item.status} enter={enter} />
          ) : (
            <div key={`end-${turn}`} className="fc-end enter-right">
              <div className="done-stamp">HABIS!</div>
              <p className="deck-info">Kamu sudah melihat {n} kartu di <b>{label}</b>.</p>
              <div className="stats-row">
                <button className="big-pill sticker" onClick={() => go(0)}>Ulang dari awal</button>
                <button className="big-pill sticker" onClick={() => reshuffle(true)}><Shuffle size={18} strokeWidth={2.4} /> Acak lagi</button>
                <button className="big-pill dark sticker" style={{ ["--shadow" as string]: "var(--blue)" }} onClick={onStudy}>Hafalkan deck ini</button>
              </div>
            </div>
          )}
        </div>
        <button className="circle-btn nav sticker" onClick={() => go(pos + 1)} disabled={pos >= n} aria-label="Berikutnya (→)" title="Berikutnya (→)"><ArrowRight size={22} strokeWidth={2.6} /></button>
      </div>

      <div className="browse-tools">
        {/* phones: the side arrows don't fit beside the card, so they sit here (swiping still works) */}
        <button className="circle-btn nav-sm sticker" onClick={() => go(pos - 1)} disabled={pos === 0} aria-label="Sebelumnya"><ArrowLeft size={20} strokeWidth={2.6} /></button>
        <button className="chip" aria-pressed={isShuffled} onClick={() => reshuffle(!isShuffled)} title="Acak (R)"><Shuffle size={16} strokeWidth={2.4} /> {isShuffled ? "Acak" : "Urut"}</button>
        {item && <button className="chip flip-chip" onClick={() => setFlipped((f) => !f)}>{flipped ? "Sembunyikan jawaban" : "Lihat jawaban"}</button>}
        <button className="chip" onClick={onStudy}>Hafalkan deck ini</button>
        <button className="circle-btn nav-sm sticker" onClick={() => go(pos + 1)} disabled={pos >= n} aria-label="Berikutnya"><ArrowRight size={20} strokeWidth={2.6} /></button>
      </div>
      <Keys items={[["← →", "sebelum / berikut"], ["Spasi / ↑ ↓", "balik"], ["R", "acak ulang"], ["S", "suara"], ["Esc", "keluar"]]} />
    </div>
  );
}
