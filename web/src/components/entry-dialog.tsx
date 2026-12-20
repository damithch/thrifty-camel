"use client";

import { useEffect, useState } from "react";
import { api, qs } from "@/lib/api";
import { isoDate, rs2 } from "@/lib/format";
import { FUEL_TYPES, TAG_LABELS, type CurrentPrices, type FuelLog, type Service, type Trip } from "@/lib/types";
import { useApp, type EntryTab } from "./app-context";
import { ErrorNote, Modal, numOrNull } from "./ui";

const TABS: { id: EntryTab; label: string; title: string }[] = [
  { id: "fuel", label: "Fuel", title: "fuel fill" },
  { id: "trips", label: "Daily trips", title: "trip day" },
  { id: "svc", label: "Service", title: "service entry" },
];

/** One dialog for adding or editing a fuel fill, a trip day or a service entry. */
export function EntryDialog() {
  const app = useApp();
  const edit = app.entry?.edit;
  const [tab, setTab] = useState<EntryTab>(app.entry?.tab ?? "fuel");
  const vehicle = app.vehicle;
  const t = TABS.find((x) => x.id === tab)!;

  if (!vehicle) return null;

  return (
    <Modal title={`${edit ? "Edit" : "Add"} ${t.title}`} onClose={app.closeEntry}>
      {!edit && (
        <div className="seg justify-self-start" role="tablist">
          {TABS.map((x) => (
            <button key={x.id} role="tab" className="seg-btn" aria-selected={tab === x.id} onClick={() => setTab(x.id)}>
              {x.label}
            </button>
          ))}
        </div>
      )}
      <p className="text-[13px] text-faint">For {vehicle.name}{vehicle.plate ? ` · ${vehicle.plate}` : ""}</p>
      {tab === "fuel" && <FuelForm vehicleId={vehicle.id} defaultFuel={vehicle.default_fuel_type} item={edit?.tab === "fuel" ? edit.item : undefined} />}
      {tab === "trips" && <TripForm vehicleId={vehicle.id} item={edit?.tab === "trips" ? edit.item : undefined} />}
      {tab === "svc" && <ServiceForm vehicleId={vehicle.id} item={edit?.tab === "svc" ? edit.item : undefined} />}
    </Modal>
  );
}

function useSave() {
  const app = useApp();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      app.bump();
      app.closeEntry();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return { error, setError, busy, run };
}

function Buttons({ busy }: { busy: boolean }) {
  const app = useApp();
  return (
    <div className="flex justify-end gap-2">
      <button type="button" className="btn" onClick={app.closeEntry}>Cancel</button>
      <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}

/** Highest odometer reading in the vehicle's fuel and trip logs, to start a new trip from. */
function useLatestKm(vehicleId: string, skip: boolean) {
  const [latest, setLatest] = useState<number | null>(null);
  useEffect(() => {
    if (skip) return;
    Promise.all([api<FuelLog[]>(`/vehicles/${vehicleId}/fuel`), api<Trip[]>(`/vehicles/${vehicleId}/trips`)])
      .then(([f, t]) => {
        const all = [...f.map((x) => x.odometer_km), ...t.map((x) => x.odometer_end_km)];
        setLatest(all.length ? Math.max(...all) : null);
      })
      .catch(() => {});
  }, [vehicleId, skip]);
  return latest;
}

function FuelForm({ vehicleId, defaultFuel, item }: { vehicleId: string; defaultFuel: string; item?: FuelLog }) {
  const [date, setDate] = useState(item?.date ?? isoDate());
  const [station, setStation] = useState(item?.station ?? "");
  const [odo, setOdo] = useState(item ? String(item.odometer_km) : "");
  const [value, setValue] = useState(item ? String(Number(item.value_rs)) : "");
  const [fuel, setFuel] = useState<string>(item?.fuel_type ?? defaultFuel);
  const [price, setPrice] = useState(item?.price_source === "manual" ? String(Number(item.price_per_l)) : "");
  const [litres, setLitres] = useState("");
  const [tablePrice, setTablePrice] = useState<string | null | undefined>(undefined);
  const s = useSave();

  useEffect(() => {
    if (!date) return;
    let live = true;
    api<CurrentPrices>("/fuel-prices/current" + qs({ date }))
      .then((p) => live && setTablePrice(p.prices.find((x) => x.fuel_type === fuel)?.price_rs ?? null))
      .catch(() => live && setTablePrice(null));
    return () => {
      live = false;
    };
  }, [date, fuel]);

  const v = numOrNull(value);
  const usePrice = numOrNull(price) ?? (tablePrice ? Number(tablePrice) : null);
  const preview = v && usePrice && !numOrNull(litres) ? (v / usePrice).toFixed(2) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const odometer = numOrNull(odo);
    const pr = numOrNull(price);
    const lt = numOrNull(litres);
    if (odometer === null || Number.isNaN(odometer)) return s.setError("Enter the odometer reading");
    if (v === null && lt === null) return s.setError("Enter the rupees you paid");
    const body = {
      date,
      station: station || null,
      odometer_km: Math.round(odometer),
      fuel_type: fuel,
      value_rs: v,
      price_per_l: pr,
      litres: lt,
    };
    s.run(() =>
      item ? api(`/fuel/${item.id}`, { method: "PUT", body }) : api(`/vehicles/${vehicleId}/fuel`, { method: "POST", body }),
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <label className="field">Date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">Fuel type
          <select className="input" value={fuel} onChange={(e) => setFuel(e.target.value)}>
            {FUEL_TYPES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
      </div>
      <label className="field">Fuel station<input className="input" value={station} onChange={(e) => setStation(e.target.value)} placeholder="e.g. Malabe" /></label>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="field">Odometer km<input className="input" inputMode="numeric" required value={odo} onChange={(e) => setOdo(e.target.value)} /></label>
        <label className="field">Value Rs<input className="input" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="What you paid" /></label>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="field">Price per litre (optional)
          <input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder={tablePrice ? `Rs ${rs2(tablePrice)} on that day` : "From price table"} />
        </label>
        <label className="field">Litres (optional)<input className="input" inputMode="decimal" value={litres} onChange={(e) => setLitres(e.target.value)} placeholder={preview ? `About ${preview}` : "Worked out"} /></label>
      </div>
      <p className="text-[13px] text-faint">
        {tablePrice === null && !price
          ? "No pump price is saved for this fuel on that date, so type the price per litre."
          : preview
            ? `About ${preview} L at Rs ${rs2(usePrice)} a litre.`
            : "Litres are worked out from the rupees and the price on that date."}
      </p>
      <ErrorNote>{s.error}</ErrorNote>
      <Buttons busy={s.busy} />
    </form>
  );
}

function TripForm({ vehicleId, item }: { vehicleId: string; item?: Trip }) {
  const latest = useLatestKm(vehicleId, !!item);
  const [date, setDate] = useState(item?.date ?? isoDate());
  const [route, setRoute] = useState(item?.route ?? "");
  // null until typed: shows the latest reading as the starting point.
  const [typedStart, setStart] = useState<string | null>(item ? String(item.odometer_start_km) : null);
  const start = typedStart ?? (latest !== null ? String(latest) : "");
  const [end, setEnd] = useState(item ? String(item.odometer_end_km) : "");
  const s = useSave();

  const a = numOrNull(start);
  const b = numOrNull(end);
  const dist = a !== null && b !== null && b >= a ? b - a : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (a === null || b === null || Number.isNaN(a) || Number.isNaN(b)) return s.setError("Enter both odometer readings");
    if (b < a) return s.setError("The day-end reading must be at least the start reading");
    const body = { date, route: route || null, odometer_start_km: Math.round(a), odometer_end_km: Math.round(b) };
    s.run(() =>
      item ? api(`/trips/${item.id}`, { method: "PUT", body }) : api(`/vehicles/${vehicleId}/trips`, { method: "POST", body }),
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <label className="field">Date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <label className="field">Route<input className="input" value={route} onChange={(e) => setRoute(e.target.value)} placeholder="e.g. Home - Malabe" /></label>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="field">Start odometer km<input className="input" inputMode="numeric" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="field">Day-end odometer km<input className="input" inputMode="numeric" required value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </div>
      <p className="text-[13px] text-faint">{dist !== null ? `${dist.toLocaleString("en-LK")} km that day.` : "Start fills in from your latest reading."}</p>
      <ErrorNote>{s.error}</ErrorNote>
      <Buttons busy={s.busy} />
    </form>
  );
}

function ServiceForm({ vehicleId, item }: { vehicleId: string; item?: Service }) {
  const [date, setDate] = useState(item?.date ?? isoDate());
  const [odo, setOdo] = useState(item ? String(item.odometer_km) : "");
  const [cost, setCost] = useState(item ? String(Number(item.cost_rs)) : "");
  const [work, setWork] = useState(item?.work_done ?? "");
  const [place, setPlace] = useState(item?.place ?? "");
  const [tags, setTags] = useState<string[]>(item?.tags ?? []);
  const s = useSave();

  function toggle(tag: string) {
    setTags((cur) => (cur.includes(tag) ? cur.filter((x) => x !== tag) : [...cur, tag]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const o = numOrNull(odo);
    const c = numOrNull(cost) ?? 0;
    if (o === null || Number.isNaN(o)) return s.setError("Enter the odometer reading");
    if (Number.isNaN(c)) return s.setError("Enter the cost as a number");
    const body = { date, odometer_km: Math.round(o), cost_rs: c, work_done: work, place: place || null, tags };
    s.run(() =>
      item ? api(`/services/${item.id}`, { method: "PUT", body }) : api(`/vehicles/${vehicleId}/services`, { method: "POST", body }),
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-3">
      <label className="field">Date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-2.5">
        <label className="field">Odometer km<input className="input" inputMode="numeric" required value={odo} onChange={(e) => setOdo(e.target.value)} /></label>
        <label className="field">Cost Rs<input className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></label>
      </div>
      <label className="field">Work done<textarea className="input" rows={3} required value={work} onChange={(e) => setWork(e.target.value)} /></label>
      <label className="field">Garage / place<input className="input" value={place} onChange={(e) => setPlace(e.target.value)} /></label>
      <fieldset className="grid gap-1.5">
        <legend className="lbl mb-1.5">Counts for reminders</legend>
        <div className="flex flex-wrap gap-x-3.5 gap-y-1.5">
          {Object.entries(TAG_LABELS).map(([tag, label]) => (
            <label key={tag} className="flex min-h-9 items-center gap-1.5 text-sm">
              <input type="checkbox" className="h-[18px] w-[18px] accent-brand" checked={tags.includes(tag)} onChange={() => toggle(tag)} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <ErrorNote>{s.error}</ErrorNote>
      <Buttons busy={s.busy} />
    </form>
  );
}
