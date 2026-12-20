"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { api } from "@/lib/api";
import { presetRange, type Preset } from "@/lib/format";
import type { FuelLog, Service, Trip, User, Vehicle } from "@/lib/types";

export type EntryTab = "fuel" | "trips" | "svc";
export type EntryEdit =
  | { tab: "fuel"; item: FuelLog }
  | { tab: "trips"; item: Trip }
  | { tab: "svc"; item: Service };

type Ctx = {
  /** False until the page is running in the browser (the app's data is all loaded there). */
  ready: boolean;
  user: User | null;
  vehicles: Vehicle[];
  vehiclesLoaded: boolean;
  vehicle: Vehicle | null;
  selectVehicle: (id: string) => void;
  reloadVehicles: () => Promise<void>;
  preset: Preset;
  setPreset: (p: Preset) => void;
  range: { from: string | null; to: string | null };
  /** Goes up after every save, so pages know to load again. */
  version: number;
  bump: () => void;
  entry: { tab: EntryTab; edit?: EntryEdit } | null;
  openEntry: (tab?: EntryTab, edit?: EntryEdit) => void;
  closeEntry: () => void;
  vehicleDialog: { edit?: Vehicle } | null;
  openVehicleDialog: (edit?: Vehicle) => void;
  closeVehicleDialog: () => void;
};

const AppContext = createContext<Ctx | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

const VEHICLE_KEY = "tc_vehicle";
const PRESET_KEY = "tc_preset";

const noopSubscribe = () => () => {};

function savedPreset(): Preset {
  const saved = localStorage.getItem(PRESET_KEY);
  return saved === "month" || saved === "last" || saved === "d30" || saved === "all" ? saved : "month";
}

export function AppProvider({ children }: { children: ReactNode }) {
  // True only in the browser; while the page is built on the server it is false.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const now = useMemo(() => (mounted ? new Date() : null), [mounted]);
  const [user, setUser] = useState<User | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehiclesLoaded, setVehiclesLoaded] = useState(false);
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [presetChoice, setPresetChoice] = useState<Preset | null>(null);
  const preset: Preset = presetChoice ?? (mounted ? savedPreset() : "month");
  const [version, setVersion] = useState(0);
  const [entry, setEntry] = useState<Ctx["entry"]>(null);
  const [vehicleDialog, setVehicleDialog] = useState<Ctx["vehicleDialog"]>(null);

  const applyVehicles = useCallback((list: Vehicle[]) => {
    setVehicles(list);
    setVehiclesLoaded(true);
    setVehicleId((cur) => {
      const saved = cur ?? localStorage.getItem(VEHICLE_KEY);
      return list.some((v) => v.id === saved) ? saved : (list[0]?.id ?? null);
    });
  }, []);

  const reloadVehicles = useCallback(async () => applyVehicles(await api<Vehicle[]>("/vehicles")), [applyVehicles]);

  useEffect(() => {
    api<User>("/auth/me").then(setUser).catch(() => {});
    api<Vehicle[]>("/vehicles")
      .then(applyVehicles)
      .catch(() => setVehiclesLoaded(true));
  }, [applyVehicles]);

  const selectVehicle = useCallback((id: string) => {
    setVehicleId(id);
    localStorage.setItem(VEHICLE_KEY, id);
  }, []);

  const setPreset = useCallback((p: Preset) => {
    setPresetChoice(p);
    localStorage.setItem(PRESET_KEY, p);
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      ready: now !== null,
      user,
      vehicles,
      vehiclesLoaded,
      vehicle: vehicles.find((v) => v.id === vehicleId) ?? null,
      selectVehicle,
      reloadVehicles,
      preset,
      setPreset,
      range: now ? presetRange(preset, now) : { from: null, to: null },
      version,
      bump: () => setVersion((v) => v + 1),
      entry,
      openEntry: (tab = "fuel", edit) => setEntry({ tab: edit?.tab ?? tab, edit }),
      closeEntry: () => setEntry(null),
      vehicleDialog,
      openVehicleDialog: (edit) => setVehicleDialog({ edit }),
      closeVehicleDialog: () => setVehicleDialog(null),
    }),
    [now, user, vehicles, vehiclesLoaded, vehicleId, selectVehicle, reloadVehicles, preset, setPreset, version, entry, vehicleDialog],
  );

  return <AppContext value={value}>{children}</AppContext>;
}
