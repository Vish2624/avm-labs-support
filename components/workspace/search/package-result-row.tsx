"use client";

import { useState } from "react";
import { ChevronDownIcon, ClockIcon, PackageIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format-currency";
import { formatTat, hasTat } from "@/lib/utils/format-tat";
import { AvailabilityPill } from "../availability-pill";
import { AddToggleButton, EXACT_MATCH_ROW_CLASS, ExactMatchTag } from "./test-result-card";
import { ProfileTestList } from "@/components/profiles/profile-test-list";
import { isPackage } from "@/lib/search/matching/is-package-name";
import type { ProfileSearchResult } from "@/types/profile";

// A package (profile) matched by name — or by containing the searched
// test/parameter — in the Quote search. Adding it puts
// the package itself on the quote at its fixed bundle price.
export function PackageResultRow({
  result,
  added,
  onAdd,
  onRemove,
  exact = false,
}: {
  result: ProfileSearchResult;
  added: boolean;
  onAdd: (result: ProfileSearchResult) => void;
  onRemove: (profileId: string) => void;
  /** The search matched this profile's name exactly — shown with a green border. */
  exact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={cn(
        // Bordered and lightly tinted so packages read as distinct from the
        // plain test rows listed above them.
        "relative overflow-hidden rounded-2xl border border-primary/20 bg-card px-4 py-3.5 shadow-card avm-row-quick transition-[background,border-color,transform,translate,scale,rotate,box-shadow] duration-300 hover:-translate-y-px hover:border-primary/35 hover:shadow-lift dark:border-primary/25",
        // A blue accent edge marks a profile / package.
        "before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-primary/70",
        exact && EXACT_MATCH_ROW_CLASS,
        result.availability === "unavailable" && "opacity-60"
      )}
    >
      {added ? <span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl avm-flash" /> : null}
      <div className="relative flex items-center gap-3.5 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-2.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 max-md:basis-full">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] leading-snug font-semibold text-foreground">{result.name}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/8 px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-primary">
              <PackageIcon aria-hidden className="size-3" />
              {isPackage(result) ? "PACKAGE" : "PROFILE"}
            </span>
            {exact ? <ExactMatchTag /> : null}
          </div>
          {result.includedTest || result.includedGroup ? (
            <span className="text-xs text-muted-foreground">
              Includes{" "}
              <span className="font-medium text-foreground">
                {result.includedTest?.officialName ?? result.includedGroup}
              </span>
            </span>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="inline-flex items-center gap-0.5 rounded-full border border-border bg-muted/60 py-0.5 pr-1.5 pl-2 font-semibold whitespace-nowrap text-foreground/80 transition-colors hover:border-primary/30 hover:bg-primary/8 hover:text-primary"
            >
              {result.tests.length} test{result.tests.length === 1 ? "" : "s"}
              <ChevronDownIcon
                aria-hidden
                className={cn("size-3.5 transition-transform duration-200", expanded && "rotate-180")}
              />
            </button>
            {hasTat(result.tatText) ? (
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <ClockIcon aria-hidden className="size-3.5 text-muted-foreground/70" />
                Ready in {formatTat(result.tatText)}
              </span>
            ) : null}
            <AvailabilityPill status={result.availability} />
          </div>
        </div>
        <span className={cn(
          "shrink-0 text-base font-bold tracking-tight whitespace-nowrap tabular-nums max-md:ml-auto",
          // In-house prices in blue, outsourced in red.
          result.serviceType === "outsource" ? "text-[oklch(0.55_0.2_25)] dark:text-[oklch(0.72_0.17_25)]" : "text-primary"
        )}>
          {formatCurrency(result.price)}
        </span>
        <AddToggleButton
          added={added}
          label={result.name}
          onAdd={() => onAdd(result)}
          onRemove={() => onRemove(result.profileId)}
        />
      </div>
      {expanded ? (
        <div className="mt-3 border-t border-border pt-3">
          <ProfileTestList tests={result.tests} />
        </div>
      ) : null}
    </div>
  );
}
