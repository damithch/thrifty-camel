import { km } from "@/lib/format";
import type { ReminderStatus } from "@/lib/types";

export function StatusPill({ s }: { s: ReminderStatus }) {
  const map = {
    ok: ["bg-green-50 text-green-800", `${km(s.km_left)} km left`],
    due_soon: ["bg-amber-100 text-amber-900", `Due soon · ${km(s.km_left)} km`],
    overdue: ["bg-red-50 text-red-800", `Overdue by ${km(Math.abs(s.km_left ?? 0))} km`],
    unknown: ["bg-chip text-muted", "No service logged yet"],
    off: ["bg-chip text-muted", "Off"],
  } as const;
  const [cls, text] = map[s.status];
  return <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>;
}
