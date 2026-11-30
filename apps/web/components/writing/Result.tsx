"use client";
import { PinyinOf, WithPinyin } from "@/components/WithPinyin";
/** The graded result of a writing submission (also shown in the history). */
import Link from "next/link";
import { useState } from "react";
import { ERROR_LABEL, type WritingCategory } from "@arise/shared";
import type { WritingFeedback, WritingSubmission } from "@/lib/api";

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

export function Result({ sub, category }: { sub: WritingSubmission; category: WritingCategory }) {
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
          <p className="muted">{fb.correctedPinyin || <PinyinOf text={fb.corrected} />}</p>
        </div>
      )}
      {errors.length > 0 && (
        <ul className="wr-errors">
          {errors.map((e, i) => (
            <li key={i}>
              <span className="wr-tag">{ERROR_LABEL[e.type]}</span>
              <span className="han"><s>{e.wrong}</s> → <b>{e.right ? <WithPinyin text={e.right} /> : "(hapus)"}</b></span>
              <span className="wr-note"><WithPinyin text={e.note} /></span>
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
      {!!fb.weakAdded && <p className="wr-missing">{fb.weakAdded} kata masuk ke deck <Link href="/flashcards">Kata lemah</Link> untuk dilatih lagi.</p>}
      {fb.tip && <p className="fc-note"><b>Tips:</b> <WithPinyin text={fb.tip} /></p>}
      {fb.sample && (
        showSample
          ? <div className="wr-sample"><b>Contoh jawaban</b><p className="han">{fb.sample}</p><p className="muted">{fb.samplePinyin}</p><p>{fb.sampleTranslation}</p></div>
          : <button className="pill" onClick={() => setShowSample(true)}>Lihat contoh jawaban</button>
      )}
    </div>
  );
}

