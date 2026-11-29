"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Figma } from "@/components/Figma";
import { Logo } from "@/components/Logo";
import { signIn, signUp, useSession } from "@/lib/auth-client";

const ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Email atau password salah.",
  USER_ALREADY_EXISTS: "Email ini sudah terdaftar. Silakan masuk.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "Email ini sudah terdaftar. Silakan masuk.",
  PASSWORD_TOO_SHORT: "Password minimal 8 karakter.",
  INVALID_EMAIL: "Format email tidak valid.",
};

export default function LoginPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (session) router.replace("/"); }, [session, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setBusy(true);
    const res = mode === "in"
      ? await signIn.email({ email, password })
      : await signUp.email({ email, password, name: name.trim() || email.split("@")[0]! });
    setBusy(false);
    if (res.error) setError(ERRORS[res.error.code ?? ""] ?? res.error.message ?? "Terjadi kesalahan. Coba lagi.");
    else router.replace("/");
  }

  return (
    <main className="page">
      <div className="grid-bg" />
      <div className="center rise">
        <Logo intro style={{ width: "min(300px, 70vw)" }} />
        <form onSubmit={submit} style={{ width: "min(420px, 100%)" }}>
          <Figma className="auth-card" tilt="-1.5deg">
            <h1>{mode === "in" ? "Masuk" : "Daftar akun"}</h1>
            {mode === "up" && (
              <label className="field">Nama
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Nama kamu" />
              </label>
            )}
            <label className="field">Email
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            </label>
            <label className="field">Password
              <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "in" ? "current-password" : "new-password"} />
            </label>
            <p className="err" role="alert">{error}</p>
            <button className="big-pill dark sticker" disabled={busy} style={{ ["--shadow" as string]: "var(--pink-100)" }}>
              {busy ? "Sebentar…" : mode === "in" ? "Masuk" : "Daftar"}
            </button>
            <p className="switch">
              {mode === "in" ? "Belum punya akun? " : "Sudah punya akun? "}
              <button type="button" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(""); }}>
                {mode === "in" ? "Daftar" : "Masuk"}
              </button>
            </p>
          </Figma>
        </form>
      </div>
    </main>
  );
}
