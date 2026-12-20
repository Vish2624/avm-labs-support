import { MapPinOffIcon } from "lucide-react";
import { PageHeader } from "./page-header";

// Shared empty state for the pages that need at least one active location
// (Support Workspace, Profile Search) when none is configured yet.
export function NoLocations({ title }: { title: string }) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
      <PageHeader title={title} />
      <div className="flex flex-col items-center gap-1.5 rounded-[20px] border border-border bg-card px-6 py-12 text-center shadow-card avm-fade-up">
        <span className="mb-2 grid size-12 place-items-center rounded-2xl bg-primary/8 text-primary ring-1 ring-primary/10">
          <MapPinOffIcon className="size-[22px]" aria-hidden />
        </span>
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
          No active locations are configured yet. Ask an admin to add one before searching.
        </p>
      </div>
    </main>
  );
}
