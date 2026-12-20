"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { FUEL_TYPES, type Vehicle } from "@/lib/types";
import { useApp } from "./app-context";
import { ErrorNote, Modal } from "./ui";

export function VehicleDialog() {
  const app = useApp();
  const edit = app.vehicleDialog?.edit;
  const [name, setName] = useState(edit?.name ?? "");
  const [plate, setPlate] = useState(edit?.plate ?? "");
  const [fuel, setFuel] = useState<string>(edit?.default_fuel_type ?? "petrol_92");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = { name, plate, default_fuel_type: fuel };
      const saved = edit
        ? await api<Vehicle>(`/vehicles/${edit.id}`, { method: "PUT", body })
        : await api<Vehicle>("/vehicles", { method: "POST", body });
      await app.reloadVehicles();
      app.selectVehicle(saved.id);
      app.bump();
      app.closeVehicleDialog();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={edit ? "Edit vehicle" : "Add a vehicle"} onClose={app.closeVehicleDialog}>
      <form onSubmit={save} className="grid gap-3">
        <label className="field">Name<input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Axio" /></label>
        <label className="field">Number plate (optional)<input className="input" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="e.g. CAB-1234" /></label>
        <label className="field">
          Usual fuel
          <select className="input" value={fuel} onChange={(e) => setFuel(e.target.value)}>
            {FUEL_TYPES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={app.closeVehicleDialog}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}
