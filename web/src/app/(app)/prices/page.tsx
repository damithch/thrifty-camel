"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { RowActions } from "@/components/row-actions";
import { Empty, ErrorNote, Loading, Modal, numOrNull, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { isoDate, niceDate, rs2 } from "@/lib/format";
import { FUEL_TYPES, type CurrentPrices, type FuelType, type PriceRevision } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function PricesPage() {
  const app = useApp();
  const isAdmin = app.user?.role === "super_admin";
  const current = useApi<CurrentPrices>("/fuel-prices/current", app.version);
  const list = useApi<PriceRevision[]>("/fuel-prices", app.version);
  const [dialog, setDialog] = useState<{ edit?: PriceRevision } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    setError(null);
    try {
      await api(`/fuel-prices/${id}`, { method: "DELETE" });
      app.bump();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Fuel prices by date" sub="One row each time the pump price changes. Everyone's fill-ups use these prices." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {FUEL_TYPES.map((f) => {
          const p = current.data?.prices.find((x) => x.fuel_type === f.id);
          return (
            <div key={f.id} className="card p-4">
              <div className="lbl">{f.label}</div>
              <div className="num mt-1.5 text-2xl font-bold">{p?.price_rs ? `Rs ${rs2(p.price_rs)}` : "–"}</div>
              <div className="text-xs text-faint">{p?.since ? `Since ${niceDate(p.since)}` : "No price yet"}</div>
            </div>
          );
        })}
      </div>
      <ErrorNote>{error ?? list.error}</ErrorNote>
      <div className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-4 py-3.5">
          <span className="text-sm text-muted">Litres are worked out from the rupee value and the price on that date.</span>
          {isAdmin ? (
            <button className="btn btn-primary" onClick={() => setDialog({})}>+ Add price revision</button>
          ) : (
            <span className="text-[13px] text-faint">Prices are kept up to date by the admin.</span>
          )}
        </div>
        {list.loading && !list.data ? (
          <Loading />
        ) : (list.data?.length ?? 0) === 0 ? (
          <Empty title="No prices yet">{isAdmin ? "Add the current pump prices to start." : "Until prices are added, type the price per litre when you add a fill."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[640px]">
              <thead>
                <tr>
                  <th scope="col">From date</th>
                  {FUEL_TYPES.map((f) => <th key={f.id} scope="col" className="r">{f.label}</th>)}
                  <th scope="col">Source</th>
                  {isAdmin && <th scope="col"><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {list.data!.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap">{niceDate(r.effective_from)}</td>
                    {FUEL_TYPES.map((f) => <td key={f.id} className="r num">{r[f.id] ? rs2(r[f.id]) : "–"}</td>)}
                    <td>{r.source === "cpc" ? "Daily update" : "Typed in"}</td>
                    {isAdmin && <td><RowActions onEdit={() => setDialog({ edit: r })} onDelete={() => remove(r.id)} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {dialog && <PriceDialog edit={dialog.edit} onClose={() => setDialog(null)} />}
    </>
  );
}

function PriceDialog({ edit, onClose }: { edit?: PriceRevision; onClose: () => void }) {
  const app = useApp();
  const [date, setDate] = useState(edit?.effective_from ?? isoDate());
  const [values, setValues] = useState<Record<FuelType, string>>(() =>
    Object.fromEntries(FUEL_TYPES.map((f) => [f.id, edit?.[f.id] ? String(Number(edit[f.id])) : ""])) as Record<FuelType, string>,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { effective_from: date };
    for (const f of FUEL_TYPES) {
      const n = numOrNull(values[f.id]);
      if (Number.isNaN(n)) return setError(`${f.label} must be a number`);
      body[f.id] = n;
    }
    setBusy(true);
    setError(null);
    try {
      if (edit) await api(`/fuel-prices/${edit.id}`, { method: "PUT", body });
      else await api("/fuel-prices", { method: "POST", body });
      app.bump();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={edit ? "Edit price revision" : "Add price revision"} onClose={onClose}>
      <form onSubmit={save} className="grid gap-3">
        <label className="field">From date<input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="grid grid-cols-2 gap-2.5">
          {FUEL_TYPES.map((f) => (
            <label key={f.id} className="field">
              {f.label} (Rs a litre)
              <input className="input" inputMode="decimal" value={values[f.id]} onChange={(e) => setValues({ ...values, [f.id]: e.target.value })} />
            </label>
          ))}
        </div>
        <p className="text-[13px] text-faint">Leave a fuel empty to keep its earlier price. Fill-ups already saved keep the price they had.</p>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
