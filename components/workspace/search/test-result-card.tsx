"use client";

import { CheckIcon, ClockIcon, PlusIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format-currency";
import { formatTat, hasTat } from "@/lib/utils/format-tat";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import { AvailabilityPill } from "../availability-pill";
import { useQuote } from "../quote/quote-provider";
import type { SearchTestResult } from "@/types/search";

// Fixed-width Add / Added toggle shared by test and package result rows, so
// prices line up in one column regardless of which state a row is in.
export function AddToggleButton({
  added,
  label,
  onAdd,
  onRemove,
}: {
  added: boolean;
  label: string;
  onAdd: () => void;
  onRemove: () => void;
}) {
  return added ? (
    <button
      type="button"
      aria-label={`Remove ${label}`}
      onClick={onRemove}
      className="group/added h-9 w-[88px] shrink-0 rounded-xl border border-success/30 bg-success/12 text-[13px] font-semibold text-success-foreground transition-[background,color,border-color,scale] duration-200 avm-added hover:border-destructive/30 hover:bg-destructive/10 hover:text-destructive active:scale-95"
    >
      <span className="inline-flex items-center gap-1 group-hover/added:hidden avm-check">
        <CheckIcon aria-hidden className="size-3.5" strokeWidth={3} />
        Added
      </span>
      <span className="hidden group-hover/added:inline-block group-hover/added:avm-fade-in">Remove</span>
    </button>
  ) : (
    <button
      type="button"
      aria-label={`Add ${label}`}
      onClick={onAdd}
      className="inline-flex h-9 w-[88px] shrink-0 items-center justify-center gap-1 rounded-xl border border-primary/20 bg-primary/8 text-[13px] font-semibold text-primary transition-[background,color,border-color,transform,translate,scale,rotate,box-shadow] duration-200 avm-fade-in hover:-translate-y-px hover:border-primary hover:bg-primary hover:text-primary-foreground hover:shadow-lift active:scale-95 dark:bg-primary/15"
    >
      <PlusIcon aria-hidden className="size-3.5" strokeWidth={3} />
      Add
    </button>
  );
}

/** Green border + tint for a result whose name/code/alias matches the search exactly. */
export const EXACT_MATCH_ROW_CLASS =
  "border-success/55 bg-success/[0.05] ring-1 ring-success/15 hover:border-success hover:bg-success/[0.08] dark:border-success/50 dark:bg-success/[0.08]";

export function ExactMatchTag() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success/12 px-2 py-0.5 text-[10.5px] font-semibold tracking-wide text-success-foreground">
      <CheckIcon aria-hidden className="size-3" strokeWidth={3} />
      EXACT MATCH
    </span>
  );
}

// Stands in for "+ Add" on a test a profile on the quote already includes —
// adding it again would charge for it twice.
function IncludedTag({ profileName }: { profileName: string }) {
  return (
    <span
      title={`Already included in ${profileName}`}
      className="grid h-9 w-[88px] shrink-0 place-items-center rounded-xl border border-border bg-muted text-center text-[12px] leading-tight font-semibold text-muted-foreground avm-fade-in"
    >
      In profile ✓
    </span>
  );
}

// Single test search result row (name, code, TAT, availability, price, add).
export function TestResultCard({
  result,
  added,
  onAdd,
  onRemove,
  exact = false,
}: {
  result: SearchTestResult;
  added: boolean;
  onAdd: (result: SearchTestResult) => void;
  onRemove: (testId: string) => void;
  /** The search matched this test exactly — shown with a green border. */
  exact?: boolean;
}) {
  const showAlias =
    !result.includedParameter &&
    result.matchType === "alias" &&
    result.matchedAlias &&
    !result.officialName.toLowerCase().includes(result.matchedAlias.toLowerCase());
  const { lineItems } = useQuote();
  const inProfile = added
    ? null
    : lineItems.find((line) => line.kind === "package" && line.tests.some((test) => test.testId === result.testId));

  return (
    <div
      className={cn(
        // A quick fade, no stagger — results change on every keystroke.
        "relative flex items-center gap-4 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-card avm-row-quick max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-2.5",
        "transition-[background,border-color,transform,translate,scale,rotate,box-shadow] duration-300 hover:-translate-y-px hover:border-primary/25 hover:shadow-lift",
        exact && EXACT_MATCH_ROW_CLASS,
        result.availability === "unavailable" && "opacity-60"
      )}
    >
      {added ? <span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl avm-flash" /> : null}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 max-md:basis-full">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15px] leading-snug font-semibold text-foreground">{result.officialName}</span>
          <span className="rounded-md border border-border bg-muted px-1.5 py-px font-mono text-[11.5px] text-muted-foreground">
            {result.code}
          </span>
          {exact ? <ExactMatchTag /> : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
          {hasTat(result.tatText) ? (
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <ClockIcon aria-hidden className="size-3.5 text-muted-foreground/70" />
              Ready in {formatTat(result.tatText)}
            </span>
          ) : null}
          <AvailabilityPill status={result.availability} />
          {result.includedParameter ? (
            <span className="font-medium text-primary">includes {result.includedParameter}</span>
          ) : showAlias ? (
            <span className="font-medium text-primary">matched &ldquo;{result.matchedAlias}&rdquo;</span>
          ) : null}
          {inProfile ? <span className="font-medium text-success-foreground">included in {inProfile.name}</span> : null}
        </div>
      </div>
      <span
        className={cn(
          "shrink-0 text-base font-bold tracking-tight whitespace-nowrap tabular-nums max-md:ml-auto",
          // In-house prices in blue, outsourced in red.
          result.serviceType === "outsource" ? "text-[oklch(0.55_0.2_25)] dark:text-[oklch(0.72_0.17_25)]" : "text-primary"
        )}
        title={AVAILABILITY_LABELS[result.availability]}
      >
        {formatCurrency(result.price)}
      </span>
      {inProfile ? (
        <IncludedTag profileName={inProfile.name} />
      ) : (
        <AddToggleButton
          added={added}
          label={result.officialName}
          onAdd={() => onAdd(result)}
          onRemove={() => onRemove(result.testId)}
        />
      )}
    </div>
  );
}
