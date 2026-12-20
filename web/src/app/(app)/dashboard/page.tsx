"use client";

import Link from "next/link";
import { useApp } from "@/components/app-context";
import { NeedVehicle } from "@/components/need-vehicle";
import { ErrorNote, PageHeader } from "@/components/ui";
import { qs } from "@/lib/api";
import { isoDate, km, monthLabel, one, PRESETS, rs } from "@/lib/format";
import { dueNext, fuelEconomy, inRange, latestKm, monthlyCost } from "@/lib/stats";
import { TAG_LABELS, type FuelLog, type ReminderStatus, type Report, type Service, type Trip } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { StatusPill } from "@/components/status-pill";

export default function DashboardPage() {
  return (
    <>
      <PageHeader title="Dashboard" sub="Totals, odometer and what is due next" right={<RangeName />} />
      <NeedVehicle>
        <Dashboard />
      </NeedVehicle>
    </>
  );
}

function RangeName() {
  const app = useApp();
  return <>{PRESETS.find((p) => p.id === app.preset)?.label}</>;
}

function Dashboard() {
  const app = useApp();
  const id = app.vehicle!.id;
  const { from, to } = app.range;
  const reportFrom = from ?? "2000-01-01";
  const reportTo = to ?? isoDate();

  const report = useApi<Report>(`/vehicles/${id}/reports` + qs({ from: reportFrom, to: reportTo }), app.version);
  const fuel = useApi<FuelLog[]>(`/vehicles/${id}/fuel`, app.version);
  const trips = useApi<Trip[]>(`/vehicles/${id}/trips`, app.version);
  const services = useApi<Service[]>(`/vehicles/${id}/services`, app.version);
  const statuses = useApi<ReminderStatus[]>(`/vehicles/${id}/reminders/status`, app.version);

  const r = report.data;
  const fuelAll = fuel.data ?? [];
  const fuelInRange = fuelAll.filter((f) => inRange(f.date, from, to));
  const econ = fuelEconomy(fuelInRange);
  const odometer = latestKm(fuelAll, trips.data ?? [], services.data ?? []);
  const next = dueNext(statuses.data ?? []);
  const kmPerL = r?.km_per_litre ? Number(r.km_per_litre) : econ.kmPerL;
  const distance = r && r.trip_km > 0 ? r.trip_km : econ.km || null;
  const costPerKm = r && r.trip_km > 0
    ? Number(r.fuel_cost_rs) / r.trip_km
    : econ.km > 0
      ? fuelInRange.filter((f) => f.km_since_last).reduce((a, f) => a + Number(f.value_rs), 0) / econ.km
      : null;

  const kpis = [
    { label: "Fuel bought", v: one(r?.fuel_litres ?? 0), unit: "L", hint: `${r?.fill_ups ?? 0} fills` },
    { label: "Fuel value", v: rs(r?.fuel_cost_rs ?? 0), unit: "", hint: "What you paid" },
    { label: "Distance", v: km(distance), unit: "km", hint: r && r.trip_km > 0 ? "From daily trips" : "From fuel odometer readings" },
    { label: "Fuel cost per km", v: costPerKm === null ? "–" : one(costPerKm), unit: "Rs", hint: "Average in range" },
    { label: "Average", v: kmPerL === null ? "–" : one(kmPerL), unit: "km/L", hint: "Average in range" },
    { label: "Service spend", v: rs(r?.service_cost_rs ?? 0), unit: "", hint: `${r?.service_count ?? 0} entries` },
  ];

  const months = monthlyCost(fuelAll, services.data ?? []);
  const maxMonth = Math.max(...months.map((m) => m.fuel + m.service), 0);
  const econFills = [...fuelAll].reverse().filter((f) => f.km_per_l).slice(-12);
  const maxEcon = Math.max(...econFills.map((f) => Number(f.km_per_l)), 0);

  return (
    <>
      <ErrorNote>{report.error ?? fuel.error}</ErrorNote>

      {/* Phone: odometer band */}
      <div className="flex items-end justify-between rounded-[18px] bg-ink p-4 text-white md:hidden">
        <div>
          <div className="text-xs text-[#98A2B3]">Odometer</div>
          <div className="num text-[34px] font-extrabold">{km(odometer ?? 0)} <span className="text-[15px] font-semibold text-[#98A2B3]">km</span></div>
        </div>
        <div className="text-right">
          <div className="text-xs text-[#98A2B3]">Average</div>
          <div className="text-[22px] font-bold text-amber-300">{kmPerL === null ? "–" : one(kmPerL)} km/L</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[repeat(auto-fit,minmax(150px,1fr))] sm:gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="card p-3 sm:p-4">
            <div className="lbl text-xs sm:text-[13px]">{k.label}</div>
            <div className="num mt-1 text-xl font-bold sm:mt-1.5 sm:text-[26px]">
              {k.v} <span className="text-sm font-semibold text-faint">{k.unit}</span>
            </div>
            <div className="mt-0.5 hidden text-xs text-faint sm:block">{k.hint}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-[18px]">
        <div className="card flex min-w-0 flex-[2_1_420px] flex-col gap-3">
          <div className="flex items-center justify-between"><h2 className="text-base font-bold">Monthly cost</h2><span className="text-xs text-faint">Fuel and service, Rs</span></div>
          {maxMonth === 0 ? (
            <div className="flex h-[200px] items-center justify-center rounded-[10px] border border-dashed border-line text-center text-sm text-muted">
              Add a fuel fill or service to see your monthly cost
            </div>
          ) : (
            <div className="flex h-[200px] items-end gap-3" role="img" aria-label="Monthly fuel and service cost for the last six months">
              {months.map((m) => {
                const total = m.fuel + m.service;
                return (
                  <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <span className="num text-[11px] text-faint">{total ? rs(total).replace("Rs ", "") : ""}</span>
                    <div className="flex w-full max-w-12 flex-col justify-end overflow-hidden rounded-t-md" style={{ height: `${(total / maxMonth) * 80}%` }}>
                      <div className="bg-amber-300" style={{ flex: m.service }} title={`Service ${rs(m.service)}`} />
                      <div className="bg-brand" style={{ flex: m.fuel }} title={`Fuel ${rs(m.fuel)}`} />
                    </div>
                    <span className="text-xs text-muted">{monthLabel(m.month)}</span>
                  </div>
                );
              })}
            </div>
          )}
          {maxMonth > 0 && (
            <div className="flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand" />Fuel</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-300" />Service</span>
            </div>
          )}
        </div>

        <div className="card flex flex-[1_1_260px] flex-col gap-3">
          <div className="hidden items-center justify-between md:flex"><h2 className="text-base font-bold">Odometer</h2><span className="text-xs text-faint">From your latest entry</span></div>
          <div className="num hidden items-center gap-1 text-[30px] font-bold md:flex">
            <span className="rounded-lg bg-ink px-2.5 py-1.5 text-white">{km(odometer ?? 0)}</span>
            <span className="ml-1 text-[15px] text-faint">km</span>
          </div>
          <div className="flex flex-col gap-2 md:border-t md:border-line md:pt-3">
            <div className="flex items-center justify-between"><h2 className="text-base font-bold">Due next</h2><Link href="/reminders" className="btn btn-sm">All reminders</Link></div>
            {next.length === 0 ? (
              <div className="text-sm text-muted">No reminder has a last service yet. Reminders start counting from your first service entry.</div>
            ) : (
              next.slice(0, 3).map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="font-semibold">{TAG_LABELS[s.item] ?? s.item}</span>
                  <StatusPill s={s} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-[18px]">
        <div className="card flex min-w-0 flex-[2_1_420px] flex-col gap-3">
          <div className="flex items-center justify-between"><h2 className="text-base font-bold">Fuel economy</h2><span className="text-xs text-faint">km per litre, each fill</span></div>
          {econFills.length < 1 ? (
            <div className="flex h-[140px] items-center justify-center border-b border-line-2 text-sm text-muted">Needs two fuel fills with odometer readings</div>
          ) : (
            <div className="flex h-[140px] items-end gap-2 border-b border-line-2" role="img" aria-label="km per litre for recent fills">
              {econFills.map((f) => (
                <div key={f.id} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="num text-[11px] text-faint">{one(f.km_per_l)}</span>
                  <div className="w-full max-w-10 rounded-t-md bg-brand/80" style={{ height: `${(Number(f.km_per_l) / maxEcon) * 80}%` }} title={f.date} />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="card flex flex-[1_1_260px] flex-col gap-2.5">
          <h2 className="text-base font-bold">Get started</h2>
          <button className="btn justify-start" onClick={() => app.openEntry("fuel")}>1. Add a fuel fill</button>
          <Link className="btn justify-start" href="/prices">2. Check today&apos;s fuel prices</Link>
          <Link className="btn justify-start" href="/photos">3. Import a notebook page</Link>
        </div>
      </div>
      <p className="text-[13px] text-faint">
        {PRESETS.find((p) => p.id === app.preset)?.label}: {r?.fill_ups ?? 0} fuel fills. Distance comes from daily trips, or from fuel odometer readings when there are no trips. Cost per km and km/L are averages over the range.
      </p>
    </>
  );
}
