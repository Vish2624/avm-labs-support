import { Skeleton } from "@/components/ui/skeleton";
import { ProfileCardSkeleton } from "@/components/profiles/profile-results";

export default function Loading() {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8" aria-busy="true" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2.5">
          <Skeleton className="h-8 w-40 rounded-lg" />
          <Skeleton className="h-4 w-96 max-w-full rounded-md" />
        </div>
        <Skeleton className="h-[42px] w-52 rounded-xl" />
      </div>
      <div className="flex flex-col gap-3 rounded-[20px] border border-border bg-card p-4 shadow-card md:p-5">
        <Skeleton className="h-10 w-64 rounded-full" />
        <Skeleton className="h-12 w-full rounded-2xl" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <ProfileCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
