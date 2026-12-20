import type { FuelLog, ReminderStatus, Service, Trip } from "./types";

export const inRange = (date: string, from: string | null, to: string | null) =>
  (!from || date >= from) && (!to || date <= to);

/** Highest odometer reading in any log. */
export function latestKm(fuel: FuelLog[], trips: Trip[], services: Service[]) {
  const all = [...fuel.map((f) => f.odometer_km), ...trips.map((t) => t.odometer_end_km), ...services.map((s) => s.odometer_km)];
  return all.length ? Math.max(...all) : null;
}

/** km/L from fill-ups alone: km since last fill divided by litres, for fills that have both. */
export function fuelEconomy(fuel: FuelLog[]) {
  let kmSum = 0;
  let litres = 0;
  for (const f of fuel) {
    if (f.km_since_last && f.km_since_last > 0) {
      kmSum += f.km_since_last;
      litres += Number(f.litres);
    }
  }
  return { km: kmSum, kmPerL: litres > 0 ? kmSum / litres : null };
}

/** Fuel and service spend per month (YYYY-MM), oldest first, last `months` months up to `to`. */
export function monthlyCost(fuel: FuelLog[], services: Service[], months = 6, to = new Date()) {
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(to.getFullYear(), to.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  const rows = keys.map((k) => ({ month: k, fuel: 0, service: 0 }));
  const idx = new Map(keys.map((k, i) => [k, i]));
  for (const f of fuel) {
    const i = idx.get(f.date.slice(0, 7));
    if (i !== undefined) rows[i].fuel += Number(f.value_rs);
  }
  for (const s of services) {
    const i = idx.get(s.date.slice(0, 7));
    if (i !== undefined) rows[i].service += Number(s.cost_rs);
  }
  return rows;
}

/** Reminders that are on, soonest first. */
export function dueNext(statuses: ReminderStatus[]) {
  return statuses
    .filter((s) => s.enabled && s.km_left !== null)
    .sort((a, b) => (a.km_left ?? 0) - (b.km_left ?? 0));
}
