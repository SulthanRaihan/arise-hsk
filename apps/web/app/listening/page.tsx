"use client";
import { History } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORY_INFO, LISTENING_CATEGORIES } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { api, type ReadingSummary } from "@/lib/api";

function Listening() {
  const [data, setData] = useState<ReadingSummary | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<ReadingSummary>("/questions/summary").then(setData).catch(() => setError("Gagal memuat. Muat ulang halaman."));
  }, []);

  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      <div className="setup rise">
        <h1 className="setup-title">Listening <span className="han">听力</span></h1>
        <p className="mode-note">Format 听力 HSK 4 resmi: dengarkan rekaman, lalu pilih jawaban. Teks rekaman muncul setelah menjawab. Suara memakai suara Mandarin bawaan perangkat. XP masuk ke liga Reading.</p>
        <div className="rd-cats">
          {(data?.categories ?? []).filter((c) => (LISTENING_CATEGORIES as readonly string[]).includes(c.category)).map((c) => {
            const i = CATEGORY_INFO[c.category];
            const pct = Math.min(100, (c.quotaUsed / c.quotaLimit) * 100);
            return (
              <Link key={c.category} href={`/listening/${c.category}`} className="rd-cat sticker">
                <span className="rd-cat-no">{i.numbers}</span>
                <span className="rd-cat-zh han">{i.zh}</span>
                <b>{i.title}</b>
                <small>{i.about}</small>
                <span className="rd-cat-bar" title={`Soal baru hari ini ${c.quotaUsed}/${c.quotaLimit}`}><i style={{ width: `${pct}%` }} /></span>
                <span className="rd-cat-meta">
                  <span>Hari ini {Math.min(c.quotaUsed, c.quotaLimit)}/{c.quotaLimit}</span>
                  <span>{c.unseen} soal belum dikerjakan</span>
                  {c.accuracy != null && <span>Akurasi {Math.round(c.accuracy * 100)}%</span>}
                </span>
              </Link>
            );
          })}
        </div>
        <p className="deck-info">{error || (!data ? "Memuat…" : " ")}</p>
        <Link className="pill" href="/history?tab=reading"><History size={16} strokeWidth={2.4} /> Riwayat &amp; ulangi latihan</Link>
      </div>
    </main>
  );
}

export default function Page() {
  return <MeProvider><Listening /></MeProvider>;
}
