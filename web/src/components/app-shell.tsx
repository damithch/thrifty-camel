"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { ReactNode } from "react";
import { session } from "@/lib/api";
import { PRESETS } from "@/lib/format";
import { useApp } from "./app-context";
import { EntryDialog } from "./entry-dialog";
import { VehicleDialog } from "./vehicle-dialog";
import { Logo, LogoMark } from "./logo";
import { IconCamera, IconCar, IconChart, IconCoins, IconFuel, IconHome, IconLogs, IconMore, IconPlus, IconShield, IconWrench } from "./icons";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: IconHome },
  { href: "/logs", label: "Logs", icon: IconLogs },
  { href: "/reminders", label: "Reminders", icon: IconWrench },
  { href: "/reports", label: "Reports", icon: IconChart },
  { href: "/running-cost", label: "Running cost", icon: IconCoins },
  { href: "/photos", label: "Notebook photos", icon: IconCamera },
  { href: "/prices", label: "Fuel prices", icon: IconFuel },
  { href: "/vehicles", label: "Vehicles", icon: IconCar },
];

export function AppShell({ children }: { children: ReactNode }) {
  const app = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [moreOpen, setMoreOpen] = useState(false);
  const isAdmin = app.user?.role === "super_admin";
  const nav = isAdmin ? [...NAV, { href: "/admin", label: "Super admin", icon: IconShield }] : NAV;
  const showTopBar = !pathname.startsWith("/admin") && !pathname.startsWith("/vehicles") && !pathname.startsWith("/prices");

  async function logOut() {
    await session("logout").catch(() => {});
    router.replace("/login");
    router.refresh();
  }

  const initials = (app.user?.name ?? "You")
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen">
      {/* Sidebar: computers and tablets */}
      <aside className="sticky top-0 hidden h-screen w-[236px] shrink-0 flex-col gap-4 border-r border-line bg-white px-3 py-[18px] md:flex">
        <div className="px-1.5"><Logo /></div>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="nav-item" aria-current={pathname.startsWith(n.href) ? "page" : undefined}>
              <n.icon className="h-[18px] w-[18px]" />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-1.5 border-t border-line pt-3">
          {app.user && (
            <div className="px-1.5 text-[13px]">
              <div className="truncate font-semibold">{app.user.name}</div>
              <div className="truncate text-faint">{app.user.email}</div>
            </div>
          )}
          <button className="btn btn-sm" onClick={logOut}>Log out</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col pb-24 md:pb-0">
        {/* Phone header */}
        <div className="flex items-center justify-between gap-2 px-4 pt-4 md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <LogoMark />
            <VehiclePicker compact />
          </div>
          <span className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-line text-xs font-bold text-muted" aria-label="Account">
            {initials}
          </span>
        </div>

        {/* Top bar: computers and tablets */}
        {showTopBar && (
          <div className="hidden flex-wrap items-center justify-between gap-2.5 border-b border-line bg-white px-[clamp(16px,3vw,32px)] py-3 md:flex">
            <div className="flex flex-wrap items-center gap-2">
              <VehiclePicker />
              <RangePicker />
            </div>
            <div className="flex items-center gap-2">
              <button className="btn btn-primary" onClick={() => app.openEntry()} disabled={!app.vehicle}>
                + Add entry
              </button>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-chip text-[13px] font-bold text-muted" aria-label="Account">
                {initials}
              </span>
            </div>
          </div>
        )}
        {showTopBar && (
          <div className="flex gap-1.5 overflow-x-auto px-4 pt-3 md:hidden">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                aria-pressed={app.preset === p.id}
                onClick={() => app.setPreset(p.id)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[13px] font-semibold ${app.preset === p.id ? "border-ink bg-ink text-white" : "border-line bg-white"}`}
              >
                {p.short}
              </button>
            ))}
          </div>
        )}

        <main className="flex flex-col gap-[18px] px-4 pb-12 pt-4 md:px-[clamp(16px,3vw,32px)] md:pt-6">
          {app.ready ? children : <p className="py-10 text-center text-sm text-faint">Loading…</p>}
        </main>
      </div>

      {/* Bottom tab bar: phones */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 flex h-[74px] items-center justify-around border-t border-line bg-white px-1.5 md:hidden">
        <TabLink href="/dashboard" label="Home" icon={IconHome} active={pathname.startsWith("/dashboard")} />
        <TabLink href="/logs" label="Logs" icon={IconLogs} active={pathname.startsWith("/logs")} />
        <button
          aria-label="Add entry"
          onClick={() => (app.vehicle ? app.openEntry() : app.openVehicleDialog())}
          className="-mt-6 flex h-[54px] w-[54px] items-center justify-center rounded-full bg-brand text-white shadow-[0_10px_20px_-8px_rgba(180,83,9,0.6)]"
        >
          <IconPlus className="h-6 w-6" />
        </button>
        <TabLink href="/reminders" label="Reminders" icon={IconWrench} active={pathname.startsWith("/reminders")} />
        <button
          onClick={() => setMoreOpen(true)}
          className={`flex min-h-11 flex-col items-center gap-0.5 text-[11px] font-semibold ${moreOpen ? "text-brand" : "text-faint"}`}
        >
          <IconMore />
          More
        </button>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-ink/50 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="w-full rounded-t-[18px] bg-white p-4 pb-8" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="More">
            <div className="mb-2 px-1 text-[13px] text-faint">{app.user?.email}</div>
            <div className="flex flex-col gap-0.5">
              {nav.filter((n) => !["/dashboard", "/logs", "/reminders"].includes(n.href)).map((n) => (
                <Link key={n.href} href={n.href} className="nav-item" onClick={() => setMoreOpen(false)} aria-current={pathname.startsWith(n.href) ? "page" : undefined}>
                  <n.icon className="h-[18px] w-[18px]" />
                  {n.label}
                </Link>
              ))}
              <button className="nav-item" onClick={logOut}>Log out</button>
            </div>
          </div>
        </div>
      )}

      {app.ready && app.entry && <EntryDialog />}
      {app.vehicleDialog && <VehicleDialog />}
    </div>
  );
}

function TabLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: typeof IconHome; active: boolean }) {
  return (
    <Link href={href} className={`flex min-h-11 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? "text-brand" : "text-faint"}`} aria-current={active ? "page" : undefined}>
      <Icon />
      {label}
    </Link>
  );
}

const ADD = "__add__";

export function VehiclePicker({ compact }: { compact?: boolean }) {
  const app = useApp();
  if (app.vehiclesLoaded && app.vehicles.length === 0) {
    return (
      <button className={compact ? "min-h-11 truncate font-bold" : "btn"} onClick={() => app.openVehicleDialog()}>
        + Add your first vehicle
      </button>
    );
  }
  return (
    <select
      aria-label="Vehicle"
      className={compact ? "min-h-11 max-w-[220px] truncate border-0 bg-transparent font-bold" : "input w-auto min-w-[210px]"}
      value={app.vehicle?.id ?? ""}
      onChange={(e) => (e.target.value === ADD ? app.openVehicleDialog() : app.selectVehicle(e.target.value))}
    >
      {app.vehicles.map((v) => (
        <option key={v.id} value={v.id}>
          {v.name}{v.plate ? ` · ${v.plate}` : ""}
        </option>
      ))}
      <option value={ADD}>+ Add a vehicle</option>
    </select>
  );
}

export function RangePicker() {
  const app = useApp();
  return (
    <div className="seg" role="group" aria-label="Date range">
      {PRESETS.map((p) => (
        <button key={p.id} className="seg-btn" aria-pressed={app.preset === p.id} onClick={() => app.setPreset(p.id)}>
          {p.label}
        </button>
      ))}
    </div>
  );
}
