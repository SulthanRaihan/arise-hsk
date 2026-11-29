"use client";
import { BarChart3, History } from "lucide-react";
import Link from "next/link";
import { Header } from "@/components/Header";
import { Logo } from "@/components/Logo";
import { MeProvider, useMe } from "@/components/Me";

function Home() {
  const { me } = useMe();
  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      <div className="center rise">
        <Logo intro style={{ width: "min(340px, 74vw)" }} />
        <p className="muted" style={{ margin: 0, fontWeight: 700 }}>
          {me ? `你好, ${me.username}! Siap latihan HSK 4 hari ini?` : " "}
        </p>
        <div className="tiles">
          <Link href="/flashcards" className="tile flash sticker">
            <span className="big">卡</span>
            <b>Flashcard</b>
            <small>Hafal kosakata HSK 4 dengan pengulangan berjarak</small>
          </Link>
          <Link href="/reading" className="tile read sticker">
            <span className="big">读</span>
            <b>Reading</b>
            <small>5 tipe soal format 样卷 resmi</small>
          </Link>
          <Link href="/listening" className="tile listen sticker">
            <span className="big">听</span>
            <b>Listening</b>
            <small>Dialog &amp; teks format 听力 resmi</small>
          </Link>
          <Link href="/writing" className="tile write sticker">
            <span className="big">写</span>
            <b>Writing</b>
            <small>Buat kalimat dari gambar &amp; paragraf</small>
          </Link>
          <Link href="/mock" className="tile mock sticker">
            <span className="big">考</span>
            <b>Simulasi ujian</b>
            <small>70 soal format HSK 4 lengkap, dengan timer</small>
          </Link>
          <Link href="/leaderboard" className="tile league sticker">
            <span className="big">榜</span>
            <b>Liga</b>
            <small>Leaderboard mingguan, Perunggu → Mahkota</small>
          </Link>
        </div>
        <div className="stats-row">
          <Link className="pill" href="/stats"><BarChart3 size={16} strokeWidth={2.4} /> Statistik</Link>
          <Link className="pill" href="/history"><History size={16} strokeWidth={2.4} /> Riwayat</Link>
        </div>
      </div>
    </main>
  );
}

export default function Page() {
  return <MeProvider><Home /></MeProvider>;
}
