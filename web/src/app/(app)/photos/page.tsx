import { IconCamera } from "@/components/icons";
import { PageHeader } from "@/components/ui";

export default function PhotosPage() {
  return (
    <>
      <PageHeader title="Add from notebook photos" sub="Import handwritten logbook pages" />
      <div className="card flex flex-col gap-3.5">
        <p className="text-muted">
          Take a photo of the fuel, trip or service page. thrifty-camel will read the handwriting, then you check each line and save or skip it.
          Lines already in the log will be marked.
        </p>
        <div className="flex min-h-[170px] flex-col items-center justify-center gap-1.5 rounded-[10px] border-2 border-dashed border-line-2 bg-subtle text-center font-semibold">
          <IconCamera className="h-7 w-7 text-brand" />
          Photo import is coming soon
          <span className="text-[13px] font-normal text-faint">Fuel page, trip page or service page · up to 4 at a time</span>
        </div>
        <p className="text-[13px] text-faint">
          Lines imported from a photo will be marked <span className="rounded-md bg-brand-soft px-1.5 py-0.5 font-semibold text-brand-dark">Please check</span> until you confirm them.
        </p>
      </div>
    </>
  );
}
