/** 升 ARISE — sticker logo (shapes are generated, deterministic, so SSR and client match) */

function rng(seed: number) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

const BURST_POINTS = (() => {
  const r = rng(11), n = 22, pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2, out = i % 2 === 0;
    const rx = out ? 212 * (0.9 + r() * 0.1) : 166, ry = out ? 116 * (0.88 + r() * 0.12) : 86;
    pts.push(`${(220 + rx * Math.cos(a)).toFixed(1)},${(120 + ry * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(" ");
})();

const PLATE_BUMPS = (() => {
  const c: [number, number, number][] = [];
  for (let x = 62; x <= 360; x += 38) { c.push([x, 36, 25]); c.push([x + 14, 132, 25]); }
  c.push([36, 64, 28], [36, 104, 28], [388, 64, 28], [388, 104, 28]);
  return c;
})();

export function Logo({ intro = false, className = "", style }: { intro?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <div className={`logo ${intro ? "logo-intro" : ""} ${className}`} style={style} role="img" aria-label="升 Arise">
      <svg className="plate" viewBox="0 0 424 168" aria-hidden="true">
        <g fill="#e4422b">
          <rect x="34" y="34" width="356" height="100" rx="30" />
          {PLATE_BUMPS.map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} />)}
        </g>
        <text x="212" y="110" textAnchor="middle" fontFamily="var(--font-logo)" fontWeight="700" fontSize="76" fill="#1d1b1a">ARISE</text>
      </svg>
      <svg className="burst" viewBox="0 0 440 240" aria-hidden="true">
        <polygon points={BURST_POINTS} fill="#000" />
        <text x="220" y="172" textAnchor="middle" fontFamily="var(--font-han)" fontWeight="700" fontSize="148" fill="#fff">升</text>
      </svg>
      <svg className="blob a" viewBox="0 0 100 100" aria-hidden="true">
        <g fill="#1b7a5a">{[[34, 34, 25], [66, 32, 23], [67, 66, 25], [33, 66, 23], [50, 50, 29]].map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} />)}</g>
        <text x="50" y="66" textAnchor="middle" fontFamily="var(--font-logo)" fontWeight="700" fontSize="46" fill="#fff">↑</text>
      </svg>
      <svg className="blob b" viewBox="0 0 100 100" aria-hidden="true">
        <g fill="#1b7a5a">{[[34, 34, 25], [66, 32, 23], [67, 66, 25], [33, 66, 23], [50, 50, 29]].map(([cx, cy, r], i) => <circle key={i} cx={cx} cy={cy} r={r} />)}</g>
        <text x="50" y="68" textAnchor="middle" fontFamily="var(--font-han)" fontWeight="700" fontSize="48" fill="#fff">汉</text>
      </svg>
    </div>
  );
}
