"use client";
import { Keyboard, Shuffle, Volume2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type DecksResponse, type DeckStat } from "@/lib/api";
import { deckLabel, Keys, useHotkeys, type Settings } from "./shared";

type Kind = "all" | "lesson" | "page" | "weak";
const KINDS: { kind: Kind; label: string }[] = [
  { kind: "all", label: "Semua HSK 4" },
  { kind: "lesson", label: "Per pelajaran 4A" },
  { kind: "page", label: "Per halaman" },
  { kind: "weak", label: "Kata lemah" },
];

function Progress({ s }: { s: DeckStat }) {
  return <span className="dt-bar" title={`${s.seen}/${s.total} sudah dipelajari`}><i style={{ width: `${(s.seen / Math.max(1, s.total)) * 100}%` }} /></span>;
}

export function Setup({ settings, set, onStart }: {
  settings: Settings;
  set: (p: Partial<Settings>) => void;
  onStart: (label: string, newCap?: number) => void;
}) {
  const { mode, direction, deck, shuffle, autoSpeak, typing } = settings;
  const [decks, setDecks] = useState<DecksResponse | null>(null);
  const [error, setError] = useState("");
  const kind = deck.split(":")[0] as Kind;
  // pages / lessons picked for this practice (one or more)
  const picked = new Set((deck.split(":")[1] ?? "").split(",").map(Number).filter((n) => n > 0));
  const toggle = (k: "lesson" | "page", n: number) => {
    const next = new Set(picked);
    if (next.has(n)) { if (next.size > 1) next.delete(n); } else next.add(n);
    set({ deck: `${k}:${[...next].sort((a, b) => a - b).join(",")}` });
  };
  const pickAll = (k: "lesson" | "page", ns: number[]) => set({ deck: `${k}:${ns.join(",")}` });

  useEffect(() => {
    let live = true;
    setError("");
    api<DecksResponse>(`/cards/decks?direction=${direction}`)
      .then((d) => live && setDecks(d))
      .catch(() => live && setError("Gagal memuat deck. Muat ulang halaman."));
    return () => { live = false; };
  }, [direction]);

  const pickKind = (k: Kind) => {
    if (k === kind) return;
    if (k === "lesson") set({ deck: "lesson:1" });
    else if (k === "page") set({ deck: "page:1" });
    else set({ deck: k });
  };
  const sum = (xs: DeckStat[]): DeckStat => xs.reduce((a, x) => ({ total: a.total + x.total, seen: a.seen + x.seen, due: a.due + x.due }), { total: 0, seen: 0, due: 0 });

  // what this deck has for a spaced-repetition session right now
  const stat: DeckStat | null = !decks ? null
    : kind === "all" ? decks.all
    : kind === "weak" ? { total: decks.weak.total, seen: decks.weak.total, due: decks.weak.total }
    : kind === "lesson" ? sum(decks.lessons.filter((l) => picked.has(l.lesson)))
    : sum(decks.pages.filter((p) => picked.has(p.page)));
  const newLeftToday = decks ? Math.max(0, decks.newPerDay - decks.newIntroducedToday) : 0;
  const unseen = stat && kind !== "weak" ? stat.total - stat.seen : 0;
  const newAvail = Math.min(newLeftToday, unseen);
  const srsEmpty = !!stat && stat.due === 0 && newAvail === 0;
  const canStart = !!stat && stat.total > 0 && (mode === "browse" || !srsEmpty);

  const label = deckLabel(deck, decks);
  let info = "";
  if (stat) {
    if (kind === "weak") info = stat.total ? `${stat.total} kata: sering lupa di flashcard atau salah di Reading/Writing` : "Belum ada kata lemah. Bagus!";
    else if (mode === "browse") info = `${stat.total} kata · ${stat.seen} sudah pernah dihafal`;
    else info = `${stat.due} kartu jatuh tempo · ${newAvail} kata baru${newLeftToday === 0 && unseen > 0 ? " (jatah kata baru hari ini habis)" : ""}`;
  }

  useHotkeys((e) => {
    if (e.key === "Enter" && canStart) { e.preventDefault(); onStart(label); }
  });

  return (
    <div className="setup rise">
      <h1 className="setup-title">Flashcard <span className="han">卡片</span></h1>

      <div className="setup-row">
        <div className="seg" role="group" aria-label="Mode">
          <button aria-pressed={mode === "srs"} onClick={() => set({ mode: "srs" })}>Hafalan</button>
          <button aria-pressed={mode === "browse"} onClick={() => set({ mode: "browse" })}>Jelajah</button>
        </div>
        <div className="seg" role="group" aria-label="Arah kartu">
          <button aria-pressed={direction === "hanzi_to_meaning"} onClick={() => set({ direction: "hanzi_to_meaning" })}><span className="han">汉字</span> → Arti</button>
          <button aria-pressed={direction === "meaning_to_hanzi"} onClick={() => set({ direction: "meaning_to_hanzi" })}>Arti → <span className="han">汉字</span></button>
        </div>
      </div>
      <p className="mode-note">
        {mode === "srs"
          ? "Hafalan: nilai dirimu (Lupa / Susah / Bisa / Gampang), kartu muncul lagi sesuai jadwal, dapat XP."
          : "Jelajah: baca kartu bebas maju-mundur seperti buku. Tidak mengubah jadwal hafalan."}
      </p>

      <div className="deck-tabs" role="tablist" aria-label="Jenis deck">
        {KINDS.map((k) => (
          <button key={k.kind} role="tab" aria-selected={kind === k.kind} onClick={() => pickKind(k.kind)}>{k.label}</button>
        ))}
      </div>

      {(kind === "lesson" || kind === "page") && decks && (
        <div className="pick-bar">
          <span>Pilih satu atau beberapa {kind === "lesson" ? "pelajaran" : "halaman"} — semuanya digabung jadi satu latihan.</span>
          <button className="chip small" onClick={() => pickAll(kind, kind === "lesson" ? decks.lessons.map((l) => l.lesson) : decks.pages.map((p) => p.page))}>Pilih semua</button>
          <button className="chip small" onClick={() => set({ deck: `${kind}:${Math.min(...picked)}` })} disabled={picked.size < 2}>Satu saja</button>
        </div>
      )}
      {kind === "lesson" && (
        <div className="deck-grid lessons">
          {(decks?.lessons ?? []).map((l) => (
            <button key={l.lesson} className="deck-tile" aria-pressed={picked.has(l.lesson)} onClick={() => toggle("lesson", l.lesson)}>
              <span className="dt-check" aria-hidden="true" />
              <span className="dt-n">{l.lesson}</span>
              <span className="dt-zh han">{l.zh}</span>
              <span className="dt-sub">{l.id}</span>
              <span className="dt-meta">{l.total} kata{mode === "srs" && l.due > 0 && <b className="dt-due">{l.due} jatuh tempo</b>}</span>
              <Progress s={l} />
            </button>
          ))}
        </div>
      )}
      {kind === "page" && (
        <div className="deck-grid pages">
          {(decks?.pages ?? []).map((p) => (
            <button key={p.page} className="deck-tile" aria-pressed={picked.has(p.page)} onClick={() => toggle("page", p.page)}
              title={`Halaman ${p.page}: ${p.from} – ${p.to}`}>
              <span className="dt-check" aria-hidden="true" />
              <span className="dt-n">{p.page}</span>
              <span className="dt-zh han">{p.from}–{p.to}</span>
              <span className="dt-meta">{p.total} kata{mode === "srs" && p.due > 0 && <b className="dt-due">{p.due}</b>}</span>
              <Progress s={p} />
            </button>
          ))}
        </div>
      )}

      <div className="chips">
        <button className="chip" aria-pressed={shuffle} onClick={() => set({ shuffle: !shuffle })}><Shuffle size={16} strokeWidth={2.4} /> Acak urutan</button>
        <button className="chip" aria-pressed={autoSpeak} onClick={() => set({ autoSpeak: !autoSpeak })}><Volume2 size={16} strokeWidth={2.4} /> Suara otomatis</button>
        {mode === "srs" && <button className="chip" aria-pressed={typing} onClick={() => set({ typing: !typing })} title={direction === "hanzi_to_meaning" ? "Ketik pinyin sebelum membalik" : "Ketik hanzi sebelum membalik"}><Keyboard size={16} strokeWidth={2.4} /> Mode ketik</button>}
      </div>

      <div className="start-box">
        <div className="start-deck">{label}</div>
        <p className="deck-info">{error || info || " "}</p>
        <div className="stats-row">
          {mode === "srs" && srsEmpty && unseen > 0 ? (
            <button className="big-pill dark sticker" style={{ ["--shadow" as string]: "var(--blue)" }}
              onClick={() => onStart(label, decks!.newIntroducedToday + 10)}>
              +10 kata baru
            </button>
          ) : (
            <button className="big-pill dark sticker" disabled={!canStart} onClick={() => onStart(label)} style={{ ["--shadow" as string]: "var(--blue)" }}>
              {!stat ? "Memuat…" : mode === "srs" && srsEmpty ? (kind === "weak" ? "Belum ada kata lemah" : "Selesai untuk sekarang") : mode === "srs" ? "Mulai hafalan" : "Mulai jelajah"}
            </button>
          )}
          {mode === "srs" && srsEmpty && stat && stat.total > 0 && (
            <button className="big-pill sticker" onClick={() => { set({ mode: "browse" }); }}>Jelajahi saja</button>
          )}
        </div>
      </div>

      <Keys items={mode === "srs"
        ? [["Spasi / ↑ ↓", "balik"], ["1–4", "nilai"], ["←", "lupa"], ["→", "bisa"], ["S", "suara"], ["Esc", "keluar"]]
        : [["← →", "sebelum / berikut"], ["Spasi / ↑ ↓", "balik"], ["R", "acak ulang"], ["S", "suara"], ["Esc", "keluar"]]} />
    </div>
  );
}
