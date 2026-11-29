"use client";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, type Me } from "@/lib/api";
import { useSession } from "@/lib/auth-client";

type Ctx = { me: Me | null; refresh: () => Promise<void>; patch: (p: Partial<Me>) => void };
const MeContext = createContext<Ctx>({ me: null, refresh: async () => {}, patch: () => {} });
export const useMe = () => useContext(MeContext);

/** Guards a page: redirects to /login without a session, then loads /me for the header. */
export function MeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: session, isPending } = useSession();
  const [me, setMe] = useState<Me | null>(null);

  const refresh = useCallback(async () => {
    try { setMe(await api<Me>("/me")); }
    catch (e) { if (e instanceof ApiError && e.status === 401) router.replace("/login"); }
  }, [router]);

  useEffect(() => {
    if (isPending) return;
    if (!session) router.replace("/login");
    else void refresh();
  }, [isPending, session, refresh, router]);

  const patch = useCallback((p: Partial<Me>) => setMe((m) => (m ? { ...m, ...p } : m)), []);
  if (isPending || !session) return <div className="grid-bg" />;
  return <MeContext.Provider value={{ me, refresh, patch }}>{children}</MeContext.Provider>;
}
