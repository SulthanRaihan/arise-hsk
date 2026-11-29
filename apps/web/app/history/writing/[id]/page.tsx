"use client";
import { ArrowLeft, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { type PicturePayload, type VocabSetPayload, WRITING_INFO, type WritingCategory } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { Result } from "@/components/writing/Result";
import { api, type WritingSubmission } from "@/lib/api";
import { when } from "@/lib/format";

type Task = { id: string; category: WritingCategory; payload: PicturePayload & VocabSetPayload };

function Detail() {
  const { id } = useParams<{ id: string }>();
  const [sub, setSub] = useState<WritingSubmission | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<WritingSubmission>(`/writing/submissions/${id}`)
      .then(async (s) => { setSub(s); setTask(await api<Task>(`/writing/tasks/${s.questionId}`)); })
      .catch(() => setError("Riwayat ini tidak ditemukan."));
  }, [id]);

  if (!sub || !task) return <div className="center"><p className="deck-info">{error || "Memuat…"}</p>{error && <Link className="pill" href="/history?tab=writing">Kembali</Link>}</div>;
  const info = WRITING_INFO[task.category];
  const p = task.payload;
  return (
    <div className="rd-wrap">
      <div className="rd-top">
        <Link href="/history?tab=writing" className="circle-btn sticker" aria-label="Kembali ke riwayat"><ArrowLeft size={22} strokeWidth={2.6} /></Link>
        <div className="rd-title"><b>{info.title} <span className="han">{info.zh}</span></b><small>{when(sub.createdAt)}</small></div>
      </div>
      <div className="rd-card">
        {task.category === "writing_picture" ? (
          <>
            <figure className="wr-photo" style={{ background: p.image.color ?? "#eee" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image.url} alt={p.image.alt} />
              <figcaption>Foto oleh <a href={p.image.authorUrl} target="_blank" rel="noreferrer">{p.image.author}</a> di <a href={p.image.photoUrl} target="_blank" rel="noreferrer">Unsplash</a></figcaption>
            </figure>
            <div className="wr-target"><span className="han">{p.word.hanzi}</span><span><b>{p.word.pinyin}</b><small>{p.word.meaning}</small></span></div>
          </>
        ) : (
          <>
            <div className="wr-topic"><small>Topik</small><b className="han">{p.topic.zh}</b><span>{p.topic.id}</span></div>
            <div className="wr-words">{p.words.map((w) => <span key={w.id} className={`wr-word ${sub.answerText.includes(w.hanzi) ? "used" : ""}`}><span className="han">{w.hanzi}</span><small>{w.pinyin}</small></span>)}</div>
          </>
        )}
        {sub.status === "queued" ? <div className="wr-wait"><span className="wr-spin" /> Masih dinilai…</div> : <Result sub={sub} category={task.category} />}
      </div>
      <div className="rd-actions">
        <Link className="big-pill dark sticker" href={`/writing/${task.category}?task=${task.id}`} style={{ ["--shadow" as string]: "var(--blue)" }}>
          <RotateCcw size={18} strokeWidth={2.6} /> Tulis lagi
        </Link>
        <Link className="pill" href="/history?tab=writing">Riwayat lain</Link>
      </div>
    </div>
  );
}

export default function Page() {
  return <MeProvider><main className="page"><div className="grid-bg" /><Header /><Detail /></main></MeProvider>;
}
