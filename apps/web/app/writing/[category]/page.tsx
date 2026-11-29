"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ERROR_LABEL, instantCheck, type PicturePayload, type VocabSetPayload, WRITING_CATEGORIES, WRITING_INFO, type WritingCategory,
} from "@arise/shared";
import { useHotkeys } from "@/components/flash/shared";
import { Header } from "@/components/Header";
import { MeProvider, useMe } from "@/components/Me";
import { miss, success } from "@/lib/fx";
import { api, ApiError, type WritingFeedback, type WritingNext, type WritingSubmission } from "@/lib/api";

const GRADER_NOTE: Record<WritingNext["grader"], string> = {
  "claude-cli": "Dinilai Claude (akun pemilik).",
  ollama: "Dinilai model AI lokal (Qwen) — bisa butuh 10–60 detik.",
  none: "Penilaian AI belum aktif untuk akunmu: kamu tetap dapat cek instan dan contoh jawaban.",
};
const VERDICT = {
  correct: { cls: "ok", label: "Benar!" },
  almost: { cls: "almost", label: "Hampir benar" },
  wrong: { cls: "bad", label: "Masih salah" },
} as const;
const FAIL: Record<string, string> = {
  no_grader: "Penilaian AI belum aktif untuk akunmu. Bandingkan dengan contoh jawaban di bawah.",
  grader_error: "Penilai AI sedang bermasalah. Jawabanmu tersimpan; coba kirim lagi nanti.",
  queue_down: "Antrian penilaian sedang mati. Coba lagi nanti.",
  timeout: "Penilaian terlalu lama. Coba kirim lagi nanti.",
};

/** the student's text with every quoted mistake highlighted */
function Highlighted({ text, wrongs }: { text: string; wrongs: string[] }) {
  const ws = [...new Set(wrongs.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!ws.length) return <span>{text}</span>;
  const re = new RegExp(`(${ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return <>{text.split(re).map((part, i) => (ws.includes(part) ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>))}</>;
}

function Result({ sub, category }: { sub: WritingSubmission; category: WritingCategory }) {
  const fb: WritingFeedback = sub.feedback ?? {};
  const [showSample, setShowSample] = useState(false);
  if (sub.status === "failed") {
    const s = fb.sample;
    return (
      <div className="wr-result">
        <div className="wr-banner none"><b>Belum dinilai</b><span>{FAIL[fb.reason ?? "grader_error"]}</span></div>
        {!!fb.missing?.length && <p className="wr-missing">Kata belum dipakai: <span className="han">{fb.missing.join("、")}</span></p>}
        {s && <div className="wr-sample"><b>Contoh jawaban</b><p className="han">{s.sample}</p><p className="muted">{s.samplePinyin}</p><p>{s.sampleTranslation}</p></div>}
      </div>
    );
  }
  const v = VERDICT[fb.verdict ?? "wrong"];
  const errors = fb.errors ?? [];
  return (
    <div className="wr-result">
      <div className={`wr-banner ${v.cls}`}>
        <b>{v.label}</b>
        <span className="wr-score">{sub.score}<small>/100</small></span>
        {fb.xp && fb.xp.gained > 0 && <span className="wr-xp">+{fb.xp.gained} XP</span>}
      </div>
      <div className="wr-block">
        <small>Jawabanmu</small>
        <p className="han wr-text"><Highlighted text={sub.answerText} wrongs={errors.map((e) => e.wrong)} /></p>
      </div>
      {fb.corrected && fb.corrected !== sub.answerText && (
        <div className="wr-block fix">
          <small>Perbaikan</small>
          <p className="han wr-text">{fb.corrected}</p>
          {fb.correctedPinyin && <p className="muted">{fb.correctedPinyin}</p>}
        </div>
      )}
      {errors.length > 0 && (
        <ul className="wr-errors">
          {errors.map((e, i) => (
            <li key={i}>
              <span className="wr-tag">{ERROR_LABEL[e.type]}</span>
              <span className="han"><s>{e.wrong}</s> → <b>{e.right}</b></span>
              <span className="wr-note">{e.note}</span>
            </li>
          ))}
        </ul>
      )}
      {category === "writing_vocab_set" && fb.aspects && (
        <div className="wr-aspects">
          {([["content", "Isi & topik"], ["grammar", "Tata bahasa"], ["vocabulary", "Kosakata target"], ["fluency", "Kelancaran"]] as const).map(([k, label]) => (
            <div key={k}><span>{label}</span><i><em style={{ width: `${(fb.aspects![k] / 25) * 100}%` }} /></i><b>{fb.aspects![k]}/25</b></div>
          ))}
        </div>
      )}
      {(!!fb.missing?.length || !!fb.misusedWords?.length) && (
        <p className="wr-missing">
          {!!fb.missing?.length && <>Belum dipakai: <span className="han">{fb.missing.join("、")}</span>. </>}
          {!!fb.misusedWords?.length && <>Salah pakai: <span className="han">{fb.misusedWords.join("、")}</span>.</>}
        </p>
      )}
      {fb.tip && <p className="fc-note"><b>Tips:</b> {fb.tip}</p>}
      {fb.sample && (
        showSample
          ? <div className="wr-sample"><b>Contoh jawaban</b><p className="han">{fb.sample}</p><p className="muted">{fb.samplePinyin}</p><p>{fb.sampleTranslation}</p></div>
          : <button className="pill" onClick={() => setShowSample(true)}>Lihat contoh jawaban</button>
      )}
    </div>
  );
}

function Session({ category }: { category: WritingCategory }) {
  const router = useRouter();
  const { patch } = useMe();
  const info = WRITING_INFO[category];
  const [next, setNext] = useState<WritingNext | null>(null);
  const [text, setText] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [sub, setSub] = useState<WritingSubmission | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pop, setPop] = useState<string | null>(null);
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async (opts: { fresh?: boolean; exclude?: string } = {}) => {
    if (poll.current) clearTimeout(poll.current);
    setError(""); setProblems([]); setSub(null); setText("");
    try {
      const q = new URLSearchParams({ category });
      if (opts.fresh) q.set("fresh", "1");
      if (opts.exclude) q.set("exclude", opts.exclude);
      setNext(await api<WritingNext>(`/writing/next?${q}`));
    } catch { setError("Gagal memuat tugas. Periksa koneksi lalu coba lagi."); }
  }, [category]);
  useEffect(() => { void load(); return () => { if (poll.current) clearTimeout(poll.current); }; }, [load]);

  const task = next?.task ?? null;
  const payload = task?.payload as (PicturePayload & VocabSetPayload) | undefined;
  const live = task && text.trim() ? instantCheck(category, text, payload!) : null;

  const watch = useCallback((id: string, started = Date.now()) => {
    poll.current = setTimeout(async () => {
      try {
        const s = await api<WritingSubmission>(`/writing/submissions/${id}`);
        setSub(s);
        if (s.status === "graded") requestAnimationFrame(() => { const b = document.querySelector(".wr-banner"); if (b) (s.feedback?.verdict === "correct" ? success : s.feedback?.verdict === "wrong" ? miss : () => {})(b); });
        if (s.status === "queued" && Date.now() - started < 380_000) watch(id, started);
        else if (s.status === "graded" && s.feedback?.xp) {
          const { xp } = s.feedback;
          patch({ xpToday: xp.xpToday, streakCurrent: xp.streak, xpTotal: xp.xpTotal });
          const gained = xp.gained + xp.bonus;
          if (gained) { setPop(`+${gained} XP`); setTimeout(() => setPop(null), 1000); }
        }
      } catch { watch(id, started); }
    }, 1500);
  }, [patch]);

  const submit = async () => {
    if (!task || busy || (sub && sub.status !== "failed")) return;
    const check = instantCheck(category, text, payload!);
    if (!check.ok) { setProblems(check.problems); return; }
    setBusy(true); setProblems([]); setError("");
    try {
      const s = await api<WritingSubmission>("/writing/submissions", { method: "POST", json: { questionId: task.id, text } });
      setSub(s);
      // the first submission of a task counts toward today's quota
      if (!task.done) setNext((n) => (n && n.task ? { ...n, quota: { ...n.quota, used: n.quota.used + 1 }, task: { ...n.task, done: true } } : n));
      if (s.status === "queued") watch(s.id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422) setProblems(["Jawaban belum lolos cek instan. Periksa lagi."]);
      else setError("Gagal mengirim. Coba lagi.");
    }
    setBusy(false);
  };

  useHotkeys((e) => {
    if (e.key === "Escape") router.push("/writing");
    if (e.key === "Enter" && sub && sub.status !== "queued") { e.preventDefault(); void load(category === "writing_vocab_set" ? { fresh: true } : { exclude: task?.id }); }
  });

  const locked = !!sub && sub.status !== "failed";
  return (
    <div className="rd-wrap">
      <div className="rd-top">
        <Link href="/writing" className="circle-btn sticker" aria-label="Kembali (Esc)" title="Kembali (Esc)"><ArrowLeft size={22} strokeWidth={2.6} /></Link>
        <div className="rd-title"><b>{info.title} <span className="han">{info.zh}</span></b><small>Soal {info.numbers} · {info.about}</small></div>
        {next && (
          <div className="rd-quota" title="Tugas baru hari ini">
            <span>Hari ini {Math.min(next.quota.used, next.quota.limit)}/{next.quota.limit}</span>
            <i><em style={{ width: `${Math.min(100, (next.quota.used / next.quota.limit) * 100)}%` }} /></i>
          </div>
        )}
      </div>
      {next && <p className="rd-notice">{GRADER_NOTE[next.grader]}</p>}
      {!next && <p className="deck-info">{error || "Memuat tugas…"}</p>}
      {next && !task && (
        <div className="center rise">
          <div className="done-stamp">KOSONG</div>
          <p className="deck-info">Bank soal gambar masih kosong. Admin perlu mengisinya dengan <code>pnpm bank:pictures</code>.</p>
          <Link className="big-pill sticker" href="/writing">Kembali</Link>
        </div>
      )}

      {task && payload && (
        <div className="rd-card" key={task.id}>
          {category === "writing_picture" ? (
            <>
              <figure className="wr-photo" style={{ background: payload.image.color ?? "#eee" }}>
                {/* Unsplash asks for hotlinked images with photographer credit */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={payload.image.url} alt={payload.image.alt} />
                <figcaption>
                  Foto oleh <a href={payload.image.authorUrl} target="_blank" rel="noreferrer">{payload.image.author}</a> di{" "}
                  <a href={payload.image.photoUrl} target="_blank" rel="noreferrer">Unsplash</a>
                </figcaption>
              </figure>
              <div className="wr-target">
                <span className="han">{payload.word.hanzi}</span>
                <span><b>{payload.word.pinyin}</b><small>{payload.word.meaning}</small></span>
              </div>
              <p className="rd-instr">Tulis satu kalimat tentang foto ini yang memakai kata di atas.</p>
            </>
          ) : (
            <>
              <div className="wr-topic"><small>Topik</small><b className="han">{payload.topic.zh}</b><span>{payload.topic.id}</span></div>
              <p className="rd-instr">Tulis paragraf minimal 80 karakter tentang topik ini yang memakai semua kata berikut.</p>
              <div className="wr-words">
                {payload.words.map((w) => {
                  const used = text.includes(w.hanzi);
                  return <span key={w.id} className={`wr-word ${used ? "used" : ""}`} title={`${w.pinyin} — ${w.meaning}`}><span className="han">{w.hanzi}</span><small>{w.pinyin}</small></span>;
                })}
              </div>
            </>
          )}
          <textarea ref={area} className="wr-input han" value={text} disabled={locked || busy}
            placeholder={category === "writing_picture" ? `用“${payload.word.hanzi}”写一个句子……` : "写一段话……"}
            rows={category === "writing_picture" ? 2 : 6} lang="zh-CN"
            onChange={(e) => { setText(e.target.value); setProblems([]); }}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void submit(); } }} />
          <div className="wr-meta">
            <span>{live?.chars ?? 0} karakter{category === "writing_vocab_set" ? " / min. 80" : ""}</span>
            {category === "writing_vocab_set" && live && live.missing.length > 0 && <span>Belum dipakai: <span className="han">{live.missing.join("、")}</span></span>}
          </div>
          {problems.length > 0 && <ul className="wr-problems">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          {sub?.status === "queued" && <div className="wr-wait"><span className="wr-spin" /> Sedang dinilai…</div>}
          {sub && sub.status !== "queued" && <Result sub={sub} category={category} />}
        </div>
      )}

      {task && (
        <div className="rd-actions">
          {!sub || sub.status === "failed" ? (
            <button className="big-pill dark sticker" disabled={busy || !text.trim()} onClick={submit} style={{ ["--shadow" as string]: "var(--blue)" }}>
              {sub?.status === "failed" ? "Kirim lagi" : "Kirim"} <kbd>⌘↵</kbd>
            </button>
          ) : sub.status === "graded" ? (
            <button className="big-pill dark sticker" onClick={() => load(category === "writing_vocab_set" ? { fresh: true } : { exclude: task.id })} style={{ ["--shadow" as string]: "var(--blue)" }}>Lanjut →</button>
          ) : null}
          {sub?.status === "failed" && <button className="pill" onClick={() => load(category === "writing_vocab_set" ? { fresh: true } : { exclude: task.id })}>Tugas lain</button>}
          {!sub && category === "writing_vocab_set" && <button className="pill" onClick={() => load({ fresh: true })}>Ganti kata &amp; topik</button>}
          {!sub && category === "writing_picture" && <button className="pill" onClick={() => load({ exclude: task.id })}>Gambar lain</button>}
        </div>
      )}
      <p className="err" role="alert">{next ? error : ""}</p>
      <p className="keys"><span><kbd>⌘/Ctrl + Enter</kbd> kirim</span><span><kbd>Enter</kbd> lanjut (setelah dinilai)</span><span><kbd>Esc</kbd> kembali</span></p>
      {pop && <div className="xp-pop">{pop}</div>}
    </div>
  );
}

function Page() {
  const { category } = useParams<{ category: string }>();
  const valid = (WRITING_CATEGORIES as readonly string[]).includes(category);
  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      {valid ? <Session category={category as WritingCategory} /> : <div className="center"><p>Tipe tidak dikenal.</p><Link className="pill" href="/writing">Kembali</Link></div>}
    </main>
  );
}

export default function WritingCategoryPage() {
  return <MeProvider><Page /></MeProvider>;
}
