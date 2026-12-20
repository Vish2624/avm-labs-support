import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Generic route-loading placeholder: a title bar plus a few rows, matching
 * the heading-then-content rhythm every page uses. Rendered by the
 * `loading.tsx` files while a Server Component awaits its data.
 *
 * `padded` adds the page-level container padding; the admin sub-pages render
 * inside a layout that already pads, so those pass `padded={false}`.
 */
export function PageSkeleton({
  rows = 6,
  withFilters = false,
  padded = true,
}: {
  rows?: number;
  withFilters?: boolean;
  padded?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-6",
        padded && "mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-8"
      )}
      aria-busy="true"
      aria-live="polite"
    >
      <div className="flex flex-col gap-2.5">
        <Skeleton className="h-7 w-52 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full rounded-md" />
      </div>

      {withFilters ? (
        <div className="flex flex-wrap gap-2.5">
          <Skeleton className="h-10 w-56 rounded-full" />
          <Skeleton className="h-10 w-40 rounded-full" />
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border px-5 py-4 last:border-b-0">
            <Skeleton className="size-9 shrink-0 rounded-xl" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Skeleton className="h-4 rounded-md" style={{ width: `${55 - (i % 3) * 10}%` }} />
              <Skeleton className="h-3 w-1/4 rounded-md" />
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
