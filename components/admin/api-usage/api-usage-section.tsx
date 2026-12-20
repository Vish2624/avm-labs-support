import { deleteApiCallsBefore, listApiCallsSince, listApiKeys } from "@/lib/database/api-keys";
import {
  groupBy,
  keyState,
  lastQuotaDays,
  quotaDayOf,
  quotaDayStart,
  statsOf,
  successRate,
} from "@/lib/api-usage/summarize";
import { ApiKeysPanel, type KeyRow } from "@/components/admin/api-usage/api-keys-panel";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { BarChart3Icon, CalendarDaysIcon, LayersIcon, PowerOffIcon } from "lucide-react";
import { AdminCard, AdminEmpty, adminCardClass, adminTableStyles } from "@/components/admin/admin-ui";
import type { ApiCall } from "@/types/api-key";

const DAY = 86_400_000;
/** Calls older than this are deleted when the page is opened, so the log stays small. */
const KEEP_DAYS = 30;
const WEEK_DAYS = 7;

/** The feature names lib/ai/gemini.ts logs calls under. */
const FEATURE_LABELS: Record<string, string> = {
  paste: "Paste text",
  image: "Prescription images",
  search: "Search tests (AI)",
  assistant: "Support Assistant",
};

const seconds = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);
const percent = (rate: number | null) => (rate === null ? "—" : `${Math.round(rate * 100)}%`);

function StatTile({ label, value, note, tone }: { label: string; value: string; note: string; tone?: "red" | "amber" }) {
  return (
    <div
      className={cn(
        adminCardClass,
        "flex flex-col gap-1 p-5",
        tone === "red" && "border-destructive/30 bg-destructive/[0.03]",
        tone === "amber" && "border-warning/50 bg-warning/[0.05]"
      )}
    >
      <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
      <span
        className={cn(
          "mt-1 text-[28px] leading-tight font-bold tracking-tight tabular-nums",
          tone === "red" && "text-destructive",
          tone === "amber" && "text-warning-foreground"
        )}
      >
        {value}
      </span>
      <span className="text-xs text-muted-foreground">{note}</span>
    </div>
  );
}

async function loadCalls(now: Date): Promise<ApiCall[] | null> {
  try {
    await deleteApiCallsBefore(new Date(now.getTime() - KEEP_DAYS * DAY).toISOString()).catch(() => {});
    return await listApiCallsSince(new Date(quotaDayStart(now).getTime() - (WEEK_DAYS - 1) * DAY - DAY).toISOString());
  } catch {
    return null;
  }
}

// API usage — every Gemini key the app uses (Vercel env keys + keys added
// here), what each is for, how many requests it has made today against its
// daily limit, success rates and response times, per feature and over the
// week. Counts come from api_calls (lib/ai/gemini.ts logs every request);
// Google doesn't report a free key's remaining quota, so "left" is the
// admin's daily limit minus what was counted. Shown on the System health
// page; the caller checks requireAdmin().
export async function ApiUsageSection() {
  const now = new Date();
  const [keys, calls] = await Promise.all([listApiKeys(), loadCalls(now)]);

  const dayStart = quotaDayStart(now);
  const nextReset = new Date(dayStart.getTime() + DAY);
  const hoursLeft = Math.max(0, (nextReset.getTime() - now.getTime()) / 3_600_000);
  const resetText = `Daily limits reset at midnight US Pacific — ${nextReset.toLocaleTimeString("en-GB", {
    timeZone: "Asia/Dubai",
    hour: "2-digit",
    minute: "2-digit",
  })} Dubai time, in ${Math.floor(hoursLeft)} h ${Math.round((hoursLeft % 1) * 60)} min.`;

  const header = (
    <div className="flex items-start gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary">
        <BarChart3Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <h2 className="text-lg font-bold tracking-tight">API usage</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          Which feature uses each Gemini key and how many requests they&apos;ve made today. {resetText}
        </p>
      </div>
    </div>
  );

  // The usage tables haven't been created yet: the app still runs on the
  // Vercel keys (listed above under Gemini keys), it just can't count calls.
  if (keys === null || calls === null) {
    return (
      <section className="flex flex-col gap-4">
        {header}
        <div className={cn(adminCardClass, "flex items-start gap-4 p-5 text-sm md:p-6")}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
            <PowerOffIcon className="size-5" aria-hidden />
          </span>
          <div className="flex flex-col gap-1.5">
            <p className="text-[15px] font-semibold">Request counting is switched off</p>
            <p className="leading-relaxed text-muted-foreground">
              Everything works — AI features use the keys set in Vercel (see Gemini keys above). To see requests per key, daily
              limits and to add or pause keys here, open Supabase → SQL Editor, paste the contents of{" "}
              <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11.5px]">supabase/migrations/20260930120000_api_keys.sql</code>{" "}
              and click Run, then press Refresh.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const today = calls.filter((call) => new Date(call.createdAt) >= dayStart);
  const todayByKey = groupBy(today, (call) => call.keyId);
  const rows: KeyRow[] = keys.map((key) => {
    const stats = statsOf(todayByKey.get(key.id) ?? []);
    return { key, state: keyState(key, stats), today: stats, successRate: successRate(stats) };
  });
  // Working keys first, then problems, then unused / paused.
  const ORDER = { limit: 0, failing: 1, working: 2, idle: 3, missing: 4, paused: 5 } as const;
  rows.sort((a, b) => ORDER[a.state] - ORDER[b.state]);

  const all = statsOf(today);
  const atLimit = rows.filter((row) => row.state === "limit").length;
  const inUse = rows.filter((row) => row.key.active && row.key.hint).length;
  const limitTotal = rows.reduce((sum, row) => sum + (row.key.active && row.key.hint ? (row.key.dailyLimit ?? 0) : 0), 0);
  const allHaveLimits = rows.every((row) => !row.key.active || !row.key.hint || row.key.dailyLimit);

  const byFeature = [...groupBy(today, (call) => call.feature)].map(([feature, featureCalls]) => {
    const stats = statsOf(featureCalls);
    const keyNames = [...new Set(featureCalls.map((call) => keys.find((key) => key.id === call.keyId)?.label ?? "Deleted key"))];
    return { feature, stats, keyNames };
  });

  const days = lastQuotaDays(now, WEEK_DAYS);
  const weekByKey = groupBy(calls, (call) => call.keyId);
  const week = keys.map((key) => {
    const perDay = groupBy(weekByKey.get(key.id) ?? [], (call) => quotaDayOf(call.createdAt));
    return { key, counts: days.map((day) => statsOf(perDay.get(day) ?? []).used) };
  });
  const dayTotals = days.map((_, i) => week.reduce((sum, row) => sum + row.counts[i], 0));
  const dayLabel = (day: string) =>
    new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

  return (
    <section className="flex flex-col gap-6">
      {header}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label="Requests today"
          value={all.used.toLocaleString()}
          note={
            allHaveLimits && limitTotal > 0
              ? `of ${limitTotal.toLocaleString()} across ${inUse} key${inUse === 1 ? "" : "s"}`
              : `across ${inUse} key${inUse === 1 ? "" : "s"} in use`
          }
        />
        <StatTile
          label="Success rate"
          value={percent(successRate(all))}
          note={`${all.failed} failed · ${all.quota} refused for limits`}
          tone={(successRate(all) ?? 1) < 0.8 ? "red" : (successRate(all) ?? 1) < 0.95 ? "amber" : undefined}
        />
        <StatTile label="Typical response" value={seconds(all.p50)} note={`slowest 5% take ${seconds(all.p95)} or more`} />
        <StatTile
          label="Keys at their limit"
          value={String(atLimit)}
          note={atLimit > 0 ? "other keys are covering for them" : "none today"}
          tone={atLimit > 0 ? "red" : undefined}
        />
      </div>

      <ApiKeysPanel rows={rows} />

      <AdminCard icon={LayersIcon} title="By feature · today" bodyClassName={cn("p-0 md:p-0", adminTableStyles)}>
        {byFeature.length === 0 ? (
          <AdminEmpty icon={LayersIcon} title="No requests yet today." />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Feature</TableHead>
                  <TableHead className="text-right">Requests</TableHead>
                  <TableHead className="text-right">Success</TableHead>
                  <TableHead className="text-right">Typical time</TableHead>
                  <TableHead className="text-right">Slowest 5%</TableHead>
                  <TableHead>Keys used</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {byFeature.map(({ feature, stats, keyNames }) => (
                  <TableRow key={feature}>
                    <TableCell className="font-semibold">{FEATURE_LABELS[feature] ?? feature}</TableCell>
                    <TableCell className="text-right tabular-nums">{stats.used.toLocaleString()}</TableCell>
                    <TableCell className="text-right tabular-nums">{percent(successRate(stats))}</TableCell>
                    <TableCell className="text-right tabular-nums">{seconds(stats.p50)}</TableCell>
                    <TableCell className="text-right tabular-nums">{seconds(stats.p95)}</TableCell>
                    <TableCell className="whitespace-normal text-muted-foreground">{keyNames.join(", ")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </AdminCard>

      <section className="flex flex-col gap-3">
        <AdminCard
          icon={CalendarDaysIcon}
          title={`Requests per key · last ${WEEK_DAYS} days`}
          bodyClassName={cn("p-0 md:p-0", adminTableStyles)}
        >
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Key</TableHead>
                  {days.map((day, i) => (
                    <TableHead key={day} className="text-right whitespace-nowrap">
                      {i === days.length - 1 ? "Today" : dayLabel(day)}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {week.map(({ key, counts }) => (
                  <TableRow key={key.id}>
                    <TableCell className="font-medium whitespace-nowrap">{key.label}</TableCell>
                    {counts.map((count, i) => (
                      <TableCell
                        key={days[i]}
                        className={cn(
                          "text-right tabular-nums",
                          count === 0 && "text-muted-foreground/60",
                          key.dailyLimit && count >= key.dailyLimit && "font-semibold text-destructive"
                        )}
                      >
                        {count.toLocaleString()}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40">
                  <TableCell className="font-semibold">Total</TableCell>
                  {dayTotals.map((total, i) => (
                    <TableCell key={days[i]} className="text-right font-semibold tabular-nums">
                      {total.toLocaleString()}
                    </TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </AdminCard>
        <p className="px-1 text-xs leading-relaxed text-muted-foreground">
          Days run midnight to midnight US Pacific, like Google&apos;s limits. Google doesn&apos;t tell apps how much of a free
          key is left, so &ldquo;left&rdquo; is the daily limit you set minus the requests counted here — check a key&apos;s
          real limit at aistudio.google.com → Usage.
        </p>
      </section>
    </section>
  );
}
