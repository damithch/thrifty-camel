"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { session } from "@/lib/api";
import { LogoMark } from "./logo";
import { ErrorNote } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await session(mode, signup ? { name, email, password } : { email, password });
      const next = new URLSearchParams(window.location.search).get("next");
      // Only follow a path on this site, never a full address.
      router.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-8">
      <form onSubmit={submit} className="card flex w-full max-w-[420px] flex-col gap-3.5 p-8 shadow-[0_24px_48px_-28px_rgba(16,24,40,0.3)]">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2"><LogoMark /><b>thrifty-camel</b></span>
          <Link href="/" className="btn btn-sm">Back</Link>
        </div>
        <h1 className="text-[26px] font-extrabold">{signup ? "Create your account" : "Log in"}</h1>
        <p className="text-muted">{signup ? "Free for one vehicle. Your log is private to your account." : "Welcome back."}</p>
        {signup && (
          <label className="field">Full name<input className="input" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} /></label>
        )}
        <label className="field">Email<input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">
          Password
          <input
            className="input"
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            minLength={signup ? 8 : undefined}
            required
            placeholder={signup ? "At least 8 characters" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <ErrorNote>{error}</ErrorNote>
        <button className="btn btn-primary min-h-[46px]" disabled={busy}>
          {busy ? "One moment…" : signup ? "Create account" : "Log in"}
        </button>
        <p className="text-center text-sm text-muted">
          {signup ? "Already have an account? " : "New here? "}
          <Link href={signup ? "/login" : "/signup"} className="font-semibold text-brand-dark underline">
            {signup ? "Log in" : "Create an account"}
          </Link>
        </p>
      </form>
    </div>
  );
}
