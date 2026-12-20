"use client";

import { useApp } from "./app-context";
import { Loading } from "./ui";

/** Shows children only once a vehicle is picked; otherwise asks for the first vehicle. */
export function NeedVehicle({ children }: { children: React.ReactNode }) {
  const app = useApp();
  if (!app.vehiclesLoaded) return <Loading />;
  if (!app.vehicle)
    return (
      <div className="card flex flex-col items-center gap-3 py-12 text-center">
        <b className="text-lg">Add your first vehicle</b>
        <p className="max-w-md text-sm text-muted">Each vehicle keeps its own fuel, trips, services and reminders.</p>
        <button className="btn btn-primary" onClick={() => app.openVehicleDialog()}>+ Add a vehicle</button>
      </div>
    );
  return <>{children}</>;
}
