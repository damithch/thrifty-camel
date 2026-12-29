"use client";

import { useState } from "react";
import { useApp, type EntryTab } from "@/components/app-context";
import { NeedVehicle } from "@/components/need-vehicle";
import { RowActions } from "@/components/row-actions";
import { Empty, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { km, niceDate, one, PRESETS, rs, rs2 } from "@/lib/format";
import { fuelLabel, TAG_LABELS, type FuelLog, type RunningCost, type Service, type Trip } from "@/lib/types";
import { useApi } from "@/lib/use-api";

const TABS: { id: EntryTab; label: string }[] = [
  { id: "fuel", label: "Fuel" },
  { id: "trips", label: "Daily trips" },
  { id: "svc", label: "Service" },
];

export default function LogsPage() {
  const app = useApp();
  return (
    <>
      <PageHeader title="Logs" sub="Fuel fills, daily trips and service" right={PRESETS.find((p) => p.id === app.preset)?.label} />
      <NeedVehicle>
        <Logs />
      </NeedVehicle>
    </>
  );
}

function Logs() {
  const app = useApp();
  const [tab, setTab] = useState<EntryTab>("fuel");
  const [actionError, setActionError] = useState<string | null>(null);
  const id = app.vehicle!.id;
  const range = qs({ from: app.range.from, to: app.range.to });
  const fuel = useApi<FuelLog[]>(tab === "fuel" ? `/vehicles/${id}/fuel${range}` : null, app.version);
  const trips = useApi<Trip[]>(tab === "trips" ? `/vehicles/${id}/trips${range}` : null, app.version);
  const svc = useApi<Service[]>(tab === "svc" ? `/vehicles/${id}/services${range}` : null, app.version);
  // Running cost of each trip (km x the vehicle's cost per km), shown once cost items are set up.
  const running = useApi<RunningCost>(tab === "trips" ? `/vehicles/${id}/running-cost${range}` : null, app.version);
  const tripCost = new Map((running.data?.trips ?? []).map((t) => [t.id, t.cost_rs]));
  const showCost = Number(running.data?.rate_per_km_rs ?? 0) > 0;

  async function remove(path: string) {
    setActionError(null);
    try {
      await api(path, { method: "DELETE" });
      app.bump();
    } catch (e) {
      setActionError((e as Error).message);
    }
  }

  const current = tab === "fuel" ? fuel : tab === "trips" ? trips : svc;
  const summary =
    tab === "fuel"
      ? `${fuel.data?.length ?? 0} fills · ${rs((fuel.data ?? []).reduce((a, f) => a + Number(f.value_rs), 0))} in range`
      : tab === "trips"
        ? `${trips.data?.length ?? 0} days · ${km((trips.data ?? []).reduce((a, t) => a + t.km, 0))} km in range`
        : `${svc.data?.length ?? 0} entries · ${rs((svc.data ?? []).reduce((a, s) => a + Number(s.cost_rs), 0))} in range`;
  const addLabel = { fuel: "+ Add fuel fill", trips: "+ Add trip day", svc: "+ Add service" }[tab];
  const empty = { fuel: "No fuel fills in this date range", trips: "No trip days in this date range", svc: "No service entries in this date range" }[tab];

  return (
    <div className="card overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-4 py-3.5">
        <div className="seg" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" className="seg-btn" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-[13px] text-faint">{summary}</span>
          <button className="btn btn-primary" onClick={() => app.openEntry(tab)}>{addLabel}</button>
        </div>
      </div>
      {(actionError || current.error) && <div className="p-4"><ErrorNote>{actionError ?? current.error}</ErrorNote></div>}
      {current.loading && !current.data ? (
        <Loading />
      ) : (current.data?.length ?? 0) === 0 ? (
        <Empty title={empty}>Pick another date range at the top, or add an entry.</Empty>
      ) : (
        <div className="overflow-x-auto">
          {tab === "fuel" && (
            <table className="tbl min-w-[880px]">
              <thead>
                <tr>
                  <th scope="col">Date</th><th scope="col">Station</th><th scope="col">Fuel</th>
                  <th scope="col" className="r">Odometer</th><th scope="col" className="r">Km since last</th>
                  <th scope="col" className="r">Value Rs</th><th scope="col" className="r">Price/L</th>
                  <th scope="col" className="r">Litres</th><th scope="col" className="r">km/L</th><th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {(fuel.data ?? []).map((f) => (
                  <tr key={f.id}>
                    <td className="whitespace-nowrap">{niceDate(f.date)}</td>
                    <td>{f.station ?? "–"}</td>
                    <td className="whitespace-nowrap">{fuelLabel(f.fuel_type)}</td>
                    <td className="r num">{km(f.odometer_km)}</td>
                    <td className="r num">{km(f.km_since_last)}</td>
                    <td className="r num">{rs2(f.value_rs)}</td>
                    <td className="r num" title={f.price_source === "manual" ? "Typed in" : "From fuel prices by date"}>
                      {rs2(f.price_per_l)}{f.price_source === "manual" ? "*" : ""}
                    </td>
                    <td className="r num">{rs2(f.litres)}</td>
                    <td className="r num">{one(f.km_per_l)}</td>
                    <td><RowActions onEdit={() => app.openEntry("fuel", { tab: "fuel", item: f })} onDelete={() => remove(`/fuel/${f.id}`)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "trips" && (
            <table className="tbl min-w-[640px]">
              <thead>
                <tr>
                  <th scope="col">Date</th><th scope="col">Route</th><th scope="col" className="r">Start km</th>
                  <th scope="col" className="r">Day-end km</th><th scope="col" className="r">Km that day</th>
                  {showCost && <th scope="col" className="r">Km to Rs</th>}
                  <th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {(trips.data ?? []).map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap">{niceDate(t.date)}</td>
                    <td>{t.route ?? "–"}</td>
                    <td className="r num">{km(t.odometer_start_km)}</td>
                    <td className="r num">{km(t.odometer_end_km)}</td>
                    <td className="r num font-semibold">{km(t.km)}</td>
                    {showCost && <td className="r num">{rs2(tripCost.get(t.id) ?? null)}</td>}
                    <td><RowActions onEdit={() => app.openEntry("trips", { tab: "trips", item: t })} onDelete={() => remove(`/trips/${t.id}`)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "svc" && (
            <table className="tbl min-w-[760px]">
              <thead>
                <tr>
                  <th scope="col">Date</th><th scope="col" className="r">Odometer</th><th scope="col">Work done</th>
                  <th scope="col">Reminder items</th><th scope="col">Place</th><th scope="col" className="r">Cost Rs</th><th scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {(svc.data ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap">{niceDate(s.date)}</td>
                    <td className="r num">{km(s.odometer_km)}</td>
                    <td>{s.work_done}</td>
                    <td>
                      <span className="flex flex-wrap gap-1">
                        {s.tags.length === 0 ? "–" : s.tags.map((t) => <span key={t} className="rounded-md bg-chip px-1.5 py-0.5 text-xs">{TAG_LABELS[t] ?? t}</span>)}
                      </span>
                    </td>
                    <td>{s.place ?? "–"}</td>
                    <td className="r num">{rs2(s.cost_rs)}</td>
                    <td><RowActions onEdit={() => app.openEntry("svc", { tab: "svc", item: s })} onDelete={() => remove(`/services/${s.id}`)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {tab === "trips" && showCost && (trips.data?.length ?? 0) > 0 && (
        <p className="px-4 py-3 text-xs text-faint">Km to Rs uses Rs {rs2(running.data!.rate_per_km_rs)} a km from Running cost.</p>
      )}
      {tab === "fuel" && (fuel.data?.length ?? 0) > 0 && (
        <p className="px-4 py-3 text-xs text-faint">* Price typed in for that fill. Others come from fuel prices by date.</p>
      )}
    </div>
  );
}
