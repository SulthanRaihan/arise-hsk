"use client";
import { BarChart3, History } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Figma } from "@/components/Figma";
import { Header } from "@/components/Header";
import { MeProvider, useMe } from "@/components/Me";
import { TierBadge, tierName } from "@/components/TierBadge";
import { api, ApiError, type Me } from "@/lib/api";

const ZONES = ["Asia/Shanghai", "Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "Asia/Tokyo", "Asia/Singapore", "Europe/London", "UTC"];
const GOALS = [10, 20, 30, 50, 100];

function Profile() {
  const { me, patch } = useMe();
  const [username, setUsername] = useState("");
  const [dailyGoal, setDailyGoal] = useState(20);
  const [timezone, setTimezone] = useState("Asia/Shanghai");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!me) return;
    setUsername(me.username); setDailyGoal(me.dailyGoal); setTimezone(me.timezone);
  }, [me]);

  const zones = me && !ZONES.includes(me.timezone) ? [me.timezone, ...ZONES] : ZONES;
  const dirty = !!me && (username !== me.username || dailyGoal !== me.dailyGoal || timezone !== me.timezone);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me || !dirty) return;
    setBusy(true); setMsg(null);
    try {
      const body: Partial<Me> = {};
      if (username !== me.username) body.username = username.trim();
      if (dailyGoal !== me.dailyGoal) body.dailyGoal = dailyGoal;
      if (timezone !== me.timezone) body.timezone = timezone;
      const updated = await api<Me>("/me", { method: "PATCH", json: body });
      patch(updated);
      setMsg({ ok: true, text: "Tersimpan." });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : "";
      setMsg({ ok: false, text: code === "username_taken" ? "Username itu sudah dipakai." : err instanceof ApiError && err.status === 400 ? "Username 3–20 huruf, angka, atau _." : "Gagal menyimpan. Coba lagi." });
    }
    setBusy(false);
  };

  return (
    <main className="page">
      <div className="grid-bg" />
      <Header />
      <div className="center rise">
        <h1 className="setup-title">Profil</h1>
        <div className="stats-row">
          <Figma className="stat-card"><b>{me?.streakCurrent ?? "–"}</b><span>Streak</span></Figma>
          <Figma className="stat-card" tilt="1deg"><b>{me?.streakBest ?? "–"}</b><span>Streak terbaik</span></Figma>
          <Figma className="stat-card" tilt="2.5deg"><b>{me?.xpTotal ?? "–"}</b><span>Total XP</span></Figma>
        </div>
        {me && (
          <div className="pf-leagues">
            {(["flashcard", "reading", "writing"] as const).map((t) => {
              const tier = me.leagues.find((l) => l.track === t)?.tier ?? 0;
              return (
                <a key={t} href="/leaderboard" className="pf-league">
                  <TierBadge tier={tier} size={56} />
                  <b>{t[0]!.toUpperCase() + t.slice(1)}</b>
                  <small>{tierName(tier)}</small>
                </a>
              );
            })}
          </div>
        )}
        <div className="stats-row"><Link className="pill" href="/stats"><BarChart3 size={16} strokeWidth={2.4} /> Statistik</Link><Link className="pill" href="/history"><History size={16} strokeWidth={2.4} /> Riwayat latihan</Link></div>
        <form className="figma auth-card" onSubmit={save}>
          <i className="h" /><i className="h" /><i className="h" /><i className="h" />
          <label className="field">Username (tampil di leaderboard)
            <input value={username} onChange={(e) => setUsername(e.target.value)} pattern="[A-Za-z0-9_]{3,20}" required autoComplete="nickname" />
          </label>
          <label className="field">Target harian (XP)
            <select className="select" value={dailyGoal} onChange={(e) => setDailyGoal(Number(e.target.value))}>
              {[...new Set([...GOALS, dailyGoal])].sort((a, b) => a - b).map((g) => <option key={g} value={g}>{g} XP</option>)}
            </select>
          </label>
          <label className="field">Zona waktu (reset harian &amp; streak)
            <select className="select" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </label>
          <p className={msg?.ok ? "ok-msg" : "err"} role="status">{msg?.text ?? ""}</p>
          <button className="big-pill dark sticker" disabled={!dirty || busy} style={{ ["--shadow" as string]: "var(--blue)" }}>Simpan</button>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Email: {me?.email}</p>
        </form>
      </div>
    </main>
  );
}

export default function Page() {
  return <MeProvider><Profile /></MeProvider>;
}
