import { ProfileTestList } from "./profile-test-list";
import type { ProfileTestSummary } from "@/types/profile";

// Expanded view of one profile: its description and full test roster.
export function ProfileDetail({
  description,
  tests,
  matchedTestIds,
}: {
  description: string | null;
  tests: ProfileTestSummary[];
  matchedTestIds?: Set<string>;
}) {
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border bg-muted/40 p-4 avm-fade-up">
      {description ? <p className="text-sm leading-relaxed text-muted-foreground">{description}</p> : null}
      <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        Tests in this package · {tests.length}
      </p>
      <ProfileTestList tests={tests} matchedTestIds={matchedTestIds} />
    </div>
  );
}
