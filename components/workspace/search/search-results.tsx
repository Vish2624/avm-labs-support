"use client";

import { DatabaseIcon, SearchIcon, SearchXIcon, SparklesIcon, type LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { TestResultCard } from "./test-result-card";
import { PackageResultRow } from "./package-result-row";
import { CalculatedResultCard } from "./calculated-result-card";
import { SERVICE_TYPE_LABELS, type ServiceType } from "@/lib/constants/service-types";
import { NO_EXACT_MATCHES, type ExactMatches } from "@/lib/search/matching/exact-match";
import type { CalculatedSearchResult, SearchTestResult } from "@/types/search";
import type { ProfileSearchResult } from "@/types/profile";

export interface SearchResultGroup {
  serviceType: ServiceType;
  tests: SearchTestResult[];
  testsLoading: boolean;
  testsError: string | null;
  profiles: ProfileSearchResult[];
  profilesLoading: boolean;
  /** Closest real name when this service type found nothing — offered, never substituted. */
  didYouMean: string | null;
}

export const resultsTitleClassName = "text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase";

/** Eyebrow label above a group of results, with its count in a small chip. */
const groupLabelClassName =
  "flex items-center gap-2 px-1 pt-1 pb-0.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase";
const groupCountClassName =
  "grid h-[18px] min-w-[18px] place-items-center rounded-full bg-muted px-1.5 text-[10.5px] font-semibold tracking-normal text-muted-foreground tabular-nums";

function ResultSkeletons() {
  return (
    <div className="flex flex-col gap-2.5">
      <Skeleton className="h-[72px] w-full rounded-2xl" />
      <Skeleton className="h-[72px] w-full rounded-2xl" />
      <Skeleton className="h-[72px] w-full rounded-2xl" />
    </div>
  );
}

/** Centred empty state: icon tile, title, short muted line. */
function EmptyState({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-4 py-14 text-center avm-fade-in">
      <div className="mb-2 grid size-12 place-items-center rounded-2xl bg-primary/8 text-primary">
        <Icon className="size-5" />
      </div>
      {children}
    </div>
  );
}

// Matched tests and profiles for the current query: the exact match(es)
// first, then every other match — tests grouped by service type when
// searching "All" (see ServiceTypeFilterSelector), calculated parameters,
// then profiles — in-house only in "All", otherwise the selected type's own.
export function SearchResults({
  query,
  browsing = false,
  aiFound = false,
  aiSearching = false,
  exact = NO_EXACT_MATCHES,
  locationName,
  groups,
  calculated = [],
  showGroupHeaders,
  addedTestIds,
  addedProfileIds,
  onAdd,
  onAddMany,
  onRemove,
  onAddPackage,
  onRemovePackage,
  onSuggestion,
  catalogEmpty = false,
}: {
  query: string;
  /** Empty query with one service type picked: its full priced list. */
  browsing?: boolean;
  /** The fuzzy search found nothing and these results are Gemini's picks. */
  aiFound?: boolean;
  /** The fuzzy search found nothing and Gemini is being asked. */
  aiSearching?: boolean;
  /** What the query names exactly — shown first; `groups` and `calculated` hold the rest. */
  exact?: ExactMatches;
  locationName: string | null;
  groups: SearchResultGroup[];
  /** Calculated parameters matching the query — each adds its source tests. */
  calculated?: CalculatedSearchResult[];
  showGroupHeaders: boolean;
  addedTestIds: Set<string>;
  addedProfileIds: Set<string>;
  onAdd: (result: SearchTestResult) => void;
  onAddMany: (results: SearchTestResult[]) => void;
  onRemove: (testId: string) => void;
  onAddPackage: (result: ProfileSearchResult) => void;
  onRemovePackage: (profileId: string) => void;
  onSuggestion: (text: string) => void;
  /** Nothing at all is priced here yet (e.g. the catalog is waiting for a price list). */
  catalogEmpty?: boolean;
}) {
  if (catalogEmpty) {
    return (
      <EmptyState icon={DatabaseIcon}>
        <p className="text-[15px] font-semibold">No tests are priced{locationName ? ` at ${locationName}` : ""} yet</p>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          Search starts working as soon as an admin uploads this location&apos;s price list.
        </p>
      </EmptyState>
    );
  }

  if (!query.trim() && !browsing) {
    return (
      <EmptyState icon={SearchIcon}>
        <p className="text-[15px] font-semibold">Search for a test or profile</p>
        <p className="max-w-sm text-[13px] leading-relaxed text-muted-foreground">
          Names, codes and the customer&apos;s own words all work — try &ldquo;sugar test&rdquo;. Press{" "}
          <kbd className="rounded-md border border-border bg-muted px-1.5 py-px font-mono text-[11px] font-semibold">/</kbd> to
          jump to search.
        </p>
      </EmptyState>
    );
  }

  const shownProfileGroups = groups.length > 1 ? groups.filter((group) => group.serviceType === "in_house") : groups;
  const anyLoading = groups.some((group) => group.testsLoading || group.profilesLoading);
  const exactCount = exact.tests.length + exact.profiles.length + exact.calculated.length;
  const totalCount =
    exactCount +
    groups.reduce((sum, group) => sum + group.tests.length, 0) +
    calculated.length +
    shownProfileGroups.reduce((sum, group) => sum + group.profiles.length, 0);

  // Nothing has come back yet for ANY of the in-flight requests — e.g. the
  // profiles fetch resolved with 0 matches while the (usually slower) tests
  // fetch is still running. Keep showing the skeleton rather than "Nothing
  // found", which would otherwise flash before the test results land.
  if (totalCount === 0 && anyLoading) {
    return (
      <div className="flex flex-col gap-3">
        {aiSearching ? (
          <div className="flex items-center gap-2 self-start rounded-full bg-primary/8 px-3 py-1.5 text-xs font-medium text-primary">
            <SparklesIcon className="size-3.5 animate-pulse text-primary" />
            No close match — searching with AI…
          </div>
        ) : null}
        <ResultSkeletons />
      </div>
    );
  }

  const firstError = groups.find((group) => group.testsError)?.testsError ?? null;
  if (firstError) {
    return (
      <p className="rounded-xl border border-destructive/25 bg-destructive/[0.06] px-4 py-3 text-sm font-medium text-destructive">
        {firstError}
      </p>
    );
  }

  const didYouMean = groups.find((group) => group.didYouMean)?.didYouMean ?? null;

  if (totalCount === 0 && browsing) {
    return (
      <EmptyState icon={SearchXIcon}>
        <p className="text-[15px] font-semibold">
          No {SERVICE_TYPE_LABELS[groups[0]?.serviceType ?? "in_house"].toLowerCase()} tests or profiles
          {locationName ? ` at ${locationName}` : ""}
        </p>
      </EmptyState>
    );
  }

  if (totalCount === 0) {
    return (
      <EmptyState icon={SearchXIcon}>
        <p className="text-[15px] font-semibold">No exact match found for &ldquo;{query}&rdquo;</p>
        {didYouMean ? (
          <p className="text-[13.5px]">
            Did you mean{" "}
            <button
              type="button"
              onClick={() => onSuggestion(didYouMean)}
              className="font-semibold text-primary underline-offset-2 hover:underline"
            >
              {didYouMean}
            </button>
            ?
          </p>
        ) : null}
        <p className="text-[13px] text-muted-foreground">
          Try searching with the test name, abbreviation, or profile name.
        </p>
      </EmptyState>
    );
  }

  const nonEmptyGroups = groups.filter((group) => group.testsLoading || group.tests.length > 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="-mb-2 flex items-center justify-between gap-3 px-1 pt-0.5">
        <span className={resultsTitleClassName}>
          {browsing ? `All ${SERVICE_TYPE_LABELS[groups[0]?.serviceType ?? "in_house"]} · ` : ""}
          {totalCount} {browsing ? "item" : "result"}
          {totalCount === 1 ? "" : "s"}
          {locationName ? ` · ${locationName}` : ""}
        </span>
        {browsing ? null : (
          <span className="text-[11.5px] text-muted-foreground max-md:hidden">
            <kbd className="rounded-md border border-border bg-muted px-1.5 py-px font-mono text-[10.5px] font-semibold">Enter</kbd>{" "}
            adds the top result
          </span>
        )}
      </div>
      {aiFound ? (
        <div className="-mb-1 flex items-center gap-2 rounded-xl border border-primary/15 bg-primary/[0.05] px-3 py-2 text-xs text-muted-foreground">
          <SparklesIcon className="size-3.5 shrink-0 text-primary" />
          No close match by name — these were found with AI. Please check before adding.
        </div>
      ) : null}

      {/* What the search names exactly, first: what Enter adds. Its price's
          colour still says in-house (blue) or outsourced (red). */}
      {exactCount > 0 ? (
        <div className="flex flex-col gap-2.5">
          <div className={groupLabelClassName}>
            <span aria-hidden className="size-1.5 rounded-full bg-success" />
            Exact match
            {exactCount > 1 ? <span className={groupCountClassName}>{exactCount}</span> : null}
          </div>
          {exact.tests.map((result) => (
            <TestResultCard
              key={`${result.serviceType}-${result.testId}`}
              result={result}
              added={addedTestIds.has(result.testId)}
              exact
              onAdd={onAdd}
              onRemove={onRemove}
            />
          ))}
          {exact.profiles.map((result) => (
            <PackageResultRow
              key={result.profileId}
              result={result}
              added={addedProfileIds.has(result.profileId)}
              exact
              onAdd={onAddPackage}
              onRemove={onRemovePackage}
            />
          ))}
          {exact.calculated.map((result) => (
            <CalculatedResultCard
              key={result.testId}
              result={result}
              addedTestIds={addedTestIds}
              addedProfileIds={addedProfileIds}
              onAddMany={onAddMany}
              onAddPackage={onAddPackage}
              exact
            />
          ))}
        </div>
      ) : null}

      {/* Then every other match: tests for every service type (in-house,
          then outsourced), then profiles. In "All", only in-house profiles
          are listed — outsourced ones appear when the Outsourced filter is
          picked. */}
      {nonEmptyGroups.map((group) => (
        <div key={`tests-${group.serviceType}`} className="flex flex-col gap-2.5">
          {showGroupHeaders || exactCount > 0 ? (
            <div className={groupLabelClassName}>
              <span
                aria-hidden
                className={
                  group.serviceType === "outsource"
                    ? "size-1.5 rounded-full bg-[oklch(0.55_0.2_25)] dark:bg-[oklch(0.72_0.17_25)]"
                    : "size-1.5 rounded-full bg-primary"
                }
              />
              {SERVICE_TYPE_LABELS[group.serviceType]} tests
              <span className={groupCountClassName}>{group.tests.length}</span>
            </div>
          ) : null}
          {group.testsLoading ? (
            <Skeleton className="h-[72px] w-full rounded-2xl" />
          ) : (
            group.tests.map((result) => (
              <TestResultCard
                key={result.testId}
                result={result}
                added={addedTestIds.has(result.testId)}
                onAdd={onAdd}
                onRemove={onRemove}
              />
            ))
          )}
        </div>
      ))}

      {/* Calculated parameters: no price of their own — each adds the tests it's derived from. */}
      {calculated.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          <div className={groupLabelClassName}>
            Calculated parameters · {calculated.length}
          </div>
          {calculated.map((result) => (
            <CalculatedResultCard
              key={result.testId}
              result={result}
              addedTestIds={addedTestIds}
              addedProfileIds={addedProfileIds}
              onAddMany={onAddMany}
              onAddPackage={onAddPackage}
            />
          ))}
        </div>
      ) : null}

      {/* Then profiles. */}
      {shownProfileGroups.map((group) =>
        group.profilesLoading ? (
          <Skeleton key={`profiles-${group.serviceType}`} className="h-[72px] w-full rounded-2xl" />
        ) : group.profiles.length > 0 ? (
          <ProfileSection
            key={`profiles-${group.serviceType}`}
            label={`${showGroupHeaders ? `${SERVICE_TYPE_LABELS[group.serviceType]} profiles & packages` : "Profiles & packages"} · ${group.profiles.length}`}
            results={group.profiles}
            addedProfileIds={addedProfileIds}
            onAdd={onAddPackage}
            onRemove={onRemovePackage}
          />
        ) : null
      )}
    </div>
  );
}

function ProfileSection({
  label,
  results,
  addedProfileIds,
  onAdd,
  onRemove,
}: {
  label: string;
  results: ProfileSearchResult[];
  addedProfileIds: Set<string>;
  onAdd: (result: ProfileSearchResult) => void;
  onRemove: (profileId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="px-1 pt-1 pb-0.5 text-[11px] font-semibold tracking-[0.08em] text-primary uppercase">{label}</div>
      {results.map((result) => (
        <PackageResultRow
          key={result.profileId}
          result={result}
          added={addedProfileIds.has(result.profileId)}
          onAdd={onAdd}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}
