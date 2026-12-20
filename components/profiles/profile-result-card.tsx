"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckIcon, ChevronDownIcon, ClockIcon, FlaskConicalIcon, PackageIcon, PlusIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useQuote } from "@/components/workspace/quote/quote-provider";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format-currency";
import { formatTat, hasTat } from "@/lib/utils/format-tat";
import { AVAILABILITY_LABELS, AVAILABILITY_BADGE_VARIANT } from "@/lib/constants/availability";
import { SERVICE_TYPE_LABELS } from "@/lib/constants/service-types";
import { ProfileDetail } from "./profile-detail";
import type { ProfileSearchResult, ProfileSuggestion } from "@/types/profile";

/** Shared with the quote's own "Switched to …" toast, so adding shows one pop-up, not two. */
const PACKAGE_TOAST_ID = "quote-package";

// Single profile result — works for both "search by name" (ProfileSearchResult,
// no match info) and "search by test names" (ProfileSuggestion, ranked by
// overlap) modes. Expands in place to show the profile's full test roster.
export function ProfileResultCard({
  result,
  index = 0,
}: {
  result: ProfileSuggestion | ProfileSearchResult;
  /** Position in the list — staggers the cards' entrance. */
  index?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const match = "matchedCount" in result ? result : null;
  // The quote is shared with the Quote Builder, so a package found here
  // goes straight onto it — no searching for it again over there.
  const router = useRouter();
  const { lineItems, applyPackage } = useQuote();
  const added = lineItems.some((line) => line.kind === "package" && line.profileId === result.profileId);
  function addToQuote() {
    applyPackage({
      kind: "package",
      profileId: result.profileId,
      code: result.code,
      name: result.name,
      tests: result.tests,
      size: result.size ?? null,
      price: result.price,
      tatText: result.tatText,
      serviceType: result.serviceType,
      availability: result.availability,
    });
    toast.success(`${result.name} added to the quote`, {
      id: PACKAGE_TOAST_ID,
      action: { label: "Open quote", onClick: () => router.push("/workspace") },
    });
  }

  const special = result.serviceType === "outsource";

  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-card p-5 shadow-card avm-row-in transition-[box-shadow,border-color,transform] duration-200 hover:border-primary/25 hover:shadow-lift",
        expanded && "border-primary/25 shadow-lift"
      )}
      style={{ animationDelay: `${Math.min(index, 10) * 35}ms` }}
    >
      <div className="flex flex-wrap items-start gap-4">
        <span
          aria-hidden
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl max-sm:hidden",
            special
              ? "bg-[oklch(0.55_0.2_25/0.09)] text-[oklch(0.55_0.2_25)] dark:text-[oklch(0.72_0.17_25)]"
              : "bg-primary/8 text-primary"
          )}
        >
          <PackageIcon className="size-5" />
        </span>

        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={cn(
                "rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase",
                special
                  ? "bg-[oklch(0.55_0.2_25/0.1)] text-[oklch(0.55_0.2_25)] dark:text-[oklch(0.72_0.17_25)]"
                  : "bg-primary/10 text-primary"
              )}
            >
              {special ? SERVICE_TYPE_LABELS.outsource : "Profile"}
            </span>
            <Badge variant={AVAILABILITY_BADGE_VARIANT[result.availability]} className="rounded-md text-[10.5px] font-semibold tracking-wide">
              {AVAILABILITY_LABELS[result.availability]}
            </Badge>
            {match ? (
              <Badge variant="secondary" className="rounded-md text-[10.5px] font-semibold tracking-wide">
                covers {match.matchPercentage}%
              </Badge>
            ) : null}
          </div>
          <p className="mt-1.5 text-[15px] leading-snug font-semibold text-foreground md:text-base">{result.name}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <FlaskConicalIcon className="size-3.5" aria-hidden />
              <span>
                <span className="font-semibold text-foreground tabular-nums">{result.tests.length}</span> test
                {result.tests.length === 1 ? "" : "s"} included
              </span>
            </span>
            {hasTat(result.tatText) ? (
              <span className="inline-flex items-center gap-1.5">
                <ClockIcon className="size-3.5" aria-hidden />
                ready in {formatTat(result.tatText)}
              </span>
            ) : null}
            {"includedTest" in result && (result.includedTest || result.includedGroup) ? (
              <span>
                Includes{" "}
                <span className="font-medium text-foreground">
                  {result.includedTest?.officialName ?? result.includedGroup}
                </span>
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end text-right max-sm:w-full max-sm:flex-row max-sm:items-baseline max-sm:justify-between">
          <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Price</span>
          <span className="text-xl font-bold tracking-tight text-foreground tabular-nums">
            {formatCurrency(result.price)}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
        {match ? (
          <p className="text-xs text-muted-foreground">
            Covers{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {match.matchedCount} of your {match.requestedCount}
            </span>{" "}
            requested test
            {match.requestedCount === 1 ? "" : "s"} · {match.profileTestCount} tests in the package
          </p>
        ) : (
          <span />
        )}
        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-[13.5px] font-semibold text-foreground shadow-card transition-colors duration-200 hover:bg-muted"
          >
            {expanded ? "Hide tests" : "See tests"}
            <ChevronDownIcon
              className={cn("size-4 text-muted-foreground transition-transform duration-200", expanded && "rotate-180")}
              aria-hidden
            />
          </button>
          {added ? (
            <span className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-success/12 px-4 text-[13.5px] font-semibold text-success-foreground ring-1 ring-success/25 avm-check">
              <CheckIcon className="size-4" strokeWidth={2.5} aria-hidden />
              Added
            </span>
          ) : (
            <button
              type="button"
              onClick={addToQuote}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-[13.5px] font-semibold text-primary-foreground transition-[transform,box-shadow,background] duration-200 hover:-translate-y-px hover:shadow-lift active:translate-y-0"
            >
              <PlusIcon className="size-4" strokeWidth={2.5} aria-hidden />
              Add to quote
            </button>
          )}
        </div>
      </div>

      {expanded ? (
        <ProfileDetail
          description={result.description}
          tests={result.tests}
          matchedTestIds={
            match
              ? new Set(match.matchedTestIds)
              : "includedTest" in result && result.includedTest
                ? new Set([result.includedTest.testId])
                : undefined
          }
        />
      ) : null}
    </div>
  );
}
