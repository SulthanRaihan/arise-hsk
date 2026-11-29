"use client";
import { BookOpen, Flame, Target, Zap } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORY_INFO, WRITING_INFO, type ReadingCategory, type WritingCategory } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { api } from "@/lib/api";

type Day = { date: string; flashcard: number; reading: number; writing: number; bonus: number; total: number };
type Stats = {
  streak: number; streakBest: number; xpTotal: number; xpWeek: number; days: Day[];
  words: { total: number; known: number; learning: number; mature: number };
  due: { date: string; cards: number }[];
  reading: { category: ReadingCategory; items: number; accuracy: number | null }[];
  writing: { category: WritingCategory; graded: number; avg: number | null }[];
};

const DAY = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const dow = (d: string) => DAY[new Date(`${d}T12:00:00Z`).getUTCDay()]!;
const dm = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** vertical bars, one series; hovering a bar shows its tooltip (rows given by the caller) */
function Bars({ values, labels, tip, height = 120, every = 1, label }: {
  values: number[]; labels: string[]; tip: (i: number) => React.ReactNode; height?: number; every?: number; label: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...values);
  return (
    <div className="st-bars" style={{ ["--h" as string]: `${height}px` }} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
      {values.map((v, i) => (
        <div key={i} className={`st-col ${hover === i ? "on" : ""}`} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
          <div className="st-bar-wrap"><div className={`st-bar ${v === 0 ? "zero" : ""}`} style={{ height: `${(v / max) * 100}%` }} /></div>
          <span className="st-x">{i % every === 0 || i === values.length - 1 ? labels[i] : ""}</span>
          {hover === i && <div className="st-tip">{tip(i)}</div>}
        </div>
      ))}
    </div>
  );
}

function HBar({ label, value, max, text }: { label: string; value: number | null; max: number; text: string }) {
  return (
    <div className="st-hrow">
      <span className="st-hlabel">{label}</span>
      <span className="st-htrack"><i style={{ width: `${value == null ? 0 : (value / max) * 100}%` }} /></span>
      <b className="st-hval">{text}</b>
    </div>
  );
}

function StatsView() {
  const [s, setS] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Stats>("/stats").then(setS).catch(() => setError("Gagal memuat statistik.")); }, []);
  if (!s) return <div className="center"><p className="deck-info">{error || "Memuat…"}</p></div>;

  const w = s.words;
  const fresh = Math.max(0, w.total - w.known - w.learning);
  const readItems = s.reading.reduce((a, r) => a + r.items, 0);
  const readAcc = readItems ? s.reading.reduce((a, r) => a + (r.accuracy ?? 0) * r.items, 0) / readItems : null;
  const active = s.days.filter((d) => d.total > 0).length;

  return (
    <div className="setup rise stats">
      <h1 className="setup-title">Statistik <span className="han">统计</span></h1>

      <div className="st-tiles">
        <div className="st-tile"><Flame size={20} strokeWidth={2.4} /><b>{s.streak}</b><span>Streak (terbaik {s.streakBest})</span></div>
        <div className="st-tile"><Zap size={20} strokeWidth={2.4} /><b>{s.xpWeek}</b><span>XP minggu ini · total {s.xpTotal}</span></div>
        <div className="st-tile"><BookOpen size={20} strokeWidth={2.4} /><b>{w.known}<small>/{w.total}</small></b><span>Kata HSK 4 dikenal</span></div>
        <div className="st-tile"><Target size={20} strokeWidth={2.4} /><b>{readAcc == null ? "–" : `${Math.round(readAcc * 100)}%`}</b><span>Akurasi Reading ({readItems} nomor)</span></div>
      </div>

      <section className="st-card">
        <h2>XP per hari <small>28 hari terakhir · aktif {active} hari</small></h2>
        <Bars values={s.days.map((d) => d.total)} labels={s.days.map((d) => dm(d.date))} every={7} label="XP per hari, 28 hari terakhir"
          tip={(i) => { const d = s.days[i]!; return (<>
            <b>{dow(d.date)} {dm(d.date)} · {d.total} XP</b>
            <span>Flashcard {d.flashcard}</span><span>Reading {d.reading}</span><span>Writing {d.writing}</span>{d.bonus > 0 && <span>Bonus target {d.bonus}</span>}
          </>); }} />
      </section>

      <section className="st-card">
        <h2>Kosakata HSK 4 <small>{w.total} kata</small></h2>
        <div className="st-stack" role="img" aria-label={`${w.mature} hafal kuat, ${w.known - w.mature} dikenal, ${w.learning} sedang dipelajari, ${fresh} belum`}>
          <i className="s3" style={{ flexGrow: w.mature }} title={`Hafal kuat: ${w.mature}`} />
          <i className="s2" style={{ flexGrow: w.known - w.mature }} title={`Dikenal: ${w.known - w.mature}`} />
          <i className="s1" style={{ flexGrow: w.learning }} title={`Dipelajari: ${w.learning}`} />
          <i className="s0" style={{ flexGrow: fresh }} title={`Belum: ${fresh}`} />
        </div>
        <ul className="st-legend">
          <li><i className="s3" /> Hafal kuat (jeda ≥ 21 hari) <b>{w.mature}</b></li>
          <li><i className="s2" /> Dikenal <b>{w.known - w.mature}</b></li>
          <li><i className="s1" /> Sedang dipelajari <b>{w.learning}</b></li>
          <li><i className="s0" /> Belum <b>{fresh}</b></li>
        </ul>
      </section>

      <section className="st-card">
        <h2>Kartu jatuh tempo <small>7 hari ke depan</small></h2>
        <Bars values={s.due.map((d) => d.cards)} labels={s.due.map((d, i) => (i === 0 ? "Hari ini" : dow(d.date)))} height={90} label="Kartu jatuh tempo 7 hari ke depan"
          tip={(i) => <b>{s.due[i]!.cards} kartu · {dm(s.due[i]!.date)}</b>} />
        <Link className="pill" href="/flashcards">Latih sekarang</Link>
      </section>

      <section className="st-card">
        <h2>Reading <small>akurasi per tipe soal</small></h2>
        {s.reading.map((r) => (
          <HBar key={r.category} label={CATEGORY_INFO[r.category].title} value={r.accuracy} max={1}
            text={r.accuracy == null ? "belum ada" : `${Math.round(r.accuracy * 100)}% · ${r.items} nomor`} />
        ))}
      </section>

      <section className="st-card">
        <h2>Writing <small>rata-rata skor</small></h2>
        {s.writing.map((r) => (
          <HBar key={r.category} label={WRITING_INFO[r.category].title} value={r.avg} max={100}
            text={r.avg == null ? "belum ada" : `${Math.round(r.avg)} · ${r.graded}×`} />
        ))}
      </section>
    </div>
  );
}

export default function Page() {
  return <MeProvider><main className="page"><div className="grid-bg" /><Header /><StatsView /></main></MeProvider>;
}
