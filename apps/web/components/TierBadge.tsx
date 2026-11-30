"use client";
/**
 * League tier badges — the original artwork from the Arise leaderboard prototype
 * (opening-recreation/leaderboard.js), ported as-is. Static SVG built from constants, no user input.
 */
import { TIERS } from "@arise/shared";

const ART: Record<string, { c1: string; c2: string; shape: "shield" | "hex" | "owl" | "gem" | "crown" | "legend"; marks?: number }> = {
  bronze: { c1: "#f3b98a", c2: "#a0582c", shape: "shield", marks: 1 },
  silver: { c1: "#f4f6fa", c2: "#8d97a8", shape: "shield", marks: 2 },
  gold: { c1: "#ffe27a", c2: "#e09a00", shape: "shield", marks: 3 },
  platinum: { c1: "#c8fbf3", c2: "#2fa595", shape: "hex" },
  diamond: { c1: "#bfe8ff", c2: "#3d5bff", shape: "gem" },
  owl: { c1: "#ffd23a", c2: "#ff3d2e", shape: "owl" },
  legend: { c1: "#ff7a7f", c2: "#c4001a", shape: "legend" },
  crown: { c1: "#ffe27a", c2: "#d98a00", shape: "crown" },
};

let gid = 0;
export function badgeSvg(t: number, label: string): string {
  const d = ART[TIERS[t]?.id ?? "bronze"]!, g = `lbg${gid++}`;
  const defs = `<defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${d.c1}"/><stop offset="1" stop-color="${d.c2}"/></linearGradient></defs>`;
  const S = `stroke="#000" stroke-width="4" stroke-linejoin="round"`;
  let body = "";
  if (d.shape === "shield") {
    body = `<path d="M50 6 L88 19 V48 C88 71 72 87 50 95 C28 87 12 71 12 48 V19 Z" fill="url(#${g})" ${S}/>
      <path d="M50 15 L79 25 V48 C79 64 68 76 50 84 Z" fill="#fff" opacity=".28"/>`;
    const y0 = 52 - ((d.marks ?? 1) - 1) * 7;
    for (let i = 0; i < (d.marks ?? 0); i++) body += `<path d="M33 ${y0 + i * 14 - 6} L50 ${y0 + i * 14 + 5} L67 ${y0 + i * 14 - 6}" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (d.shape === "hex") {
    body = `<polygon points="50,4 91,27 91,73 50,96 9,73 9,27" fill="url(#${g})" ${S}/>
      <polygon points="50,18 78,34 78,66 50,82 22,66 22,34" fill="#fff" opacity=".35"/>
      <path d="M50 28 C52 44 56 48 72 50 C56 52 52 56 50 72 C48 56 44 52 28 50 C44 48 48 44 50 28Z" fill="#fff" stroke="#000" stroke-width="3" stroke-linejoin="round"/>`;
  } else if (d.shape === "owl") {
    body = `<path d="M50 2 C60 18 78 22 80 44 C84 40 86 34 86 30 C97 46 95 70 83 82 C74 92 62 97 50 97 C38 97 26 92 17 82 C5 70 3 46 14 30 C14 34 16 40 20 44 C22 22 40 18 50 2Z" fill="url(#${g})" ${S}/>
      <path d="M28 46 L33 30 L42 42 Q50 39 58 42 L67 30 L72 46 Q78 58 72 74 Q64 88 50 88 Q36 88 28 74 Q22 58 28 46Z" fill="#3a1d5c" ${S}/>
      <ellipse cx="50" cy="74" rx="13" ry="11" fill="#7a4fb0"/>
      <circle cx="40" cy="57" r="10" fill="#fff" stroke="#000" stroke-width="3"/><circle cx="60" cy="57" r="10" fill="#fff" stroke="#000" stroke-width="3"/>
      <circle cx="41" cy="58" r="4.5" fill="#000"/><circle cx="59" cy="58" r="4.5" fill="#000"/>
      <circle cx="42.5" cy="56" r="1.5" fill="#fff"/><circle cx="60.5" cy="56" r="1.5" fill="#fff"/>
      <polygon points="45,66 55,66 50,74" fill="#ffcd4d" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>`;
  } else if (d.shape === "gem") {
    body = `<polygon points="28,18 72,18 93,40 50,94 7,40" fill="url(#${g})" ${S}/>
      <path d="M7 40 H93 M28 18 L38 40 L50 94 M72 18 L62 40 L50 94 M50 18 L38 40 M50 18 L62 40" fill="none" stroke="#000" stroke-width="2.5" stroke-linejoin="round"/>
      <polygon points="28,18 50,18 38,40 7,40" fill="#fff" opacity=".45"/>
      <path d="M82 6 C83 12 85 14 91 15 C85 16 83 18 82 24 C81 18 79 16 73 15 C79 14 81 12 82 6Z" fill="#fff" stroke="#000" stroke-width="2"/>`;
  } else if (d.shape === "crown") {
    body = `<polygon points="12,70 18,26 36,48 50,14 64,48 82,26 88,70" fill="url(#${g})" ${S}/>
      <rect x="12" y="68" width="76" height="20" rx="4" fill="url(#${g})" ${S}/>
      <circle cx="18" cy="24" r="6" fill="#2f3d8a" stroke="#000" stroke-width="3"/><circle cx="50" cy="12" r="7" fill="#ff5a62" stroke="#000" stroke-width="3"/><circle cx="82" cy="24" r="6" fill="#2f3d8a" stroke="#000" stroke-width="3"/>
      <circle cx="32" cy="78" r="4" fill="#2f3d8a" stroke="#000" stroke-width="2"/><circle cx="50" cy="78" r="5" fill="#ff5a62" stroke="#000" stroke-width="2"/><circle cx="68" cy="78" r="4" fill="#2f3d8a" stroke="#000" stroke-width="2"/>
      <path d="M22 60 L36 52 L50 30" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".5"/>`;
  } else {
    // legend: star wrapped in a laurel
    let leaves = "";
    for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
      const a = ((side < 0 ? 205 - i * 22 : -25 + i * 22) * Math.PI) / 180;
      const x = 50 + Math.cos(a) * 41, y = 55 - Math.sin(a) * 41, rot = (Math.atan2(-Math.cos(a), -Math.sin(a)) * 180) / Math.PI;
      leaves += `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="8" ry="4" transform="rotate(${(rot + side * 30).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})" fill="#ffcd4d" stroke="#000" stroke-width="2"/>`;
    }
    let star = "";
    for (let i = 0; i < 10; i++) {
      const a = (-90 + i * 36) * (Math.PI / 180), r = i % 2 ? 15 : 34;
      star += `${(50 + Math.cos(a) * r).toFixed(1)},${(52 + Math.sin(a) * r).toFixed(1)} `;
    }
    body = leaves + `<polygon points="${star}" fill="url(#${g})" ${S}/><circle cx="50" cy="54" r="7" fill="#fff" stroke="#000" stroke-width="2.5"/>`;
  }
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${label}" style="filter:drop-shadow(0 3px 0 rgba(0,0,0,.22))">${defs}${body}</svg>`;
}

export const tierName = (t: number) => TIERS[t]?.name.id ?? "Perunggu";

export function TierBadge({ tier, size = 64, className = "" }: { tier: number; size?: number; className?: string }) {
  return <span className={`tier-badge ${className}`} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: badgeSvg(tier, tierName(tier)) }} />;
}
