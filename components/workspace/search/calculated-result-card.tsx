"use client";

import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format-currency";
import { sumMoney } from "@/lib/pricing/money";
import { EXACT_MATCH_ROW_CLASS, ExactMatchTag } from "./test-result-card";
import { useTestsInQuotedProfiles } from "../quote/quote-provider";
import type { CalculatedSearchResult, SearchTestResult } from "@/types/search";
import type { ProfileSearchResult } from "@/types/profile";

/** Whether a calculated parameter can be quoted here: its profile is offered, or it has tests to add. */
export function calculatedIsOrderable(result: CalculatedSearchResult): boolean {
  return result.viaProfileCode ? result.viaProfile !== null : result.sources.length > 0;
}

// A calculated parameter (e.g. Serum Globulin) matched in the Quote search.
// It has no price of its own: the card says what it's calculated from and
// adds the tests to order — the ones not already on the quote — in one click.
// One that's only done as part of a profile (eGFR -> Kidney Function Test)
// offers that whole profile instead. A group of tests inside profiles
// (Pancreatic Profile) shows the same way: its tests to add, and the
// profiles it's part of.
export function CalculatedResultCard({
  result,
  addedTestIds,
  addedProfileIds,
  onAddMany,
  onAddPackage,
  exact = false,
}: {
  result: CalculatedSearchResult;
  addedTestIds: Set<string>;
  addedProfileIds: Set<string>;
  onAddMany: (results: SearchTestResult[]) => void;
  onAddPackage: (result: ProfileSearchResult) => void;
  /** The search matched this parameter's name exactly — shown with a green border. */
  exact?: boolean;
}) {
  const profile = result.viaProfile;
  // A group inside profiles (Pancreatic Profile): its tests, and the profiles that include it.
  const group = result.kind === "group";
  const partOf = result.partOf ?? [];
  const inQuotedProfiles = useTestsInQuotedProfiles();
  const toAdd = result.sources.filter((source) => !addedTestIds.has(source.testId) && !inQuotedProfiles.has(source.testId));
  const currency = result.sources[0]?.price.currency;
  const total = result.viaProfileCode
    ? (profile?.price ?? null)
    : currency
      ? sumMoney(result.sources.map((source) => source.price), currency)
      : null;
  const orderNames = result.sources.map((source) => source.officialName);
  // Only spelled out when it differs from "calculated from" (a source that is itself calculated was expanded).
  const orderDiffers = orderNames.join("|") !== result.sourceNames.join("|");

  return (
    <div
      className={cn(
        "relative rounded-2xl border border-dashed border-primary/30 bg-muted/30 px-4 py-3.5 avm-row-quick dark:border-primary/35",
        exact && EXACT_MATCH_ROW_CLASS
      )}
    >
      <div className="flex items-center gap-3.5 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 max-md:basis-full">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] leading-snug font-semibold text-foreground">{result.officialName}</span>
            <span className="rounded-full border border-border bg-card px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground">
              {group ? "GROUP" : "CALCULATED"}
            </span>
            {exact ? <ExactMatchTag /> : null}
          </div>
          {result.sourceNames.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              {group ? "Tests: " : "Calculated from "}
              <span className="font-medium text-foreground">{result.sourceNames.join(" + ")}</span>
            </span>
          ) : null}
          {group && partOf.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              Part of <span className="font-medium text-foreground">{partOf.join(", ")}</span>
            </span>
          ) : null}
          {result.viaProfileCode ? (
            profile ? (
              <span className="text-xs text-muted-foreground">
                Only done as part of the <span className="font-medium text-foreground">{profile.name}</span>
              </span>
            ) : (
              <span className="text-xs text-[oklch(0.55_0.15_60)] dark:text-[oklch(0.8_0.13_75)]">
                Only done as part of profile {result.viaProfileCode}, which isn&apos;t offered here
              </span>
            )
          ) : orderDiffers && orderNames.length > 0 ? (
            <span className="text-xs text-muted-foreground">
              Order: <span className="font-medium text-foreground">{orderNames.join(" + ")}</span>
            </span>
          ) : null}
          {!result.viaProfileCode && result.unpricedSources.length > 0 ? (
            <span className="text-xs text-[oklch(0.55_0.15_60)] dark:text-[oklch(0.8_0.13_75)]">
              Not in the price list: {result.unpricedSources.join(", ")}
            </span>
          ) : null}
          {result.description ? <span className="text-xs text-muted-foreground">{result.description}</span> : null}
        </div>
        {total ? (
          <span className="shrink-0 text-base font-bold tracking-tight whitespace-nowrap text-primary tabular-nums max-md:ml-auto">
            {formatCurrency(total)}
          </span>
        ) : null}
        {result.viaProfileCode ? (
          profile ? (
            addedProfileIds.has(profile.profileId) ? (
              <span className="grid h-9 shrink-0 place-items-center rounded-xl border border-success/30 bg-success/12 px-3.5 text-[13px] font-semibold text-success-foreground">
                Added ✓
              </span>
            ) : (
              <button
                type="button"
                aria-label={`Add ${profile.name}`}
                onClick={() => onAddPackage(profile)}
                className="h-9 shrink-0 rounded-xl border border-primary/20 bg-primary/8 px-3.5 text-[13px] font-semibold whitespace-nowrap text-primary transition-[background,color,border-color,translate,scale,box-shadow] duration-200 hover:-translate-y-px hover:border-primary hover:bg-primary hover:text-primary-foreground hover:shadow-lift active:scale-95 dark:bg-primary/15"
              >
                + Add {profile.name}
              </button>
            )
          ) : null
        ) : result.sources.length === 0 ? null : toAdd.length === 0 ? (
          <span className="grid h-9 w-[88px] shrink-0 place-items-center rounded-xl border border-success/30 bg-success/12 text-[13px] font-semibold text-success-foreground">
            Added ✓
          </span>
        ) : (
          <button
            type="button"
            aria-label={`Add the tests for ${result.officialName}`}
            onClick={() => onAddMany(toAdd)}
            className="h-9 shrink-0 rounded-xl border border-primary/20 bg-primary/8 px-3.5 text-[13px] font-semibold whitespace-nowrap text-primary transition-[background,color,border-color,translate,scale,box-shadow] duration-200 hover:-translate-y-px hover:border-primary hover:bg-primary hover:text-primary-foreground hover:shadow-lift active:scale-95 dark:bg-primary/15"
          >
            + Add {toAdd.length} test{toAdd.length === 1 ? "" : "s"}
          </button>
        )}
      </div>
    </div>
  );
}
