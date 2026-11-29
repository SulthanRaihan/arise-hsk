"use client";
import { ArrowRight, CheckCircle2, Clock, XCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { hanCount, isListening, type PicturePayload, type ReadingCategory, type VocabSetPayload } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider, useMe } from "@/components/Me";
import { Question } from "@/components/reading/Question";
import { api, type Letter } from "@/lib/api";
import { stopSpeaking } from "@/lib/tts";

type Section = "listening" | "reading" | "writing";
type Item = { section: Section; questionId: string; category: string; from: number; to: number; payload: unknown };
type Sub = { id: string; questionId: string; status: "queued" | "graded" | "failed"; score: number | null };
type Result = {
  listening: { correct: number; total: number }; reading: { correct: number; total: number };
  pending: boolean; submissions: Sub[];
  scores: { listening: number; reading: number; writing: number; total: number; pass: boolean };
};
type Mock = { id: string; createdAt: string; finishedAt: string | null; minutes: Record<Section, number>; items: Item[]; result: Result | null };

const SECTIONS: { id: Section; title: string; zh: string }[] = [
  { id: "listening", title: "Listening", zh: "听力" }, { id: "reading", title: "Reading", zh: "阅读" }, { id: "writing", title: "Writing", zh: "书写" },
];
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/* ---------------- taking the test ---------------- */
type Saved = { section: number; endsAt: number; answers: Record<string, (Letter | null)[]>; writing: Record<string, string> };

function Runner({ mock, onDone }: { mock: Mock; onDone: (m: Mock) => void }) {
  const KEY = `arise.mock.${mock.id}`;
  // resume after a reload: read the saved state when the runner is created (it only renders in the browser)
  const [state, setState] = useState<Saved>(() => {
    try { const saved = JSON.parse(localStorage.getItem(KEY) ?? "null"); if (saved) return saved as Saved; } catch { /* ignore */ }
    return { section: 0, endsAt: Date.now() + mock.minutes.listening * 60_000, answers: {}, writing: {} };
  });
  const [active, setActive] = useState<Record<string, number>>({});
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [KEY, state]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);

  const sec = SECTIONS[state.section]!;
  const items = mock.items.filter((i) => i.section === sec.id);
  const left = state.endsAt - now;

  const submit = useCallback(async () => {
    if (busy) return;
    setBusy(true); setError(""); stopSpeaking();
    try {
      const done = await api<Mock>(`/mock/${mock.id}/submit`, { method: "POST", json: { answers: state.answers, writing: state.writing } });
      localStorage.removeItem(KEY);
      onDone(done);
    } catch { setError("Gagal mengirim. Periksa koneksi lalu coba lagi — jawabanmu tetap tersimpan."); setBusy(false); }
  }, [busy, mock.id, state.answers, state.writing, KEY, onDone]);

  const nextSection = useCallback(() => {
    stopSpeaking();
    if (state.section >= SECTIONS.length - 1) { void submit(); return; }
    const n = state.section + 1;
    setState((s) => ({ ...s, section: n, endsAt: Date.now() + mock.minutes[SECTIONS[n]!.id] * 60_000 }));
    window.scrollTo({ top: 0 });
  }, [state.section, submit, mock.minutes]);

  // time is up: move on (or hand in at the end)
  useEffect(() => { if (left <= 0 && !busy) nextSection(); }, [left, busy, nextSection]);

  const answeredIn = (s: Section) => mock.items.filter((i) => i.section === s).reduce((a, i) => {
    if (s === "writing") return a + ((state.writing[i.questionId] ?? "").trim() ? 1 : 0);
    return a + (state.answers[i.questionId] ?? []).filter(Boolean).length;
  }, 0);
  const totalIn = (s: Section) => mock.items.filter((i) => i.section === s).reduce((a, i) => a + i.to - i.from + 1, 0);

  const pick = (it: Item, letter: Letter, at?: number) => {
    const n = it.to - it.from + 1;
    const cur = [...(state.answers[it.questionId] ?? Array(n).fill(null))] as (Letter | null)[];
    const i = at ?? active[it.questionId] ?? 0;
    const gap = it.category === "reading_p1_sentence" || it.category === "reading_p1_dialog" || it.category === "reading_p3";
    if (gap) { const j = cur.indexOf(letter); if (j >= 0 && j !== i) cur[j] = null; }
    cur[i] = letter;
    setState((s) => ({ ...s, answers: { ...s.answers, [it.questionId]: cur } }));
    const after = cur.findIndex((a, k) => a === null && k > i);
    setActive((a) => ({ ...a, [it.questionId]: after >= 0 ? after : i }));
  };

  return (
    <div className="rd-wrap mk-run">
      <div className="mk-bar">
        <div className="mk-steps">
          {SECTIONS.map((s, k) => (
            <span key={s.id} className={`mk-step ${k === state.section ? "on" : k < state.section ? "done" : ""}`}>
              {s.zh} <small>{answeredIn(s.id)}/{totalIn(s.id)}</small>
            </span>
          ))}
        </div>
        <span className={`mk-timer ${left < 60_000 ? "low" : ""}`}><Clock size={16} strokeWidth={2.6} /> {mmss(left)}</span>
      </div>

      <h2 className="mk-title">{sec.title} <span className="han">{sec.zh}</span></h2>
      {sec.id === "listening" && <p className="rd-notice">Tekan tombol putar di tiap soal. Di ujian asli setiap rekaman diputar 2×.</p>}

      {items.map((it) => (
        <div key={it.questionId} className="rd-card mk-item">
          <div className="mk-no">{it.from === it.to ? it.from : `${it.from}–${it.to}`}</div>
          {it.section === "writing" ? (
            <WritingItem it={it} value={state.writing[it.questionId] ?? ""} onChange={(v) => setState((s) => ({ ...s, writing: { ...s.writing, [it.questionId]: v } }))} />
          ) : (
            <Question category={it.category as ReadingCategory} payload={it.payload} autoPlay={false}
              answers={state.answers[it.questionId] ?? Array(it.to - it.from + 1).fill(null)}
              active={active[it.questionId] ?? 0} onActive={(i) => setActive((a) => ({ ...a, [it.questionId]: i }))}
              onPick={(l, at) => pick(it, l, at)} result={null} />
          )}
        </div>
      ))}

      <div className="rd-actions">
        <button className="big-pill dark sticker" disabled={busy} style={{ ["--shadow" as string]: "var(--blue)" }}
          onClick={() => { if (confirm(state.section < 2 ? `Selesai ${sec.title}? Kamu tidak bisa kembali ke bagian ini.` : "Kumpulkan ujian sekarang?")) nextSection(); }}>
          {state.section < 2 ? <>Bagian berikutnya <ArrowRight size={18} strokeWidth={2.6} /></> : busy ? "Mengirim…" : "Kumpulkan ujian"}
        </button>
      </div>
      <p className="err" role="alert">{error}</p>
    </div>
  );
}

function WritingItem({ it, value, onChange }: { it: Item; value: string; onChange: (v: string) => void }) {
  const n = hanCount(value);
  if (it.category === "writing_picture") {
    const p = it.payload as PicturePayload;
    return (
      <>
        <figure className="wr-photo" style={{ background: p.image.color ?? "#eee" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={p.image.url} alt={p.image.alt} />
          <figcaption>Foto oleh <a href={p.image.authorUrl} target="_blank" rel="noreferrer">{p.image.author}</a> di <a href={p.image.photoUrl} target="_blank" rel="noreferrer">Unsplash</a></figcaption>
        </figure>
        <p className="rd-instr">看图，用词造句。Kata: <b className="han">{p.word.hanzi}</b></p>
        <textarea className="wr-input han" rows={2} lang="zh-CN" value={value} onChange={(e) => onChange(e.target.value)} placeholder={`用“${p.word.hanzi}”写一个句子……`} />
      </>
    );
  }
  const p = it.payload as VocabSetPayload;
  return (
    <>
      <p className="rd-instr">写短文：请写一篇不少于 80 字的短文。</p>
      <div className="wr-topic"><b className="han">{p.topic.zh}</b><span>{p.topic.id}</span></div>
      <textarea className="wr-input han" rows={7} lang="zh-CN" value={value} onChange={(e) => onChange(e.target.value)} placeholder="写一段话……" />
      <div className="wr-meta"><span>{n} karakter / min. 80</span></div>
    </>
  );
}

/* ---------------- the result ---------------- */
function ResultView({ mock }: { mock: Mock }) {
  const r = mock.result!;
  const s = r.scores;
  const writingItems = mock.items.filter((i) => i.section === "writing");
  return (
    <div className="setup rise">
      <div className={`mk-verdict ${s.pass ? "ok" : "bad"}`}>
        {s.pass ? <CheckCircle2 size={28} strokeWidth={2.6} /> : <XCircle size={28} strokeWidth={2.6} />}
        <b>{s.pass ? "LULUS" : "BELUM LULUS"}</b>
        <span className="mk-total">{s.total}<small>/300</small></span>
      </div>
      {r.pending && <p className="rd-notice">Writing masih dinilai — skor Writing dan total akan bertambah sebentar lagi.</p>}
      <div className="st-tiles mk-scores">
        <div className="st-tile"><b>{s.listening}</b><span>听力 Listening · {r.listening.correct}/{r.listening.total} benar</span></div>
        <div className="st-tile"><b>{s.reading}</b><span>阅读 Reading · {r.reading.correct}/{r.reading.total} benar</span></div>
        <div className="st-tile"><b>{r.pending ? "…" : s.writing}</b><span>书写 Writing · 5 kalimat 60% + karangan 40%</span></div>
        <div className="st-tile"><b>180</b><span>Batas lulus</span></div>
      </div>
      <section className="st-card">
        <h2>Bahas soal</h2>
        <div className="mk-review">
          {mock.items.filter((i) => i.section !== "writing").map((it) => (
            <Link key={it.questionId} href={`/history/reading/${it.questionId}`} className="mk-chip">
              {it.from === it.to ? it.from : `${it.from}–${it.to}`} <small>{isListening(it.category) ? "听" : "阅"}</small>
            </Link>
          ))}
          {writingItems.map((it) => {
            const sub = r.submissions.find((x) => x.questionId === it.questionId);
            return sub ? (
              <Link key={it.questionId} href={`/history/writing/${sub.id}`} className={`mk-chip ${sub.status === "queued" ? "wait" : ""}`}>
                {it.from} <small>{sub.status === "queued" ? "…" : sub.score ?? "–"}</small>
              </Link>
            ) : null;
          })}
        </div>
      </section>
      <div className="stats-row">
        <Link className="big-pill dark sticker" href="/mock" style={{ ["--shadow" as string]: "var(--blue)" }}>Ujian lagi</Link>
        <Link className="pill" href="/stats">Statistik</Link>
      </div>
    </div>
  );
}

function MockPage() {
  const { id } = useParams<{ id: string }>();
  const { refresh } = useMe();
  const [mock, setMock] = useState<Mock | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<Mock>(`/mock/${id}`).then(setMock).catch(() => setError("Ujian tidak ditemukan.")), [id]);
  useEffect(() => { void load(); }, [load]);
  // poll while writing is being graded
  useEffect(() => {
    if (!mock?.result?.pending) return;
    const t = setTimeout(() => { void load(); }, 4000);
    return () => clearTimeout(t);
  }, [mock, load]);
  const onDone = useMemo(() => (m: Mock) => { setMock(m); void refresh(); window.scrollTo({ top: 0 }); }, [refresh]);

  if (!mock) return <div className="center"><p className="deck-info">{error || "Memuat ujian…"}</p></div>;
  return mock.finishedAt && mock.result ? <ResultView mock={mock} /> : <Runner mock={mock} onDone={onDone} />;
}

export default function Page() {
  return <MeProvider><main className="page"><div className="grid-bg" /><Header /><MockPage /></main></MeProvider>;
}
