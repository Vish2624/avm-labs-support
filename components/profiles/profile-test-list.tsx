import { CheckIcon, PlusIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ProfileTestSummary } from "@/types/profile";

// Tests included in a profile bundle. In "search by test names" mode,
// matchedTestIds marks the ones the agent asked about in green and the
// rest in red.
export function ProfileTestList({
  tests,
  matchedTestIds,
}: {
  tests: ProfileTestSummary[];
  matchedTestIds?: Set<string>;
}) {
  if (tests.length === 0) {
    return <p className="text-xs text-muted-foreground">No tests are listed for this profile.</p>;
  }

  return (
    <ul className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
      {tests.map((test, index) => {
        const matched = matchedTestIds?.has(test.testId) ?? false;
        return (
          <li
            key={test.testId}
            title={matchedTestIds ? (matched ? "Requested" : "Not requested") : undefined}
            className={cn(
              "flex min-w-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px]",
              matched
                ? "border-success/25 bg-success/10 text-success-foreground"
                : matchedTestIds
                  ? "border-destructive/15 bg-destructive/[0.06] text-destructive"
                  : "border-border bg-card text-foreground"
            )}
          >
            {matchedTestIds ? (
              <span
                aria-hidden
                className={cn(
                  "grid size-5 shrink-0 place-items-center rounded-full",
                  matched ? "bg-success/20" : "bg-destructive/12"
                )}
              >
                {matched ? <CheckIcon className="size-3" strokeWidth={3} /> : <PlusIcon className="size-3" strokeWidth={3} />}
              </span>
            ) : (
              <span
                aria-hidden
                className="grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[10.5px] font-semibold text-muted-foreground tabular-nums"
              >
                {index + 1}
              </span>
            )}
            <span className="min-w-0 flex-1 leading-snug font-medium">{test.officialName}</span>
          </li>
        );
      })}
    </ul>
  );
}
