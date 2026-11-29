"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { LISTENING_CATEGORIES, type ReadingCategory } from "@arise/shared";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";
import { Session } from "@/components/reading/Session";

function Page() {
  const { category } = useParams<{ category: string }>();
  const valid = (LISTENING_CATEGORIES as readonly string[]).includes(category);
  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      {valid ? <Session category={category as ReadingCategory} hub="/listening" /> : <div className="center"><p>Tipe soal tidak dikenal.</p><Link className="pill" href="/listening">Kembali</Link></div>}
    </main>
  );
}

export default function ListeningCategoryPage() {
  return <MeProvider><Page /></MeProvider>;
}
