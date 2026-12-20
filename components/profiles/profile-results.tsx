"use client";

import { AlertTriangleIcon, PackageSearchIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/layout/empty-state";
import { ProfileResultCard } from "./profile-result-card";
import type { ProfileSearchResult, ProfileSuggestion } from "@/types/profile";

/** Placeholder in the shape of a ProfileResultCard. */
export function ProfileCardSkeleton() {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <div className="flex items-start gap-4">
        <Skeleton className="size-11 shrink-0 rounded-xl max-sm:hidden" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex gap-1.5">
            <Skeleton className="h-4 w-14 rounded-md" />
            <Skeleton className="h-4 w-16 rounded-md" />
          </div>
          <Skeleton className="h-5 w-3/5 rounded-md" />
          <Skeleton className="h-3.5 w-2/5 rounded-md" />
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Skeleton className="h-3 w-10 rounded-md" />
          <Skeleton className="h-6 w-24 rounded-md" />
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2 border-t border-border pt-4">
        <Skeleton className="h-10 w-28 rounded-xl" />
        <Skeleton className="h-10 w-32 rounded-xl" />
      </div>
    </div>
  );
}

// Ranked list of matching profiles, with loading/empty/error states.
export function ProfileResults({
  hasQuery,
  results,
  loading,
  error,
  emptyMessage,
}: {
  /** Whether there's currently a name query or at least one resolved test id — false means nothing has been searched yet. */
  hasQuery: boolean;
  results: (ProfileSuggestion | ProfileSearchResult)[];
  loading: boolean;
  error: string | null;
  emptyMessage: string;
}) {
  if (!hasQuery) return null;

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        <ProfileCardSkeleton />
        <ProfileCardSkeleton />
        <ProfileCardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-destructive/20 bg-destructive/[0.06] px-5 py-4 text-sm text-destructive">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>{error}</p>
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="rounded-[20px] border border-dashed border-border bg-card/60">
        <EmptyState icon={PackageSearchIcon} title={emptyMessage} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {results.map((result, index) => (
        <ProfileResultCard key={result.profileId} result={result} index={index} />
      ))}
    </div>
  );
}
