// Shapes of the JSON the Rust backend sends. Money and litres come as strings ("5000.00").

export type Role = "user" | "super_admin";
export type User = { id: string; email: string; name: string; role: Role; created_at: string };

export type FuelType = "petrol_92" | "petrol_95" | "auto_diesel" | "super_diesel";
export const FUEL_TYPES: { id: FuelType; label: string }[] = [
  { id: "petrol_92", label: "Petrol 92" },
  { id: "petrol_95", label: "Petrol 95" },
  { id: "auto_diesel", label: "Auto Diesel" },
  { id: "super_diesel", label: "Super Diesel" },
];
export const fuelLabel = (id: string) => FUEL_TYPES.find((f) => f.id === id)?.label ?? id;

export type Vehicle = {
  id: string;
  name: string;
  plate: string | null;
  default_fuel_type: FuelType;
  created_at: string;
};

export type FuelLog = {
  id: string;
  vehicle_id: string;
  date: string;
  station: string | null;
  odometer_km: number;
  fuel_type: FuelType;
  litres: string;
  price_per_l: string;
  value_rs: string;
  price_source: "table" | "manual";
  km_since_last: number | null;
  km_per_l: string | null;
};

export type Trip = {
  id: string;
  vehicle_id: string;
  date: string;
  route: string | null;
  odometer_start_km: number;
  odometer_end_km: number;
  km: number;
};

export type Service = {
  id: string;
  vehicle_id: string;
  date: string;
  odometer_km: number;
  work_done: string;
  place: string | null;
  cost_rs: string;
  tags: string[];
};

export type Reminder = {
  id: string;
  vehicle_id: string;
  item: string;
  interval_km: number;
  enabled: boolean;
  last_km_override: number | null;
};

export type ReminderStatus = {
  id: string;
  item: string;
  interval_km: number;
  enabled: boolean;
  last_done_km: number | null;
  next_due_km: number | null;
  current_km: number | null;
  km_left: number | null;
  status: "ok" | "due_soon" | "overdue" | "unknown" | "off";
};

export type Report = {
  vehicle_id: string | null;
  from: string;
  to: string;
  fuel_litres: string;
  fuel_cost_rs: string;
  fill_ups: number;
  trip_km: number;
  trip_count: number;
  service_cost_rs: string;
  service_count: number;
  total_cost_rs: string;
  km_per_litre: string | null;
  cost_per_km_rs: string | null;
};

export type PriceRevision = {
  id: string;
  effective_from: string;
  petrol_92: string | null;
  petrol_95: string | null;
  auto_diesel: string | null;
  super_diesel: string | null;
  source: "manual" | "cpc";
};

export type CurrentPrices = {
  date: string;
  prices: { fuel_type: FuelType; label: string; price_rs: string | null; since: string | null }[];
};

export type AdminStats = { users: number; vehicles: number; fuel_logs: number; trips: number; services: number };

/** Service tags that reminders count from, with the names people see. */
export const SERVICE_ITEMS: { tag: string; label: string; every: number; onByDefault: boolean }[] = [
  { tag: "oil", label: "Oil + oil filter", every: 5000, onByDefault: true },
  { tag: "align", label: "Wheel alignment", every: 10000, onByDefault: true },
  { tag: "air", label: "Air filter", every: 20000, onByDefault: true },
  { tag: "fuelf", label: "Fuel filter", every: 20000, onByDefault: true },
  { tag: "tune", label: "Tune-up / spark plugs", every: 20000, onByDefault: true },
  { tag: "brake", label: "Brakes", every: 10000, onByDefault: true },
  { tag: "tyre", label: "Tyres / rotation", every: 10000, onByDefault: false },
];
export const TAG_LABELS: Record<string, string> = {
  ...Object.fromEntries(SERVICE_ITEMS.map((s) => [s.tag, s.label])),
  other: "Other repair",
};
