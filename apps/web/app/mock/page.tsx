"use client";
import { ClipboardCheck, Headphones, BookOpen, PenLine } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { api } from "@/lib/api";
import { when } from "@/lib/format";

type Scores = { listening: number; reading: number; writing: number; total: number; pass: boolean } | null;
type Past = { id: string; createdAt: string; finishedAt: string | null; scores: Scores };

function MockHome() {
  const router = useRouter();
  const [past, setPast] = useState<Past[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { api<{ items: Past[] }>("/mock").then((r) => setPast(r.items)).catch(() => setPast([])); }, []);

  const start = async () => {
    setBusy(true); setError("");
    try { const m = await api<{ id: string }>("/mock", { method: "POST" }); router.push(`/mock/${m.id}`); }
    catch { setError("Gagal menyiapkan ujian. Coba lagi."); setBusy(false); }
  };

  return (
    <div className="setup rise">
      <h1 className="setup-title">Simulasi ujian <span className="han">模拟考试</span></h1>
      <p className="mode-note">Susunan persis HSK 4 (HSK 3.0): 70 soal, ±80 menit. Setiap bagian punya waktu sendiri; saat waktunya habis, ujian lanjut ke bagian berikutnya.</p>
      <div className="mk-parts">
        <div><Headphones size={22} strokeWidth={2.4} /><b>Listening 听力</b><span>Soal 1–32 · 25 menit</span></div>
        <div><BookOpen size={22} strokeWidth={2.4} /><b>Reading 阅读</b><span>Soal 33–64 · 30 menit</span></div>
        <div><PenLine size={22} strokeWidth={2.4} /><b>Writing 书写</b><span>Soal 65–70 · 25 menit</span></div>
      </div>
      <p className="mode-note">Skor 0–100 per bagian, total 300; lulus ≥ 180. Bagian Writing dinilai AI setelah ujian (beberapa detik sampai beberapa menit).</p>
      <button className="big-pill dark sticker" disabled={busy} onClick={start} style={{ ["--shadow" as string]: "var(--blue)" }}>
        <ClipboardCheck size={20} strokeWidth={2.6} /> {busy ? "Menyiapkan…" : "Mulai ujian"}
      </button>
      <p className="err">{error}</p>
      {past && past.length > 0 && (
        <section className="st-card">
          <h2>Ujian sebelumnya</h2>
          <ul className="hs-list">
            {past.map((m) => (
              <li key={m.id}>
                <Link className="hs-item" href={`/mock/${m.id}`}>
                  <span className={`hs-score ${!m.scores ? "none" : m.scores.pass ? "ok" : "bad"}`}>{m.scores ? m.scores.total : "…"}</span>
                  <span className="hs-main">
                    <b>{!m.finishedAt ? "Belum selesai" : m.scores?.pass ? "Lulus" : "Belum lulus"}</b>
                    <span className="hs-snip">{m.scores ? `听 ${m.scores.listening} · 阅 ${m.scores.reading} · 写 ${m.scores.writing}` : "Lanjutkan ujian"}</span>
                  </span>
                  <small className="hs-when">{when(m.createdAt)}</small>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function Page() {
  return <MeProvider><main className="page"><div className="grid-bg" /><Header /><MockHome /></main></MeProvider>;
}
