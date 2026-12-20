import Link from "next/link";
import { Logo } from "@/components/logo";

const FEATURES = [
  ["Fuel in rupees", "Enter what you paid. Litres come from the pump price on that day."],
  ["Reminders by km", "Oil, filters, alignment and brakes, counted from your last service."],
  ["Notebook photos", "Snap a logbook page and check each line before it is saved. Coming soon."],
  ["Fleet plan", "Many vehicles in one account. Pricing coming soon."],
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto flex max-w-[1200px] flex-col gap-14 px-[clamp(16px,4vw,40px)] pb-16 pt-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <Logo size={36} />
          <div className="flex gap-2">
            <Link href="/login" className="btn">Log in</Link>
            <Link href="/signup" className="btn btn-primary">Start free</Link>
          </div>
        </header>
        <section className="flex flex-wrap items-center gap-10">
          <div className="flex flex-[1_1_440px] flex-col gap-[18px]">
            <span className="self-start rounded-full bg-brand-soft px-2.5 py-1 text-[13px] font-semibold text-brand-dark">
              Vehicle expense tracker · web and mobile
            </span>
            <h1 className="text-[clamp(38px,5.5vw,60px)] font-extrabold leading-[1.05]">Know what every vehicle really costs.</h1>
            <p className="max-w-[520px] text-lg text-muted">
              Log fuel, trips and service in rupees. See cost per km, km per litre and what is due next, for one car or a whole fleet.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link href="/signup" className="btn btn-primary min-h-[50px] px-6 text-base">Create a free account</Link>
              <Link href="/login" className="btn min-h-[50px] px-6 text-base">Log in</Link>
            </div>
          </div>
          <div className="card flex-[1_1_400px] overflow-hidden p-0 shadow-[0_24px_48px_-24px_rgba(16,24,40,0.25)]">
            <div className="flex gap-1.5 border-b border-line bg-subtle px-3.5 py-3">
              {[0, 1, 2].map((i) => <span key={i} className="h-2.5 w-2.5 rounded-full bg-line-2" />)}
            </div>
            <div className="grid grid-cols-3 gap-2.5 p-[18px]">
              {[["Cost per km", "Rs –"], ["km/L", "–"], ["Due next", "Oil change"]].map(([l, v]) => (
                <div key={l} className="rounded-[10px] border border-line p-3">
                  <div className="lbl">{l}</div>
                  <div className="num text-[22px] font-bold">{v}</div>
                </div>
              ))}
              <div className="col-span-3 flex h-[110px] items-end gap-2 rounded-[10px] border border-dashed border-line-2 p-3">
                {[35, 55, 45, 70, 60].map((h, i) => (
                  <div key={i} className={`flex-1 rounded ${i === 4 ? "bg-amber-200" : "bg-chip"}`} style={{ height: `${h}%` }} />
                ))}
              </div>
            </div>
          </div>
        </section>
        <section className="grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-4">
          {FEATURES.map(([t, d]) => (
            <div key={t} className="card">
              <h3 className="text-base font-bold">{t}</h3>
              <p className="mt-1 text-muted">{d}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
