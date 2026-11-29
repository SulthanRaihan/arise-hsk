"use client";
import { Flag, ArrowLeft, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CATEGORY_INFO, READING_CATEGORIES, type ReadingCategory } from "@arise/shared";
import { useHotkeys } from "@/components/flash/shared";
import { miss, success } from "@/lib/fx";
import { Header } from "@/components/Header";
import { MeProvider, useMe } from "@/components/Me";
import { isGap, Question } from "@/components/reading/Question";
import { api, type AnswerResult, type Letter, type NextQuestionResponse } from "@/lib/api";

const REASONS = [
  { value: "wrong_answer", label: "Kunci jawaban salah" },
  { value: "ambiguous", label: "Ambigu / lebih dari satu jawaban" },
  { value: "out_of_level", label: "Kata di luar level HSK 4" },
  { value: "other", label: "Lainnya" },
] as const;

const NOTICE: Record<string, string> = {
  quota_done: "Kuota 10 soal baru hari ini sudah tercapai — sekarang kebanyakan ulangan (sesekali soal baru).",
  bank_empty: "Soal baru untuk tipe ini sudah habis, jadi sekarang ulangan. Bank soal akan diisi lagi.",
};

function Report({ id, onClose }: { id: string; onClose: (msg?: string) => void }) {
  const [reason, setReason] = useState<(typeof REASONS)[number]["value"]>("wrong_answer");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api<{ reported: boolean; flagged: boolean }>(`/questions/${id}/report`, { method: "POST", json: { reason, note: note.trim() || undefined } });
      onClose(!r.reported ? "Kamu sudah pernah melaporkan soal ini." : r.flagged ? "Terima kasih! Soal ini ditarik dari bank untuk dicek." : "Terima kasih, laporan tersimpan.");
    } catch { onClose("Laporan gagal terkirim. Coba lagi."); }
  };
  return (
    <div className="rd-modal" role="dialog" aria-modal="true" aria-label="Laporkan soal" onClick={() => onClose()}>
      <div className="rd-modal-box" onClick={(e) => e.stopPropagation()}>
        <h2>Laporkan soal</h2>
        {REASONS.map((r) => (
          <label key={r.value} className="rd-radio">
            <input type="radio" name="reason" checked={reason === r.value} onChange={() => setReason(r.value)} /> {r.label}
          </label>
        ))}
        <textarea placeholder="Catatan (opsional): nomor berapa, kenapa…" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        <div className="stats-row">
          <button className="pill" onClick={() => onClose()}>Batal</button>
          <button className="pill dark" disabled={busy} onClick={send}>Kirim laporan</button>
        </div>
      </div>
    </div>
  );
}

function Session({ category }: { category: ReadingCategory }) {
  const router = useRouter();
  const { patch } = useMe();
  const info = CATEGORY_INFO[category];
  const [data, setData] = useState<NextQuestionResponse | null>(null);
  const [answers, setAnswers] = useState<(Letter | null)[]>([]);
  const [active, setActive] = useState(0);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [pop, setPop] = useState<string | null>(null);
  const [stats, setStats] = useState({ done: 0, correct: 0, total: 0 });
  const topRef = useRef<HTMLDivElement>(null);

  const showToast = (t: string) => { setToast(t); setTimeout(() => setToast(null), 3200); };

  // "Kerjakan lagi" from the history opens that question first (?q=<id>), then practice continues as usual
  const retry = useRef(useSearchParams().get("q"));

  const load = useCallback(async (exclude?: string) => {
    setError(""); setBusy(true);
    try {
      const q = new URLSearchParams({ category });
      if (exclude) q.set("exclude", exclude);
      // read the id before any await: React may run this twice at mount, and both runs must agree
      const want = retry.current;
      const [res, again] = await Promise.all([
        api<NextQuestionResponse>(`/questions/next?${q}`),
        want ? api<Omit<NonNullable<NextQuestionResponse["question"]>, "mode">>(`/questions/${want}`).catch(() => null) : null,
      ]);
      if (want) {
        retry.current = null;
        router.replace(`/reading/${category}`);
        if (again && again.category === category) { res.question = { ...again, mode: again.lastResult ? "review" : "new" }; res.notice = null; }
      }
      setData(res);
      setAnswers(Array(res.question?.itemCount ?? 0).fill(null));
      setActive(0); setResult(null);
      topRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    } catch { setError("Gagal memuat soal. Periksa koneksi lalu coba lagi."); }
    setBusy(false);
  }, [category, router]);

  useEffect(() => { void load(); }, [load]);

  const q = data?.question ?? null;
  const gap = isGap(category);
  const options = q ? ((q.payload as { options?: { key: Letter }[]; questions?: { options: { key: Letter }[] }[] }).options
    ?? (q.payload as { questions: { options: { key: Letter }[] }[] }).questions[active]?.options ?? []) : [];

  const pick = (letter: Letter, at = active) => {
    if (!q || result) return;
    const next = [...answers];
    if (gap) { const j = next.indexOf(letter); if (j >= 0 && j !== at) next[j] = null; } // each word/sentence is used once
    next[at] = letter;
    setAnswers(next);
    const after = next.findIndex((a, k) => a === null && k > at);
    const anyEmpty = next.indexOf(null);
    setActive(after >= 0 ? after : anyEmpty >= 0 ? anyEmpty : at);
  };

  const complete = answers.length > 0 && answers.every(Boolean);
  const submit = async () => {
    if (!q || !complete || busy || result) return;
    setBusy(true);
    try {
      const r = await api<AnswerResult>(`/questions/${q.id}/answer`, { method: "POST", json: { answers } });
      setResult(r);
      setData((d) => (d ? { ...d, quota: r.quota } : d));
      // the card reacts: all right → slash + ズザッ, any wrong → a wobble
      requestAnimationFrame(() => { const card = document.querySelector(".rd-card"); if (card) (r.correct === r.total ? success : miss)(card); });
      setStats((s) => ({ done: s.done + 1, correct: s.correct + r.correct, total: s.total + r.total }));
      patch({ xpToday: r.xp.xpToday, streakCurrent: r.xp.streak, xpTotal: r.xp.xpTotal });
      const gained = r.xp.gained + r.xp.bonus;
      if (gained > 0) { setPop(`+${gained} XP`); setTimeout(() => setPop(null), 1000); }
      if (r.xp.bonus) showToast(`Target harian tercapai! +${r.xp.bonus} XP bonus`);
      else if (!r.firstAttempt && gained === 0 && r.correct > 0) showToast("Soal ini sudah dikerjakan hari ini — tidak dapat XP lagi.");
    } catch { setError("Jawaban gagal terkirim. Coba lagi."); }
    setBusy(false);
  };

  useHotkeys((e) => {
    if (report) return;
    const k = e.key;
    if (k === "Escape") { router.push("/reading"); return; }
    if (!q) return;
    if (k === "Enter") { e.preventDefault(); if (result) void load(q.id); else void submit(); return; }
    if (result) return;
    const up = k.toUpperCase();
    if (/^[A-F]$/.test(up) && options.some((o) => o.key === up)) { pick(up as Letter); return; }
    if (k === "ArrowDown" || k === "ArrowRight") { e.preventDefault(); setActive((a) => Math.min(answers.length - 1, a + 1)); }
    if (k === "ArrowUp" || k === "ArrowLeft") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (k === "Backspace" || k === "Delete") setAnswers((prev) => prev.map((a, i) => (i === active ? null : a)));
  });

  const quota = data?.quota;
  return (
    <div className="rd-wrap" ref={topRef}>
      <div className="rd-top">
        <Link href="/reading" className="circle-btn sticker" aria-label="Kembali (Esc)" title="Kembali (Esc)"><ArrowLeft size={22} strokeWidth={2.6} /></Link>
        <div className="rd-title">
          <b>{info.title} <span className="han">{info.zh}</span></b>
          <small>Soal {info.numbers} · {info.about}</small>
        </div>
        {quota && (
          <div className="rd-quota" title="Soal baru hari ini (dihitung per nomor)">
            <span>Baru hari ini {Math.min(quota.used, quota.limit)}/{quota.limit}</span>
            <i><em style={{ width: `${Math.min(100, (quota.used / quota.limit) * 100)}%` }} /></i>
          </div>
        )}
      </div>

      {data?.notice && NOTICE[data.notice] && <p className="rd-notice">{NOTICE[data.notice]}</p>}

      {!data && <p className="deck-info">{error || "Memuat soal…"}</p>}
      {data && !q && (
        <div className="center rise">
          <div className="done-stamp">KOSONG</div>
          <p className="deck-info">Belum ada soal untuk tipe ini. Bank soal akan diisi admin.</p>
          <Link className="big-pill sticker" href="/reading">Pilih tipe lain</Link>
        </div>
      )}

      {q && (
        <div className="rd-card" key={q.id}>
          <div className="rd-badges">
            <span className={`badge ${q.mode === "new" ? "st-new" : "st-learning"}`}>{q.mode === "new" ? "BARU" : "ULANGAN"}</span>
            {q.lastResult && <span className="badge lvl">terakhir {q.lastResult.correct}/{q.lastResult.total}</span>}
            {result && <span className={`badge ${result.correct === result.total ? "st-review" : "st-weak"}`}>{result.correct}/{result.total} benar</span>}
          </div>
          <Question category={category} payload={q.payload} answers={answers} active={active}
            onActive={setActive} onPick={pick} result={result} />
        </div>
      )}

      {q && (
        <div className="rd-actions">
          {!result ? (
            <button className="big-pill dark sticker" disabled={!complete || busy} onClick={submit} style={{ ["--shadow" as string]: "var(--blue)" }}>
              {complete ? "Periksa jawaban" : `Isi semua (${answers.filter(Boolean).length}/${answers.length})`}
            </button>
          ) : (
            <button className="big-pill dark sticker" disabled={busy} onClick={() => load(q.id)} style={{ ["--shadow" as string]: "var(--blue)" }}>Soal berikutnya →</button>
          )}
          <button className="pill" onClick={() => setReport(true)}><Flag size={16} strokeWidth={2.4} /> Laporkan soal</button>
        </div>
      )}
      <p className="err" role="alert">{data ? error : ""}</p>
      {stats.done > 0 && <p className="deck-info">Sesi ini: {stats.done} soal · {stats.correct}/{stats.total} nomor benar</p>}
      <p className="keys">
        {gap ? <span><kbd>A–F</kbd> isi kosong</span> : <span><kbd>A–D</kbd> pilih</span>}
        <span><kbd>↑ ↓</kbd> pindah nomor</span><span><kbd>⌫</kbd> hapus</span>
        <span><kbd>Enter</kbd> periksa / berikutnya</span><span><kbd>Esc</kbd> kembali</span>
      </p>

      {report && q && <Report id={q.id} onClose={(msg) => { setReport(false); if (msg) showToast(msg); }} />}
      {pop && <div className="xp-pop">{pop}</div>}
      {toast && <div className="toast" role="status"><Sparkles size={18} strokeWidth={2.4} /> {toast}</div>}
    </div>
  );
}

function Page() {
  const params = useParams<{ category: string }>();
  const category = params.category as ReadingCategory;
  const valid = (READING_CATEGORIES as readonly string[]).includes(category);
  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      {valid ? <Session category={category} /> : <div className="center"><p>Tipe soal tidak dikenal.</p><Link className="pill" href="/reading">Kembali</Link></div>}
    </main>
  );
}

export default function ReadingCategoryPage() {
  return <MeProvider><Page /></MeProvider>;
}
