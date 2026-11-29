"use client";
import { Flame } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth-client";
import { Logo } from "./Logo";
import { useMe } from "./Me";

export function Header() {
  const { me } = useMe();
  const router = useRouter();
  const pct = me ? Math.min(100, Math.round((me.xpToday / me.dailyGoal) * 100)) : 0;
  return (
    <header className="topbar">
      <Link href="/" aria-label="Beranda" className="sticker" style={{ width: 118 }}>
        <Logo />
      </Link>
      <div className="right">
        <span className={`stat ${me && me.streakCurrent === 0 ? "off" : ""}`} title="Streak harian">
          <Flame className="flame" aria-hidden="true" strokeWidth={2.4} />{me?.streakCurrent ?? "–"}
        </span>
        <span className={`goal ${pct >= 100 ? "done" : ""}`} title="Target harian">
          <i style={{ width: `${pct}%` }} />
          <span>{me ? `${me.xpToday}/${me.dailyGoal} XP` : "…"}</span>
        </span>
        <Link href="/profile" className="circle-btn sticker" aria-label="Profil" title={me ? `Profil (${me.username})` : "Profil"} style={{ textDecoration: "none" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
          </svg>
        </Link>
        <button
          className="circle-btn sticker"
          aria-label="Keluar"
          title={me ? `Keluar (${me.username})` : "Keluar"}
          onClick={async () => { await signOut(); router.replace("/login"); }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#000" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" /><path d="M10 16l-4-4 4-4" /><path d="M6 12h10" />
          </svg>
        </button>
      </div>
    </header>
  );
}
