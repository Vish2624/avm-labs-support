"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { TYPE_DOT } from "./support-test-display";

export interface SupportTestCounts {
  total: number;
  /** Tests whose own switch is on. */
  on: number;
  /** IST at every location. */
  ist: number;
  /** OST at every location. */
  ost: number;
  /** IST at some locations, OST at others. */
  mixed: number;
}

// The master switch for every support-only test. It starts off: until an
// admin switches it on, nothing on this page reaches the team.
export function SupportMasterCard({
  enabled,
  counts,
  loading,
  failed = false,
  onChange,
}: {
  enabled: boolean;
  counts: SupportTestCounts;
  /** The first load hasn't finished: the switch's state isn't known yet. */
  loading: boolean;
  /** The first load failed (the list below says why). */
  failed?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const on = !loading && enabled;
  const tileState = !loading ? "ready" : failed ? "failed" : "loading";

  return (
    <section
      aria-labelledby="support-master-title"
      className={cn(
        "relative overflow-hidden rounded-[20px] border p-5 shadow-card transition-colors md:p-6",
        loading ? "border-border bg-card" : on ? "border-success/30 bg-card" : "border-warning/50 bg-warning/[0.07]"
      )}
    >
      <span
        aria-hidden
        className={cn("absolute inset-y-0 left-0 w-1", loading ? "bg-border" : on ? "bg-success" : "bg-warning")}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-1 basis-80 items-start gap-4">
          <span
            className={cn(
              "grid size-12 shrink-0 place-items-center rounded-2xl",
              loading
                ? "bg-muted text-muted-foreground"
                : on
                  ? "bg-success/12 text-success-foreground"
                  : "bg-warning/20 text-warning-foreground"
            )}
          >
            {on ? <EyeIcon className="size-5" aria-hidden /> : <EyeOffIcon className="size-5" aria-hidden />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="support-master-title" className="text-[15px] font-semibold">
                Master switch — all support tests
              </h2>
              {loading ? null : (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase",
                    on ? "bg-success/12 text-success-foreground" : "bg-warning/20 text-warning-foreground"
                  )}
                >
                  <span aria-hidden className={cn("size-1.5 rounded-full", on ? "bg-success" : "bg-warning")} />
                  {on ? "On" : "Off"}
                </span>
              )}
            </div>
            <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {loading ? (
                failed ? (
                  "Couldn't check the master switch — see below."
                ) : (
                  "Checking the master switch…"
                )
              ) : on ? (
                <>
                  <span className="font-semibold text-foreground">On:</span> the team sees the {counts.on} support test
                  {counts.on === 1 ? "" : "s"} switched on below, in search, quotes, the WhatsApp reply and the Support
                  Assistant. Switch it off to hide every support test at once — nothing is deleted.
                </>
              ) : (
                <>
                  <span className="font-semibold text-foreground">Off: nothing on this page is shown to the team.</span>{" "}
                  Search, quotes, the WhatsApp reply and the Support Assistant don&rsquo;t see any support test until you
                  switch this on. Then every test switched on below appears at once.
                </>
              )}
            </p>
          </div>
        </div>

        {/* Not a <label>: Base UI would name the switch after this changing text instead of its aria-label. */}
        <div className="flex shrink-0 items-center gap-3 rounded-full border border-border bg-card py-2 pr-3 pl-4 shadow-card">
          <span aria-hidden className="text-[13px] font-semibold">
            {loading ? "…" : on ? "Shown to the team" : "Hidden from the team"}
          </span>
          <Switch
            checked={on}
            disabled={loading}
            onCheckedChange={onChange}
            aria-label="Master switch: show support tests to the team"
          />
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <CountTile label="Total" value={counts.total} state={tileState} />
        <CountTile label="Switched on" value={counts.on} state={tileState} dot="bg-success" />
        <CountTile label="IST" value={counts.ist} state={tileState} dot={TYPE_DOT.in_house} hint="IST at every location" />
        <CountTile label="OST" value={counts.ost} state={tileState} dot={TYPE_DOT.outsource} hint="OST at every location" />
        <CountTile
          label="Mixed"
          value={counts.mixed}
          state={tileState}
          dot={cn(TYPE_DOT.in_house, "ring-2 ring-[oklch(0.55_0.2_25)] dark:ring-[oklch(0.72_0.17_25)]")}
          hint="IST at some locations, OST at others"
        />
      </dl>
    </section>
  );
}

function CountTile({
  label,
  value,
  state,
  dot,
  hint,
}: {
  label: string;
  value: number;
  state: "ready" | "loading" | "failed";
  dot?: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border/70 bg-card/70 px-3.5 py-2.5" title={hint}>
      <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {dot ? <span aria-hidden className={cn("size-2 rounded-full", dot)} /> : null}
        {label}
      </dt>
      <dd className="mt-0.5 text-xl font-bold tabular-nums">
        {state === "loading" ? (
          <Skeleton className="mt-1 h-6 w-10" />
        ) : state === "failed" ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}
