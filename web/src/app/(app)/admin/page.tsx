"use client";

import Link from "next/link";
import { useApp } from "@/components/app-context";
import { ErrorNote, Loading, PageHeader } from "@/components/ui";
import { km } from "@/lib/format";
import type { AdminStats } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function AdminPage() {
  const app = useApp();
  const isAdmin = app.user?.role === "super_admin";
  const stats = useApi<AdminStats>(isAdmin ? "/admin/stats" : null, app.version);

  if (!app.user) return <Loading />;
  if (!isAdmin)
    return (
      <>
        <PageHeader title="System overview" />
        <div className="card text-muted">This page is only for the super admin. <Link className="font-semibold text-brand-dark underline" href="/dashboard">Back to your dashboard</Link></div>
      </>
    );

  const s = stats.data;
  const cards: [string, number | undefined][] = [
    ["Accounts", s?.users],
    ["Vehicles", s?.vehicles],
    ["Fuel fills", s?.fuel_logs],
    ["Trip days", s?.trips],
    ["Service entries", s?.services],
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-bold tracking-wider text-brand-dark">SUPER ADMIN</span>
      </div>
      <PageHeader title="System overview" sub="Every account, vehicle and entry across thrifty-camel" />
      <ErrorNote>{stats.error}</ErrorNote>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))]">
        {cards.map(([l, v]) => (
          <div key={l} className="card p-4">
            <div className="lbl">{l}</div>
            <div className="num mt-1.5 text-[26px] font-bold">{v === undefined ? "…" : km(v)}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="card flex min-w-0 flex-[2_1_480px] flex-col gap-2">
          <h2 className="text-base font-bold">Accounts</h2>
          <p className="text-sm text-muted">
            A list of accounts with plans and last active dates needs a new backend route (for example GET /api/admin/users). The counts above are live.
          </p>
        </div>
        <div className="card flex flex-[1_1_260px] flex-col gap-2.5">
          <h2 className="text-base font-bold">Admin jobs</h2>
          <Link href="/prices" className="btn justify-start">Update fuel prices</Link>
        </div>
      </div>
    </>
  );
}
