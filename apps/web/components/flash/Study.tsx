"use client";
import { X, PartyPopper } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Figma } from "@/components/Figma";
import { useMe } from "@/components/Me";
import { api, type DueCard, type DueResponse, type ReviewResponse } from "@/lib/api";
import { success, swoosh } from "@/lib/fx";
import { CardView, Keys, shuffled, speak, useHotkeys, type Settings } from "./shared";

type Rating = 1 | 2 | 3 | 4;
const RATINGS: { r: Rating; label: string; key: string }[] = [
  { r: 1, label: "Lupa", key: "1 / ←" },
  { r: 2, label: "Susah", key: "2" },
  { r: 3, label: "Bisa", key: "3 / →" },
  { r: 4, label: "Gampang", key: "4" },
];

/** "in 10 minutes" → "10 mnt", "4 days" → "4 hr" */
function interval(iso: string) {
  const min = Math.max(1, Math.round((new Date(iso).getTime() - Date.now()) / 60000));
  if (min < 60) return `${min} mnt`;
  if (min < 60 * 24) return `${Math.round(min / 60)} jam`;
  const d = Math.round(min / 1440);
  return d < 31 ? `${d} hr` : `${Math.round(d / 30)} bln`;
}

type Stats = { reviewed: number; good: number; xp: number; again: number };

/** spaced-repetition session: due cards, then new ones; every rating is saved and scheduled by FSRS */
export function Study({ settings, label, newCap, onExit, onMore, onBrowse }: {
  settings: Settings; label: string; newCap?: number;
  onExit: () => void; onMore: (newCap: number) => void; onBrowse: () => void;
}) {
  const { direction, deck, shuffle, autoSpeak } = settings;
  const { patch } = useMe();
  const [queue, setQueue] = useState<DueCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [stats, setStats] = useState<Stats>({ reviewed: 0, good: 0, xp: 0, again: 0 });
  const [pops, setPops] = useState<{ id: number; text: string }[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [done, setDone] = useState<DueResponse | null>(null);
  const [error, setError] = useState("");
  const [turn, setTurn] = useState(0); // remounts the card so it slides in
  const lastId = useRef<number | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const unmounted = useRef(false);
  useEffect(() => {
    unmounted.current = false; // React may mount → unmount → mount again (Strict Mode)
    return () => { unmounted.current = true; window.speechSynthesis?.cancel(); };
  }, []);

  const load = useCallback(async () => {
    try {
      const q = new URLSearchParams({ direction, deck, shuffle: shuffle ? "1" : "0" });
      if (newCap != null) q.set("newCap", String(newCap));
      const res = await api<DueResponse>(`/cards/due?${q}`);
      if (unmounted.current) return;
      let cards = shuffle ? shuffled(res.cards) : res.cards;
      // don't show the card that was just rated straight away again if anything else is waiting
      if (cards.length > 1 && cards[0]!.vocab.id === lastId.current) cards = [...cards.slice(1), cards[0]!];
      if (!cards.length) setDone(res);
      setQueue(cards);
      setTurn((t) => t + 1);
    } catch { if (!unmounted.current) setError("Gagal memuat kartu. Periksa koneksi lalu coba lagi."); }
  }, [direction, deck, shuffle, newCap]);

  useEffect(() => { void load(); }, [load]);

  const card = queue?.[0];
  const hanziFirst = direction === "hanzi_to_meaning";

  // auto-play: the hanzi side when it is shown
  useEffect(() => {
    if (!autoSpeak || !card) return;
    if (hanziFirst ? !flipped : flipped) speak(card.vocab.hanzi);
  }, [autoSpeak, card, flipped, hanziFirst]);

  const rate = useCallback((rating: Rating) => {
    if (!card || !flipped || !queue) return;
    const vocabId = card.vocab.id;
    lastId.current = vocabId;
    const stage = document.querySelector(".fc-stage");
    if (stage) (rating >= 3 ? success : swoosh)(stage);
    setFlipped(false);
    setTurn((t) => t + 1);
    setStats((s) => ({ ...s, reviewed: s.reviewed + 1, good: s.good + (rating >= 3 ? 1 : 0), again: s.again + (rating === 1 ? 1 : 0) }));
    const rest = queue.slice(1);
    setQueue(rest);

    // reviews are saved in order; the next card shows immediately
    chain.current = chain.current.then(async () => {
      try {
        const res = await api<ReviewResponse>("/cards/review", { method: "POST", json: { vocabId, direction, rating } });
        if (unmounted.current) return;
        const { gained, bonus, xpToday, streak, xpTotal } = res.xp;
        patch({ xpToday, streakCurrent: streak, xpTotal });
        if (gained + bonus > 0) {
          setStats((s) => ({ ...s, xp: s.xp + gained + bonus }));
          const id = Date.now() + Math.random();
          setPops((p) => [...p, { id, text: `+${gained + bonus} XP` }]);
          setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1000);
        }
        if (bonus) { setToast(`Target harian tercapai! +${bonus} XP bonus`); setTimeout(() => setToast(null), 3200); }
      } catch { if (!unmounted.current) setError("Satu jawaban gagal tersimpan. Periksa koneksi."); }
    });
    if (!rest.length) chain.current = chain.current.then(load); // next batch (incl. cards still in learning) once saved
  }, [card, flipped, queue, direction, patch, load]);

  useHotkeys((e) => {
    if (e.key === "Escape") { onExit(); return; }
    if (done || !card || e.repeat) return;
    const k = e.key;
    if (k === " " || k === "Enter" || k === "ArrowUp" || k === "ArrowDown") { e.preventDefault(); setFlipped((f) => !f); return; }
    if (k === "s" || k === "S") { speak(card.vocab.hanzi); return; }
    if (!flipped) {
      if (k === "ArrowRight" || k === "ArrowLeft") { e.preventDefault(); setFlipped(true); }
      return;
    }
    if (k === "ArrowLeft") { e.preventDefault(); rate(1); return; }
    if (k === "ArrowRight") { e.preventDefault(); rate(3); return; }
    const n = Number(k);
    if (n >= 1 && n <= 4) rate(n as Rating);
  });

  if (done) {
    const nothingNew = done.newRemainingToday === 0;
    return (
      <div className="center rise">
        <div className="done-stamp">{stats.reviewed ? "SELESAI!" : "KOSONG"}</div>
        {stats.reviewed ? (
          <div className="stats-row">
            <Figma className="stat-card"><b>{stats.reviewed}</b><span>Kartu</span></Figma>
            <Figma className="stat-card" tilt="1deg"><b style={{ color: "var(--green-dark)" }}>{Math.round((stats.good / stats.reviewed) * 100)}%</b><span>Bisa / Gampang</span></Figma>
            <Figma className="stat-card" tilt="2.5deg"><b>{stats.xp}</b><span>XP</span></Figma>
          </div>
        ) : (
          <p className="deck-info">Tidak ada kartu yang jatuh tempo di <b>{label}</b>.</p>
        )}
        <div className="stats-row">
          {nothingNew && (
            <button className="big-pill dark sticker" style={{ ["--shadow" as string]: "var(--blue)" }}
              onClick={() => onMore(done.newIntroducedToday + 10)}>+10 kata baru</button>
          )}
          <button className="big-pill sticker" onClick={onBrowse}>Jelajahi deck ini</button>
          <button className="big-pill sticker" onClick={onExit}>Ganti deck</button>
          <Link className="big-pill sticker" href="/">Beranda</Link>
        </div>
      </div>
    );
  }

  if (!queue || !card) {
    return (
      <div className="center">
        <p className="deck-info">{error || "Memuat kartu…"}</p>
        {error && <button className="big-pill sticker" onClick={() => { setError(""); void load(); }}>Coba lagi</button>}
      </div>
    );
  }

  const total = stats.reviewed + queue.length;
  return (
    <div className="session">
      <div className="fc-top">
        <button className="circle-btn sticker" onClick={onExit} aria-label="Keluar sesi (Esc)" title="Keluar (Esc)"><X size={22} strokeWidth={2.6} /></button>
        <div className="fc-progress" aria-label={`Progres ${stats.reviewed} dari ${total}`}><i style={{ width: `${(stats.reviewed / Math.max(1, total)) * 100}%` }} /></div>
        <span className="fc-count">{stats.reviewed}/{total}</span>
      </div>
      <div className="fc-deck">{label}{shuffle && " · acak"}</div>

      <div className="fc-stage">
        <CardView key={`${card.vocab.id}-${turn}`} v={card.vocab} direction={direction} flipped={flipped}
          onFlip={() => setFlipped((f) => !f)} status={card.isNew ? "new" : null} enter="right" />
      </div>

      {flipped ? (
        <div className="ratings">
          {RATINGS.map(({ r, label, key }) => (
            <button key={r} className={`rate r${r} sticker`} onClick={() => rate(r)}>
              {label}
              <small>{interval(card.preview[String(r) as "1"])}</small>
              <kbd>{key}</kbd>
            </button>
          ))}
        </div>
      ) : (
        <button className="big-pill flip-btn sticker" onClick={() => setFlipped(true)}>Lihat jawaban <kbd>spasi</kbd></button>
      )}
      <p className="err" role="alert">{error}</p>
      <Keys items={[["Spasi / ↑ ↓", "balik"], ["1–4", "nilai"], ["←", "lupa"], ["→", "bisa"], ["S", "suara"], ["Esc", "keluar"]]} />

      {pops.map((p) => <div key={p.id} className="xp-pop">{p.text}</div>)}
      {toast && <div className="toast" role="status"><PartyPopper size={18} strokeWidth={2.4} /> {toast}</div>}
    </div>
  );
}
