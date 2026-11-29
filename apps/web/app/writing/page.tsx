"use client";
import { History } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { WRITING_INFO } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { api, type WritingSummary } from "@/lib/api";

const GRADER = { "claude-cli": "Dinilai Claude", ollama: "Dinilai AI lokal (Qwen)", none: "Cek instan + contoh jawaban (penilaian AI belum aktif)" } as const;

function Writing() {
  const [data, setData] = useState<WritingSummary | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<WritingSummary>("/writing/summary").then(setData).catch(() => setError("Gagal memuat. Muat ulang halaman.")); }, []);
  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      <div className="setup rise">
        <h1 className="setup-title">Writing <span className="han">写作</span></h1>
        <p className="mode-note">Cek instan dulu, lalu penilaian AI ala Duolingo: perbaikan, daftar kesalahan, tips, dan contoh jawaban. {data ? GRADER[data.grader] : ""}.</p>
        <div className="rd-cats">
          {(data?.categories ?? []).map((c) => {
            const i = WRITING_INFO[c.category];
            return (
              <Link key={c.category} href={`/writing/${c.category}`} className="rd-cat sticker">
                <span className="rd-cat-no">{i.numbers}</span>
                <span className="rd-cat-zh han">{i.zh}</span>
                <b>{i.title}</b>
                <small>{i.about}</small>
                <span className="rd-cat-bar"><i style={{ width: `${Math.min(100, (c.quotaUsed / c.quotaLimit) * 100)}%` }} /></span>
                <span className="rd-cat-meta">
                  <span>Hari ini {Math.min(c.quotaUsed, c.quotaLimit)}/{c.quotaLimit}</span>
                  {c.category === "writing_picture" && <span>{c.available} gambar di bank</span>}
                  {c.avgScore != null && <span>Rata-rata {Math.round(c.avgScore)}</span>}
                </span>
              </Link>
            );
          })}
        </div>
        <p className="deck-info">{error || (!data ? "Memuat…" : " ")}</p>
        <Link className="pill" href="/history?tab=writing"><History size={16} strokeWidth={2.4} /> Riwayat &amp; ulangi latihan</Link>
      </div>
    </main>
  );
}

export default function Page() {
  return <MeProvider><Writing /></MeProvider>;
}
