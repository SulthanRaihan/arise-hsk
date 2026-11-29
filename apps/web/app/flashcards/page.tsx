"use client";
import { useState } from "react";
import { Browse } from "@/components/flash/Browse";
import { Setup } from "@/components/flash/Setup";
import { deckLabel, useSettings } from "@/components/flash/shared";
import { Study } from "@/components/flash/Study";
import { Header } from "@/components/Header";
import { MeProvider } from "@/components/Me";

type Running = { n: number; newCap?: number; label: string };

function Flashcards() {
  const [settings, set] = useSettings();
  const [run, setRun] = useState<Running | null>(null);
  const start = (label: string, newCap?: number) => setRun({ n: Date.now(), newCap, label });
  const label = run?.label ?? deckLabel(settings.deck);

  return (
    <main className="page">
      <div className={`grid-bg ${run ? "pink" : ""}`} />
      <Header />
      {!run ? (
        <Setup settings={settings} set={set}
          onStart={start} />
      ) : settings.mode === "srs" ? (
        <Study key={run.n} settings={settings} label={label} newCap={run.newCap}
          onExit={() => setRun(null)}
          onMore={(cap) => start(label, cap)}
          onBrowse={() => { set({ mode: "browse" }); start(label); }} />
      ) : (
        <Browse key={run.n} settings={settings} label={label}
          onExit={() => setRun(null)}
          onStudy={() => { set({ mode: "srs" }); start(label); }} />
      )}
    </main>
  );
}

export default function Page() {
  return <MeProvider><Flashcards /></MeProvider>;
}
