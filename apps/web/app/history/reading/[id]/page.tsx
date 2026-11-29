"use client";
import { ArrowLeft, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CATEGORY_INFO, type ReadingCategory } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { Question } from "@/components/reading/Question";
import { api, type AnswerResult, type Letter } from "@/lib/api";
import { when } from "@/lib/format";

type Review = {
  question: { id: string; category: ReadingCategory; payload: unknown; itemCount: number };
  attempts: { answers: (Letter | null)[]; correct: number; at: string }[];
  result: { items: AnswerResult["items"]; correct: number; total: number };
};

function Detail() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Review | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Review>(`/questions/${id}/review`).then(setData).catch(() => setError("Riwayat ini tidak ditemukan.")); }, [id]);

  if (!data) return <div className="center"><p className="deck-info">{error || "Memuat…"}</p>{error && <Link className="pill" href="/history">Kembali</Link>}</div>;
  const { question: q, attempts, result } = data;
  const info = CATEGORY_INFO[q.category];
  return (
    <div className="rd-wrap">
      <div className="rd-top">
        <Link href="/history" className="circle-btn sticker" aria-label="Kembali ke riwayat"><ArrowLeft size={22} strokeWidth={2.6} /></Link>
        <div className="rd-title"><b>{info.title} <span className="han">{info.zh}</span></b><small>Dikerjakan {attempts.length}× · terakhir {when(attempts[0]!.at)}</small></div>
      </div>
      <div className="rd-card">
        <div className="rd-badges">
          <span className={`badge ${result.correct === result.total ? "st-review" : "st-weak"}`}>{result.correct}/{result.total} benar</span>
          {attempts.length > 1 && <span className="badge lvl">sebelumnya: {attempts.slice(1, 4).map((a) => `${a.correct}/${q.itemCount}`).join(", ")}</span>}
        </div>
        <Question category={q.category} payload={q.payload} answers={attempts[0]!.answers} active={-1}
          onActive={() => {}} onPick={() => {}} result={result as AnswerResult} />
      </div>
      <div className="rd-actions">
        <Link className="big-pill dark sticker" href={`/${q.category.startsWith("listening") ? "listening" : "reading"}/${q.category}?q=${q.id}`} style={{ ["--shadow" as string]: "var(--blue)" }}>
          <RotateCcw size={18} strokeWidth={2.6} /> Kerjakan lagi
        </Link>
        <Link className="pill" href="/history">Riwayat lain</Link>
      </div>
    </div>
  );
}

export default function Page() {
  return <MeProvider><main className="page"><div className="grid-bg" /><Header /><Detail /></main></MeProvider>;
}
