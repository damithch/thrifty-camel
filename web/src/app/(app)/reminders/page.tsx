"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { NeedVehicle } from "@/components/need-vehicle";
import { StatusPill } from "@/components/status-pill";
import { ErrorNote, Loading, numOrNull, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { km } from "@/lib/format";
import { SERVICE_ITEMS, type Reminder, type ReminderStatus } from "@/lib/types";
import { useApi } from "@/lib/use-api";

export default function RemindersPage() {
  return (
    <>
      <PageHeader title="Service reminders by kilometre" sub="Each one counts from the last service entry that ticked it" />
      <NeedVehicle>
        <Reminders />
      </NeedVehicle>
    </>
  );
}

function Reminders() {
  const app = useApp();
  const id = app.vehicle!.id;
  const list = useApi<Reminder[]>(`/vehicles/${id}/reminders`, app.version);
  const status = useApi<ReminderStatus[]>(`/vehicles/${id}/reminders/status`, app.version);
  if (!list.data || !status.data) return list.error || status.error ? <ErrorNote>{list.error ?? status.error}</ErrorNote> : <Loading />;

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
      {SERVICE_ITEMS.map((item) => (
        <ReminderCard
          key={`${id}-${item.tag}`}
          vehicleId={id}
          item={item}
          reminder={list.data!.find((r) => r.item === item.tag)}
          status={status.data!.find((s) => s.item === item.tag)}
        />
      ))}
    </div>
  );
}

function ReminderCard({
  vehicleId,
  item,
  reminder,
  status,
}: {
  vehicleId: string;
  item: (typeof SERVICE_ITEMS)[number];
  reminder?: Reminder;
  status?: ReminderStatus;
}) {
  const app = useApp();
  const [every, setEvery] = useState(String(reminder?.interval_km ?? item.every));
  const [last, setLast] = useState(reminder?.last_km_override != null ? String(reminder.last_km_override) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const on = reminder?.enabled ?? false;
  const dirty =
    reminder &&
    (every !== String(reminder.interval_km) || last !== (reminder.last_km_override != null ? String(reminder.last_km_override) : ""));

  async function save(enabled: boolean) {
    const interval = numOrNull(every);
    const lastKm = numOrNull(last);
    if (!interval || Number.isNaN(interval) || interval <= 0) return setError("Enter how many km between services");
    if (Number.isNaN(lastKm)) return setError("Last km must be a number");
    setBusy(true);
    setError(null);
    const body = { item: item.tag, interval_km: Math.round(interval), enabled, last_km_override: lastKm === null ? null : Math.round(lastKm) };
    try {
      if (reminder) await api(`/reminders/${reminder.id}`, { method: "PUT", body });
      else await api(`/vehicles/${vehicleId}/reminders`, { method: "POST", body });
      app.bump();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const progress =
    status && status.last_done_km !== null && status.current_km !== null
      ? Math.min(100, Math.max(0, ((status.current_km - status.last_done_km) / status.interval_km) * 100))
      : 0;
  const barColor = status?.status === "overdue" ? "bg-red-600" : status?.status === "due_soon" ? "bg-amber-500" : "bg-brand";

  return (
    <div className={`card flex flex-col gap-2.5 p-4 ${on ? "" : "opacity-75"}`}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-bold">{item.label}</h3>
        <label className="flex min-h-10 items-center gap-1.5 text-[13px] font-semibold">
          <input type="checkbox" className="h-[18px] w-[18px] accent-brand" checked={on} disabled={busy} onChange={(e) => save(e.target.checked)} />
          On
        </label>
      </div>
      <div className="min-h-7">
        {!reminder ? (
          <span className="text-sm text-muted">Not set up. Tick On to start it.</span>
        ) : status ? (
          <div className="flex flex-col gap-1">
            <StatusPill s={status} />
            {status.next_due_km !== null && on && <span className="text-[13px] text-faint">Next at {km(status.next_due_km)} km</span>}
          </div>
        ) : null}
      </div>
      <div className="h-1.5 rounded-full bg-chip" aria-hidden="true">
        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${on ? progress : 0}%` }} />
      </div>
      <div className="text-[13px] text-faint">Tick it in a service entry, or type the last km</div>
      <div className="grid grid-cols-2 gap-2">
        <label className="field text-xs">Every (km)<input className="input min-h-[38px]" inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} /></label>
        <label className="field text-xs">Last km<input className="input min-h-[38px]" inputMode="numeric" placeholder="auto" value={last} onChange={(e) => setLast(e.target.value)} /></label>
      </div>
      {dirty && <button className="btn btn-sm btn-primary" disabled={busy} onClick={() => save(on)}>Save changes</button>}
      <ErrorNote>{error}</ErrorNote>
    </div>
  );
}
