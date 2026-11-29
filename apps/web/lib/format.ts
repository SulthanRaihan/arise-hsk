/** "Hari ini 14:05" / "Kemarin 09:12" / "27 Nov 18:40" */
export const when = (iso: string) => {
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 864e5);
  const time = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  if (days < 1 && new Date().getDate() === d.getDate()) return `Hari ini ${time}`;
  if (days < 2) return `Kemarin ${time}`;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) + ` ${time}`;
};
