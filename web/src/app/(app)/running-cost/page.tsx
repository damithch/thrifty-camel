"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { NeedVehicle } from "@/components/need-vehicle";
import { Empty, ErrorNote, Loading, numOrNull, PageHeader } from "@/components/ui";
import { api, qs } from "@/lib/api";
import { isoDate, km, niceDate, rs, rs2 } from "@/lib/format";
import { COMMON_COST_ITEMS, type CostItem, type RunningCost } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function RunningCostPage() {
  return (
    <>
      <PageHeader title="Running cost per km" sub="Each item's cost divided by how many km it lasts, added up, then times the km driven" />
      <NeedVehicle>
        <RunningCostView />
      </NeedVehicle>
    </>
  );
}

/** First and last day of a YYYY-MM month. */
function monthRange(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return { from: isoDate(new Date(y, m - 1, 1)), to: isoDate(new Date(y, m, 0)) };
}

function RunningCostView() {
  const app = useApp();
  const id = app.vehicle!.id;
  const [month, setMonth] = useState(() => isoDate().slice(0, 7));
  const range = /^\d{4}-\d{2}$/.test(month) ? monthRange(month) : null;
  const rc = useApi<RunningCost>(range ? `/vehicles/${id}/running-cost${qs(range)}` : null, app.version);
  const items = useApi<CostItem[]>(`/vehicles/${id}/cost-items`, app.version);
  const r = rc.data;

  return (
    <>
      <div className="card flex flex-wrap items-end gap-3">
        <label className="field">Month<input className="input" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        <button className="btn" onClick={() => window.print()}>Print</button>
      </div>
      <ErrorNote>{rc.error ?? items.error}</ErrorNote>
      {!r || !items.data ? (
        rc.error || items.error ? null : <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Cost per km", `Rs ${rs2(r.rate_per_km_rs)}`],
              ["Km this month", `${km(r.total_km)} km`],
              ["Km to Rs", rs(r.total_cost_rs)],
              ["Bank (set aside)", rs(r.set_aside_rs)],
            ].map(([l, v]) => (
              <div key={l} className="card p-4">
                <div className="lbl">{l}</div>
                <div className="num mt-1.5 text-2xl font-bold">{v}</div>
              </div>
            ))}
          </div>
          <CostItems vehicleId={id} items={items.data} rates={r.items} itemsPerKm={r.items_per_km_rs} />
          <FuelSettings key={`${id}-${JSON.stringify(r.settings)}`} vehicleId={id} r={r} />
          <TripsTable r={r} />
        </>
      )}
    </>
  );
}

function CostItems({
  vehicleId,
  items,
  rates,
  itemsPerKm,
}: {
  vehicleId: string;
  items: CostItem[];
  rates: RunningCost["items"];
  itemsPerKm: string;
}) {
  const app = useApp();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const missing = COMMON_COST_ITEMS.filter((c) => !items.some((i) => i.name.toLowerCase() === c.name.toLowerCase()));

  async function loadCommon() {
    setBusy(true);
    setError(null);
    try {
      let order = items.length;
      for (const c of missing) {
        await api(`/vehicles/${vehicleId}/cost-items`, {
          method: "POST",
          body: { name: c.name, cost_rs: 0, interval_km: c.every, enabled: true, sort_order: order++ },
        });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      app.bump();
    }
  }

  return (
    <div className="card overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-4 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold">Cost items</h2>
          <p className="text-[13px] text-faint">Items that are on add up to Rs {rs2(itemsPerKm)} a km</p>
        </div>
        {missing.length > 0 && (
          <button className="btn btn-sm" disabled={busy} onClick={loadCommon}>
            {busy ? "Adding…" : items.length === 0 ? "Load common items" : "Add missing common items"}
          </button>
        )}
      </div>
      {error && <div className="p-4"><ErrorNote>{error}</ErrorNote></div>}
      {items.length === 0 && (
        <Empty title="No cost items yet">
          Add each thing the vehicle uses up, with its price and how many km it lasts, or load the common items and type in your prices.
        </Empty>
      )}
      <div className="overflow-x-auto">
        <table className="tbl min-w-[720px]">
          {items.length > 0 && (
            <thead>
              <tr>
                <th scope="col">Item</th><th scope="col" className="r">Cost Rs</th><th scope="col" className="r">Lasts (km)</th>
                <th scope="col" className="r">Rs per km</th><th scope="col">On</th><th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
          )}
          <tbody>
            {items.map((i) => (
              <ItemRow
                key={`${i.id}-${i.name}-${i.cost_rs}-${i.interval_km}-${i.enabled}`}
                vehicleId={vehicleId}
                item={i}
                perKm={rates.find((x) => x.id === i.id)?.per_km_rs ?? null}
              />
            ))}
            <ItemRow key={`new-${items.length}`} vehicleId={vehicleId} sortOrder={items.length} />
          </tbody>
        </table>
      </div>
      {items.some((i) => Number(i.cost_rs) === 0) && (
        <p className="px-4 py-3 text-xs text-faint">Items at Rs 0 add nothing until you type in their cost. For insurance, put the km the vehicle runs in a year.</p>
      )}
    </div>
  );
}

function ItemRow({ vehicleId, item, perKm, sortOrder }: { vehicleId: string; item?: CostItem; perKm?: string | null; sortOrder?: number }) {
  const app = useApp();
  const [name, setName] = useState(item?.name ?? "");
  const [cost, setCost] = useState(item ? String(Number(item.cost_rs)) : "");
  const [every, setEvery] = useState(item ? String(item.interval_km) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const dirty = item ? name !== item.name || cost !== String(Number(item.cost_rs)) || every !== String(item.interval_km) : name.trim() !== "";

  const c = numOrNull(cost);
  const e = numOrNull(every);
  const preview = c !== null && e && !Number.isNaN(c) && !Number.isNaN(e) && e > 0 ? (c / e).toFixed(2) : null;

  async function save(enabled = item?.enabled ?? true) {
    if (!name.trim()) return setError("Enter the item's name");
    if (c === null || Number.isNaN(c) || c < 0) return setError("Enter the cost in rupees");
    if (!e || Number.isNaN(e) || e <= 0) return setError("Enter how many km it lasts");
    setBusy(true);
    setError(null);
    const body = { name: name.trim(), cost_rs: c, interval_km: Math.round(e), enabled, sort_order: item?.sort_order ?? sortOrder ?? 0 };
    try {
      if (item) await api(`/cost-items/${item.id}`, { method: "PUT", body });
      else await api(`/vehicles/${vehicleId}/cost-items`, { method: "POST", body });
      app.bump();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    try {
      await api(`/cost-items/${item.id}`, { method: "DELETE" });
      app.bump();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <tr className={item && !item.enabled ? "opacity-60" : ""}>
        <td>
          <input className="input min-h-[38px]" aria-label="Item" placeholder={item ? "" : "New item, e.g. Tyres"} value={name} onChange={(ev) => setName(ev.target.value)} />
        </td>
        <td className="w-[140px]">
          <input className="input min-h-[38px] text-right" aria-label="Cost Rs" inputMode="decimal" placeholder="0" value={cost} onChange={(ev) => setCost(ev.target.value)} />
        </td>
        <td className="w-[130px]">
          <input className="input min-h-[38px] text-right" aria-label="Lasts km" inputMode="numeric" placeholder="km" value={every} onChange={(ev) => setEvery(ev.target.value)} />
        </td>
        <td className="r num w-[100px]">{dirty || !item ? (preview ?? "–") : rs2(perKm)}</td>
        <td className="w-[60px]">
          {item && (
            <input type="checkbox" className="h-[18px] w-[18px] accent-brand" aria-label="Count this item" checked={item.enabled} disabled={busy} onChange={(ev) => save(ev.target.checked)} />
          )}
        </td>
        <td className="w-[170px]">
          <span className="flex justify-end gap-1.5">
            {dirty && (
              <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => save()}>
                {item ? "Save" : "Add"}
              </button>
            )}
            {item && !confirm && <button className="btn btn-sm btn-danger" onClick={() => setConfirm(true)}>Delete</button>}
            {item && confirm && (
              <>
                <button className="btn btn-sm btn-danger" disabled={busy} onClick={remove}>Delete</button>
                <button className="btn btn-sm" onClick={() => setConfirm(false)}>Keep</button>
              </>
            )}
          </span>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6}><ErrorNote>{error}</ErrorNote></td>
        </tr>
      )}
    </>
  );
}

function FuelSettings({ vehicleId, r }: { vehicleId: string; r: RunningCost }) {
  const app = useApp();
  const s = r.settings;
  const [include, setInclude] = useState(s.include_fuel);
  const [price, setPrice] = useState(s.fuel_price_per_l ? String(Number(s.fuel_price_per_l)) : "");
  const [kmpl, setKmpl] = useState(s.km_per_l ? String(Number(s.km_per_l)) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty =
    include !== s.include_fuel ||
    price !== (s.fuel_price_per_l ? String(Number(s.fuel_price_per_l)) : "") ||
    kmpl !== (s.km_per_l ? String(Number(s.km_per_l)) : "");

  async function save() {
    const p = numOrNull(price);
    const k = numOrNull(kmpl);
    if (Number.isNaN(p) || (p !== null && p <= 0)) return setError("Price per litre must be a number above 0, or left empty");
    if (Number.isNaN(k) || (k !== null && k <= 0)) return setError("Km per litre must be a number above 0, or left empty");
    setBusy(true);
    setError(null);
    try {
      await api(`/vehicles/${vehicleId}/running-cost/settings`, { method: "PUT", body: { include_fuel: include, fuel_price_per_l: p, km_per_l: k } });
      app.bump();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const f = r.fuel;
  const used = !f.included
    ? "Fuel is not in the cost per km."
    : f.per_km_rs
      ? `Fuel adds Rs ${rs2(f.per_km_rs)} a km: Rs ${rs2(f.price_per_l)} a litre${f.price_source === "table" && f.price_since ? ` (fuel prices since ${niceDate(f.price_since)})` : ""} at ${rs2(f.km_per_l)} km/L${f.km_per_l_source === "fill_ups" ? " (from your fill-ups)" : ""}.`
      : !f.price_per_l
        ? "Fuel adds nothing yet: there's no fuel price for this vehicle's fuel type. Type one in."
        : "Fuel adds nothing yet: log two fill-ups or type in the km per litre.";

  return (
    <div className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold">Fuel</h2>
        <label className="flex min-h-10 items-center gap-1.5 text-[13px] font-semibold">
          <input type="checkbox" className="h-[18px] w-[18px] accent-brand" checked={include} onChange={(e) => setInclude(e.target.checked)} />
          Count fuel in the cost per km
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">Price per litre (Rs)<input className="input" inputMode="decimal" placeholder="Empty: from fuel prices by date" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <label className="field">Km per litre<input className="input" inputMode="decimal" placeholder="Empty: from your fill-ups" value={kmpl} onChange={(e) => setKmpl(e.target.value)} /></label>
      </div>
      <p className="text-[13px] text-muted">{used}</p>
      {dirty && <button className="btn btn-primary w-fit" disabled={busy} onClick={save}>Save fuel settings</button>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}

function TripsTable({ r }: { r: RunningCost }) {
  const app = useApp();
  return (
    <div className="card overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-4 py-3.5">
        <h2 className="text-[15px] font-bold">Trips at Rs {rs2(r.rate_per_km_rs)} a km</h2>
        <button className="btn btn-sm btn-primary" onClick={() => app.openEntry("trips")}>+ Add trip day</button>
      </div>
      {r.trips.length === 0 ? (
        <Empty title="No trips this month">Add trip days with the start and end odometer to see what each one costs.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="tbl min-w-[640px]">
            <thead>
              <tr>
                <th scope="col">Date</th><th scope="col">Route</th><th scope="col" className="r">Start km</th>
                <th scope="col" className="r">End km</th><th scope="col" className="r">Total km</th><th scope="col" className="r">Km to Rs</th>
              </tr>
            </thead>
            <tbody>
              {r.trips.map((t) => (
                <tr key={t.id}>
                  <td className="whitespace-nowrap">{niceDate(t.date)}</td>
                  <td>{t.route ?? "–"}</td>
                  <td className="r num">{km(t.odometer_start_km)}</td>
                  <td className="r num">{km(t.odometer_end_km)}</td>
                  <td className="r num">{km(t.km)}</td>
                  <td className="r num font-semibold">{rs2(t.cost_rs)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4} className="bg-white">Month total</th>
                <td className="r num font-bold">{km(r.total_km)}</td>
                <td className="r num font-bold">{rs2(r.total_cost_rs)}</td>
              </tr>
              <tr>
                <th scope="row" colSpan={5} className="bg-white">Bank (set aside for running costs)</th>
                <td className="r num font-bold">{rs2(r.set_aside_rs)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
