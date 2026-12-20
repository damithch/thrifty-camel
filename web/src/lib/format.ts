const nf0 = new Intl.NumberFormat("en-LK", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("en-LK", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const toNum = (v: string | number | null | undefined) => (v === null || v === undefined || v === "" ? null : Number(v));

export const rs = (v: string | number | null | undefined) => {
  const n = toNum(v);
  return n === null || Number.isNaN(n) ? "–" : "Rs " + nf0.format(n);
};
export const rs2 = (v: string | number | null | undefined) => {
  const n = toNum(v);
  return n === null || Number.isNaN(n) ? "–" : nf2.format(n);
};
export const km = (v: number | string | null | undefined) => {
  const n = toNum(v);
  return n === null || Number.isNaN(n) ? "–" : nf0.format(n);
};
export const one = (v: string | number | null | undefined) => {
  const n = toNum(v);
  return n === null || Number.isNaN(n) ? "–" : nf1.format(n);
};
export const two = rs2;

/** Today's date as YYYY-MM-DD in the browser's own time zone. */
export function isoDate(d: Date = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function niceDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "short" });
}

export type Preset = "month" | "last" | "d30" | "all";
export const PRESETS: { id: Preset; label: string; short: string }[] = [
  { id: "month", label: "This month", short: "This month" },
  { id: "last", label: "Last month", short: "Last month" },
  { id: "d30", label: "Last 30 days", short: "30 days" },
  { id: "all", label: "All time", short: "All" },
];

/** The date range for a preset. "all" has no limits (from/to null). */
export function presetRange(p: Preset, now: Date): { from: string | null; to: string | null } {
  if (p === "month") return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDate(now) };
  if (p === "last")
    return {
      from: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
  if (p === "d30") {
    const start = new Date(now);
    start.setDate(start.getDate() - 29);
    return { from: isoDate(start), to: isoDate(now) };
  }
  return { from: null, to: null };
}
