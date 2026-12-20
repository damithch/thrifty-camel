"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { ErrorNote, Loading, PageHeader } from "@/components/ui";
import { qs } from "@/lib/api";
import { isoDate, km, niceDate, one, rs } from "@/lib/format";
import type { Report } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function ReportsPage() {
  const app = useApp();
  const [scope, setScope] = useState<"one" | "all">("one");
  // Dates typed here win until the range at the top is changed.
  const [custom, setCustom] = useState<{ preset: string; from: string; to: string } | null>(null);
  const own = custom && custom.preset === app.preset ? custom : null;
  const from = own?.from ?? app.range.from ?? "2020-01-01";
  const to = own?.to ?? app.range.to ?? isoDate();
  const setFrom = (v: string) => setCustom({ preset: app.preset, from: v, to });
  const setTo = (v: string) => setCustom({ preset: app.preset, from, to: v });

  const valid = from && to && from <= to;
  const path =
    !valid ? null : scope === "one" && app.vehicle ? `/vehicles/${app.vehicle.id}/reports${qs({ from, to })}` : scope === "all" ? `/reports${qs({ from, to })}` : null;
  const report = useApi<Report>(path, app.version);
  const r = report.data;

  const rows: [string, string][] = r
    ? [
        ["Fuel bought", `${one(r.fuel_litres)} L in ${r.fill_ups} fills`],
        ["Fuel cost", rs(r.fuel_cost_rs)],
        ["Trip distance", `${km(r.trip_km)} km over ${r.trip_count} trip days`],
        ["Service cost", `${rs(r.service_cost_rs)} for ${r.service_count} entries`],
        ["Total cost", rs(r.total_cost_rs)],
        ["Average", r.km_per_litre ? `${one(r.km_per_litre)} km/L` : "Needs trips and fuel in the range"],
        ["Cost per km (fuel and service)", r.cost_per_km_rs ? `Rs ${one(r.cost_per_km_rs)}` : "Needs trips in the range"],
      ]
    : [];

  return (
    <>
      <PageHeader title="Reports" sub="Totals for any dates you choose" />
      <div className="card flex flex-wrap items-end gap-3">
        <label className="field">From<input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="field">To<input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <div className="seg" role="group" aria-label="Vehicles">
          <button className="seg-btn" aria-pressed={scope === "one"} onClick={() => setScope("one")}>{app.vehicle?.name ?? "This vehicle"}</button>
          <button className="seg-btn" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All my vehicles</button>
        </div>
        <button className="btn" onClick={() => window.print()}>Print</button>
      </div>
      {!valid && <ErrorNote>The From date must be on or before the To date.</ErrorNote>}
      <ErrorNote>{report.error}</ErrorNote>
      {scope === "one" && !app.vehicle && app.vehiclesLoaded ? (
        <p className="text-sm text-muted">Add a vehicle first, or pick All my vehicles.</p>
      ) : report.loading && !r ? (
        <Loading />
      ) : r ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Total cost", rs(r.total_cost_rs)],
              ["Fuel cost", rs(r.fuel_cost_rs)],
              ["Service cost", rs(r.service_cost_rs)],
              ["Trip distance", `${km(r.trip_km)} km`],
            ].map(([l, v]) => (
              <div key={l} className="card p-4">
                <div className="lbl">{l}</div>
                <div className="num mt-1.5 text-2xl font-bold">{v}</div>
              </div>
            ))}
          </div>
          <div className="card overflow-hidden p-0">
            <div className="border-b border-line px-4 py-3 text-sm text-muted">
              {scope === "all" ? "All my vehicles" : app.vehicle?.name}, {niceDate(r.from)} to {niceDate(r.to)} (both days included)
            </div>
            <table className="tbl">
              <tbody>
                {rows.map(([k, v]) => (
                  <tr key={k}>
                    <th scope="row" className="w-1/2 bg-white">{k}</th>
                    <td className="num">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </>
  );
}
