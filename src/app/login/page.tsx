"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AudioLines, Lock, User } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user, password }),
    });
    setLoading(false);
    if (res.ok) router.replace("/");
    else setError("usuário ou senha não conferem");
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden">
      <div
        className="absolute inset-0"
        style={{ background: "radial-gradient(120% 90% at 50% 15%, #1B3F3A 0%, #0A0A0B 70%)" }}
      />
      <form
        onSubmit={submit}
        className="bg-surface border-line relative w-[400px] rounded-2xl border p-9 shadow-2xl"
      >
        <div className="flex items-center justify-center gap-2.5">
          <AudioLines className="text-accent size-7" />
          <span className="text-2xl font-bold tracking-tight">Som</span>
        </div>
        <h1 className="mt-5 text-center text-base font-semibold">Sua música, seu servidor</h1>
        <p className="text-muted mt-1.5 text-center text-[12.5px]">entre com a conta do seu Navidrome</p>

        <label htmlFor="user" className="text-muted mt-6 block text-xs font-semibold">
          Usuário
        </label>
        <div className="bg-elevated border-line mt-1.5 flex items-center gap-2.5 rounded-lg border px-3.5 py-3">
          <User className="text-muted size-4" />
          <input
            id="user"
            value={user}
            onChange={(event) => setUser(event.target.value)}
            autoComplete="username"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        <label htmlFor="password" className="text-muted mt-4 block text-xs font-semibold">
          Senha
        </label>
        <div className="bg-elevated border-line mt-1.5 flex items-center gap-2.5 rounded-lg border px-3.5 py-3">
          <Lock className="text-muted size-4" />
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="current-password"
            className="w-full bg-transparent text-sm outline-none"
          />
        </div>

        {error && <p className="text-danger mt-3 text-xs">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="bg-accent text-accent-ink mt-6 w-full rounded-full py-3 text-sm font-bold disabled:opacity-60"
        >
          {loading ? "entrando…" : "Entrar"}
        </button>
        <p className="text-muted mt-4 text-center text-[11px]">
          o servidor fica no seu homelab · nada sai daqui
        </p>
      </form>
    </main>
  );
}
