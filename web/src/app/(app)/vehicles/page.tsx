"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { RowActions } from "@/components/row-actions";
import { Empty, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { fuelLabel } from "@/lib/types";

export default function VehiclesPage() {
  const app = useApp();
  const [error, setError] = useState<string | null>(null);

  async function remove(id: string) {
    setError(null);
    try {
      await api(`/vehicles/${id}`, { method: "DELETE" });
      await app.reloadVehicles();
      app.bump();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <>
      <PageHeader title="Vehicles" sub="Each vehicle keeps its own logs and reminders" />
      <ErrorNote>{error}</ErrorNote>
      <div className="card overflow-hidden p-0">
        <div className="flex items-center justify-between gap-2.5 border-b border-line px-4 py-3.5">
          <span className="text-sm text-muted">Deleting a vehicle also deletes all of its logs.</span>
          <button className="btn btn-primary" onClick={() => app.openVehicleDialog()}>+ Add a vehicle</button>
        </div>
        {!app.vehiclesLoaded ? (
          <Loading />
        ) : app.vehicles.length === 0 ? (
          <Empty title="No vehicles yet">Add your first vehicle to start logging.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="tbl min-w-[520px]">
              <thead><tr><th scope="col">Name</th><th scope="col">Plate</th><th scope="col">Usual fuel</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {app.vehicles.map((v) => (
                  <tr key={v.id}>
                    <td className="font-semibold">{v.name}</td>
                    <td>{v.plate ?? "–"}</td>
                    <td>{fuelLabel(v.default_fuel_type)}</td>
                    <td><RowActions onEdit={() => app.openVehicleDialog(v)} onDelete={() => remove(v.id)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
