import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8" aria-busy="true" aria-live="polite">
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-8 w-48 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-start gap-4">
            <Skeleton className="mt-3 size-10 shrink-0 rounded-full max-sm:hidden" />
            <div className="flex flex-1 items-start gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-card">
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-4 w-20 rounded-md" />
                <Skeleton className="h-4 rounded-md" style={{ width: `${70 - (i % 3) * 12}%` }} />
                <Skeleton className="h-3 w-1/3 rounded-md" />
              </div>
              <Skeleton className="h-6 w-32 shrink-0 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
