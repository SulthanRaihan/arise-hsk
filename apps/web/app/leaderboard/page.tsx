"use client";
import { Medal } from "lucide-react";
import { ArrowDownCircle, ArrowUpCircle, CalendarClock, Layers, MinusCircle, Users, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { TIERS } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { TierBadge, tierName } from "@/components/TierBadge";
import { api } from "@/lib/api";

type Track = "flashcard" | "reading" | "writing";
type Entry = { rank: number; name: string; avatarUrl: string | null; xp: number; you: boolean; zone: "up" | "down" | "stay"; medals: number };
type Week = {
  period: "week"; track: Track; tier: number; tierId: string; weekStart: string; endsAt: string; promoteTop: number; demoteBottom: number;
  entries: Entry[]; lastWeek: { weekStart: string; rank: number; of: number; xp: number; from: number; to: number } | null;
  tiers: { tier: number; id: string; players: number }[];
};
type All = { period: "all"; track: Track; entries: Entry[] };

const TRACKS: { id: Track; label: string; zh: string }[] = [
  { id: "flashcard", label: "Flashcard", zh: "卡" }, { id: "reading", label: "Reading", zh: "读" }, { id: "writing", label: "Writing", zh: "写" },
];
const LAST_KEY = "arise.league.seen";

/** one line per tier, shown in the tier list */
const TIER_NOTE = [
  "Liga awal. Semua pemain mulai di sini dan tidak bisa turun dari sini.",
  "Sudah rutin latihan. Mulai ada zona turun kalau grupnya 5 orang atau lebih.",
  "Konsisten tiap minggu.",
  "Setengah jalan menuju puncak.",
  "Keras dan berkilau, sulit dikalahkan.",
  "Burung hantu api: belajar sampai larut malam.",
  "Para legenda. Tinggal satu langkah lagi ke Mahkota.",
  "Liga tertinggi. Tidak ada promosi lagi — pertahankan posisi 3 besar untuk medali.",
];
const XP_SOURCE: Record<Track, string> = {
  flashcard: "+1 XP tiap kartu dinilai Bisa atau Gampang",
  reading: "+2 XP tiap nomor Reading yang benar (sekali per soal per hari)",
  writing: "Skor ÷ 10 untuk kalimat gambar (maks 10), skor ÷ 5 untuk paragraf (maks 20)",
};

function TierList({ week, track }: { week: Week; track: Track }) {
  return (
    <section className="lb-tiers" id="semua-tier" aria-label="Semua tier">
      <h2>Semua tier</h2>
      <ol className="lb-tier-list">
        {[...TIERS].map((t, i) => ({ t, i })).reverse().map(({ t, i }) => {
          const here = i === week.tier;
          const players = week.tiers.find((x) => x.tier === i)?.players ?? 0;
          return (
            <li key={t.id} className={`lb-tier ${here ? "here" : ""} ${i < week.tier ? "below" : ""}`}>
              <TierBadge tier={i} size={here ? 60 : 48} />
              <div className="lb-tier-text">
                <b>{t.name.id} <small>{t.name.en !== t.name.id ? t.name.en : ""}</small></b>
                <span>{TIER_NOTE[i]}</span>
              </div>
              <div className="lb-tier-meta">
                <span className="lb-tier-n"><Users size={14} strokeWidth={2.4} /> {players}</span>
                {here && <span className="badge st-learning">KAMU</span>}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="lb-rules">
        <h3>Aturan liga</h3>
        <ul>
          <li><CalendarClock size={16} strokeWidth={2.4} /> Satu minggu dari Senin 00.00 sampai Minggu 23.59 (waktu {"Asia/Shanghai"}). Peringkat lalu dikunci.</li>
          <li><ArrowUpCircle size={16} strokeWidth={2.4} /> {week.promoteTop} teratas naik satu tier dan dapat medali.</li>
          <li><ArrowDownCircle size={16} strokeWidth={2.4} /> {week.demoteBottom} terbawah turun satu tier, hanya kalau grupnya 5 orang atau lebih dan bukan di Perunggu.</li>
          <li><MinusCircle size={16} strokeWidth={2.4} /> Pemain dengan 0 XP minggu itu tidak naik dan tidak turun.</li>
          <li><Zap size={16} strokeWidth={2.4} /> XP {TRACKS.find((x) => x.id === track)!.label}: {XP_SOURCE[track]}, ditambah +5 bonus saat target harian tercapai.</li>
          <li><Layers size={16} strokeWidth={2.4} /> Tiap jalur (Flashcard, Reading, Writing) punya tangga tier sendiri.</li>
        </ul>
      </div>
    </section>
  );
}

function left(iso: string) {
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), m = Math.floor((ms % 36e5) / 6e4);
  return d ? `${d} hari ${h} jam lagi` : `${h} jam ${m} menit lagi`;
}

function Row({ e }: { e: Entry }) {
  return (
    <li className={`lb-row ${e.you ? "you" : ""} ${e.zone}`}>
      <span className={`lb-rank r${e.rank}`}>{e.rank}</span>
      <span className="lb-avatar" aria-hidden="true">{e.name.slice(0, 1).toUpperCase()}</span>
      <span className="lb-name">{e.you ? `${e.name} (kamu)` : e.name}{e.medals > 0 && <small className="lb-medal" title={`${e.medals}× finis 3 besar`}><Medal size={14} strokeWidth={2.4} />{e.medals}</small>}</span>
      <span className="lb-xp">{e.xp} XP</span>
    </li>
  );
}

function Board() {
  const [track, setTrack] = useState<Track>("flashcard");
  const [period, setPeriod] = useState<"week" | "all">("week");
  const [data, setData] = useState<Week | All | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Week["lastWeek"] | null>(null);

  useEffect(() => {
    setData(null); setError("");
    api<Week | All>(`/leaderboard?track=${track}&period=${period}`)
      .then((d) => {
        setData(d);
        // show last week's result once per track
        if (d.period === "week" && d.lastWeek) {
          const key = `${LAST_KEY}.${track}`;
          if (localStorage.getItem(key) !== d.lastWeek.weekStart) { setResult(d.lastWeek); localStorage.setItem(key, d.lastWeek.weekStart); }
        }
      })
      .catch(() => setError("Gagal memuat leaderboard."));
  }, [track, period]);

  const week = data?.period === "week" ? data : null;
  const entries = data?.entries ?? [];
  const n = entries.length;
  const lastTier = TIERS.length - 1;
  const showUp = week && week.tier < lastTier;
  const showDown = week && week.tier > 0 && n >= 5;

  return (
    <div className="setup rise">
      <div className="seg" role="group" aria-label="Jalur">
        {TRACKS.map((t) => <button key={t.id} aria-pressed={track === t.id} onClick={() => setTrack(t.id)}><span className="han">{t.zh}</span> {t.label}</button>)}
      </div>
      <div className="seg" role="group" aria-label="Periode">
        <button aria-pressed={period === "week"} onClick={() => setPeriod("week")}>Minggu ini</button>
        <button aria-pressed={period === "all"} onClick={() => setPeriod("all")}>Sepanjang waktu</button>
      </div>

      {week && (
        <>
          <div className="lb-ladder" aria-label="Tier liga">
            {TIERS.map((t, i) => (
              <a key={t.id} href="#semua-tier" className={`lb-step ${i === week.tier ? "current" : i < week.tier ? "past" : ""}`} title={`${t.name.id} — lihat semua tier`}>
                <TierBadge tier={i} size={i === week.tier ? 64 : 34} />
              </a>
            ))}
          </div>
          <h1 className="setup-title">Liga {tierName(week.tier)}</h1>
          <p className="mode-note">
            {week.tier === lastTier ? "Liga tertinggi — pertahankan posisimu." : `${week.promoteTop} teratas naik ke ${tierName(week.tier + 1)}.`}
            {" "}Berakhir {left(week.endsAt)} (Senin 00.00).
          </p>
        </>
      )}
      {data?.period === "all" && <h1 className="setup-title">Total XP</h1>}

      {!data && <p className="deck-info">{error || "Memuat…"}</p>}
      {data && n === 0 && <p className="deck-info">Belum ada pemain.</p>}
      {data && n > 0 && (
        <ol className="lb-list">
          {entries.flatMap((e, i) => [
            <Row key={e.rank} e={e} />,
            ...(showUp && i === Math.min(week!.promoteTop, n) - 1 && i < n - 1 ? [<li key="up" className="lb-zone up" aria-hidden="true">▲ ZONA NAIK</li>] : []),
            ...(showDown && i === n - week!.demoteBottom - 1 ? [<li key="down" className="lb-zone down" aria-hidden="true">▼ ZONA TURUN</li>] : []),
          ])}
        </ol>
      )}
      {week && <TierList week={week} track={track} />}
      {week && <p className="deck-info">XP minggu ini dari {TRACKS.find((t) => t.id === track)!.label} + bonus target harian. Pemain dengan 0 XP tidak naik atau turun.</p>}

      {result && (
        <div className="rd-modal" role="dialog" aria-modal="true" aria-label="Hasil minggu lalu" onClick={() => setResult(null)}>
          <div className="rd-modal-box lb-result" onClick={(e) => e.stopPropagation()}>
            <TierBadge tier={result.to} size={96} />
            <h2>Minggu lalu: #{result.rank} dari {result.of}</h2>
            <p>{result.to > result.from ? `Naik ke ${tierName(result.to)}!` : result.to < result.from ? `Turun ke ${tierName(result.to)}.` : `Tetap di ${tierName(result.to)}.`} {result.xp} XP.</p>
            {result.rank <= 3 && result.xp > 0 && <p className="lb-medal-line"><Medal size={18} strokeWidth={2.4} /> Dapat medali 3 besar.</p>}
            <button className="big-pill dark" onClick={() => setResult(null)}>Lanjut</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <MeProvider>
      <main className="page">
        <div className="grid-bg" />
        <Header />
        <Board />
      </main>
    </MeProvider>
  );
}
