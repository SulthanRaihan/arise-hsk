/** Tilted box with Figma-style selection handles (from the prototype) */
export function Figma({ children, className = "", tilt, style }: { children: React.ReactNode; className?: string; tilt?: string; style?: React.CSSProperties }) {
  return (
    <div className={`figma ${className}`} style={{ ...(tilt ? { ["--tilt" as string]: tilt } : {}), ...style }}>
      <i className="h" /><i className="h" /><i className="h" /><i className="h" />
      {children}
    </div>
  );
}
