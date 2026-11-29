"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CATEGORY_INFO, WRITING_INFO, type ReadingCategory, type WritingCategory } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { api } from "@/lib/api";
import { when } from "@/lib/format";

type ReadingItem = { attemptId: number; questionId: string; category: ReadingCategory; correct: number; total: number; at: string; snippet: string };
type WritingItem = { id: string; questionId: string; category: WritingCategory; status: "queued" | "graded" | "failed"; score: number | null; verdict: string | null; at: string; title: string; thumb: string | null; answer: string };
type Kind = "reading" | "writing";

function scoreClass(correct: number, total: number) {
  const r = correct / Math.max(1, total);
  return r >= 0.85 ? "ok" : r >= 0.6 ? "almost" : "bad";
}

function History() {
  const params = useSearchParams();
  const [kind, setKind] = useState<Kind>(params.get("tab") === "writing" ? "writing" : "reading");
  const [items, setItems] = useState<(ReadingItem | WritingItem)[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");

  const load = async (k: Kind, offset = 0) => {
    try {
      const r = await api<{ items: (ReadingItem | WritingItem)[]; more: boolean }>(`/history/${k}?limit=20&offset=${offset}`);
      setItems((prev) => (offset ? [...(prev ?? []), ...r.items] : r.items));
      setMore(r.more);
    } catch { setError("Gagal memuat riwayat."); }
  };
  useEffect(() => { setItems(null); setError(""); void load(kind); }, [kind]);

  return (
    <div className="setup rise">
      <h1 className="setup-title">Riwayat <span className="han">记录</span></h1>
      <div className="seg" role="group" aria-label="Jenis">
        <button aria-pressed={kind === "reading"} onClick={() => setKind("reading")}>Reading &amp; Listening</button>
        <button aria-pressed={kind === "writing"} onClick={() => setKind("writing")}>Writing</button>
      </div>
      <p className="mode-note">Buka satu latihan untuk melihat jawabanmu, kunci, penjelasan, dan feedback — lalu kerjakan lagi.</p>

      {!items && <p className="deck-info">{error || "Memuat…"}</p>}
      {items && items.length === 0 && (
        <p className="deck-info">Belum ada latihan {kind === "reading" ? "Reading" : "Writing"}. <Link href={`/${kind}`}>Mulai sekarang</Link></p>
      )}
      <ul className="hs-list">
        {items?.map((it) => kind === "reading" ? (() => {
          const r = it as ReadingItem;
          return (
            <li key={r.attemptId}>
              <Link href={`/history/reading/${r.questionId}`} className="hs-item">
                <span className={`hs-score ${scoreClass(r.correct, r.total)}`}>{r.correct}/{r.total}</span>
                <span className="hs-main">
                  <b>{CATEGORY_INFO[r.category].title}</b>
                  <span className="han hs-snip">{r.snippet}…</span>
                </span>
                <small className="hs-when">{when(r.at)}</small>
              </Link>
            </li>
          );
        })() : (() => {
          const w = it as WritingItem;
          const cls = w.status !== "graded" ? "none" : w.verdict === "correct" ? "ok" : w.verdict === "almost" ? "almost" : "bad";
          return (
            <li key={w.id}>
              <Link href={`/history/writing/${w.id}`} className="hs-item">
                {w.thumb
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img className="hs-thumb" src={w.thumb} alt="" />
                  : <span className="hs-thumb text han">{w.title.slice(0, 2)}</span>}
                <span className="hs-main">
                  <b>{WRITING_INFO[w.category].title} · <span className="han">{w.title}</span></b>
                  <span className="han hs-snip">{w.answer}</span>
                </span>
                <span className="hs-side">
                  <span className={`hs-score ${cls}`}>{w.status === "graded" ? w.score : w.status === "queued" ? "…" : "–"}</span>
                  <small className="hs-when">{when(w.at)}</small>
                </span>
              </Link>
            </li>
          );
        })())}
      </ul>
      {more && <button className="pill" onClick={() => load(kind, items?.length ?? 0)}>Muat lagi</button>}
    </div>
  );
}

export default function Page() {
  return (
    <MeProvider>
      <main className="page">
        <div className="grid-bg" />
        <Header />
        <Suspense><History /></Suspense>
      </main>
    </MeProvider>
  );
}
