import { RefreshButton } from "@/components/admin/refresh-button";
import { ApiUsageSection } from "@/components/admin/api-usage/api-usage-section";
import { quotaDayStart } from "@/lib/api-usage/summarize";
import { deleteAppEventsBefore, listAppEventsSince } from "@/lib/database/app-events";
import { geminiOwnKeyConfigured, type GeminiKeyRole } from "@/lib/ai/gemini";
import { cn } from "@/lib/utils";
import {
  ActivityIcon,
  AlertTriangleIcon,
  CheckCircle2Icon,
  KeyRoundIcon,
  ListIcon,
  OctagonAlertIcon,
  ShieldCheckIcon,
} from "lucide-react";
import {
  AdminCard,
  AdminEmpty,
  AdminPageHeader,
  AdminSectionLabel,
  adminCardClass,
  adminTableStyles,
} from "@/components/admin/admin-ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AppEvent, AppEventKind } from "@/types/app-event";

// Always read fresh — this page is about what's happening now.
export const dynamic = "force-dynamic";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** Events older than this are deleted when the page is opened, so the log stays small. */
const KEEP_DAYS = 30;
const RECENT_LIMIT = 50;

const KIND_LABELS: Record<AppEventKind, string> = {
  gemini_error: "Gemini error",
  gemini_timeout: "Gemini too slow",
  gemini_quota: "Daily limit reached",
  gemini_unavailable: "Gemini unavailable — backup used",
  fallback: "Backup used",
  error: "Error",
};

/** How serious each kind is: red needs attention, amber is worth watching. */
const KIND_LEVEL: Record<AppEventKind, "red" | "amber"> = {
  gemini_error: "amber",
  gemini_timeout: "amber",
  gemini_quota: "red",
  gemini_unavailable: "red",
  fallback: "amber",
  error: "red",
};

const KEYS: { role: GeminiKeyRole; label: string; env: string }[] = [
  { role: "reader", label: "Paste text", env: "GEMINI_API_KEY" },
  { role: "image", label: "Prescription images", env: "GEMINI_API_KEY_IMAGE" },
  { role: "search", label: "Search tests (AI)", env: "GEMINI_API_KEY_SEARCH" },
  { role: "assistant", label: "Support Assistant", env: "GEMINI_API_KEY_ASSISTANT" },
];

const LEVEL_STYLES = {
  green: {
    dot: "bg-success",
    badge: "bg-success/12 text-success-foreground",
    label: "Working",
    card: "border-success/30",
    bar: "bg-success",
    tile: "bg-success/12 text-success-foreground",
  },
  amber: {
    dot: "bg-warning",
    badge: "bg-warning/20 text-warning-foreground",
    label: "Some problems",
    card: "border-warning/50 bg-warning/[0.06]",
    bar: "bg-warning",
    tile: "bg-warning/20 text-warning-foreground",
  },
  red: {
    dot: "bg-destructive",
    badge: "bg-destructive/12 text-destructive",
    label: "Needs attention",
    card: "border-destructive/35 bg-destructive/[0.04]",
    bar: "bg-destructive",
    tile: "bg-destructive/12 text-destructive",
  },
  grey: {
    dot: "bg-muted-foreground/40",
    badge: "bg-muted text-muted-foreground",
    label: "Not set",
    card: "",
    bar: "bg-muted-foreground/30",
    tile: "bg-muted text-muted-foreground",
  },
} as const;

const LEVEL_ICONS = {
  green: CheckCircle2Icon,
  amber: AlertTriangleIcon,
  red: OctagonAlertIcon,
  grey: KeyRoundIcon,
} as const;
type Level = keyof typeof LEVEL_STYLES;

/** Prunes events older than KEEP_DAYS, then reads the last 7 days (newest first) and the time it read them at. */
async function loadHealth(): Promise<{ now: number; events: AppEvent[] }> {
  const now = Date.now();
  await deleteAppEventsBefore(new Date(now - KEEP_DAYS * DAY).toISOString()).catch(() => {});
  const events = await listAppEventsSince(new Date(now - 7 * DAY).toISOString());
  return { now, events };
}

function timeAgo(iso: string, now: number): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

function StatusBadge({ level, label }: { level: Level; label?: string }) {
  const style = LEVEL_STYLES[level];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold whitespace-nowrap",
        style.badge
      )}
    >
      <span className={cn("size-2 rounded-full", style.dot)} />
      {label ?? style.label}
    </span>
  );
}

// System health — problems the app hit while serving agents (Gemini
// failures, timeouts and quota limits, backups used, search catalog errors),
// recorded by lib/database/app-events.ts. Auth: the (admin) layout's
// requireAdmin().
export default async function SystemHealthPage() {
  const { now, events } = await loadHealth();
  const lastDay = events.filter((event) => now - new Date(event.createdAt).getTime() < DAY);
  const lastHour = lastDay.filter((event) => now - new Date(event.createdAt).getTime() < HOUR);

  const overall: Level = lastHour.some((event) => KIND_LEVEL[event.kind] === "red")
    ? "red"
    : lastDay.length > 0
      ? "amber"
      : "green";

  // Per Gemini key: failures on that key in the last 24 h. A daily limit
  // only counts as "needs attention" until Google resets it (midnight US
  // Pacific) — after that the key works again.
  const resetAt = quotaDayStart(new Date(now)).getTime();
  const keyStatus = KEYS.map((key) => {
    const own = lastDay.filter((event) => event.keyRole === key.role);
    const quota = own.filter((event) => event.kind === "gemini_quota");
    const limitNow = quota.some((event) => new Date(event.createdAt).getTime() >= resetAt);
    const level: Level = !geminiOwnKeyConfigured(key.role)
      ? "grey"
      : limitNow
        ? "red"
        : own.length > 0
          ? "amber"
          : "green";
    return { ...key, level, limitNow, failures: own.length, quota: quota.length, last: own[0]?.createdAt ?? null };
  });

  const resetTime = new Date(resetAt + DAY).toLocaleTimeString("en-GB", {
    timeZone: "Asia/Dubai",
    hour: "2-digit",
    minute: "2-digit",
  });

  // Same problem grouped: kind + feature + message.
  const groups = new Map<string, { event: AppEvent; day: number; week: number; last: string }>();
  for (const event of events) {
    const key = [event.kind, event.feature, event.keyRole ?? "", event.message].join("|");
    const group = groups.get(key) ?? { event, day: 0, week: 0, last: event.createdAt };
    group.week += 1;
    if (now - new Date(event.createdAt).getTime() < DAY) group.day += 1;
    groups.set(key, group);
  }
  const grouped = [...groups.values()].sort((a, b) => b.last.localeCompare(a.last));

  const OverallIcon = LEVEL_ICONS[overall];

  return (
    <>
      <AdminPageHeader
        icon={ActivityIcon}
        title="System health & API usage"
        description={`Problems the app ran into while agents were using it — Gemini failures and limits, and when a backup had to be used — and how much each Gemini key is being used. Problems are kept for ${KEEP_DAYS} days.`}
      >
        <RefreshButton />
      </AdminPageHeader>

      <section
        className={cn(
          adminCardClass,
          "relative flex flex-wrap items-center gap-4 overflow-hidden rounded-[20px] p-5 md:p-6",
          LEVEL_STYLES[overall].card
        )}
      >
        <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", LEVEL_STYLES[overall].bar)} />
        <span className={cn("grid size-12 shrink-0 place-items-center rounded-2xl", LEVEL_STYLES[overall].tile)}>
          <OverallIcon className="size-6" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <StatusBadge
            level={overall}
            label={overall === "green" ? "All good" : overall === "amber" ? "Some problems today" : "Needs attention now"}
          />
          <span className="text-sm text-muted-foreground">
            {lastDay.length === 0
              ? "No problems in the last 24 hours."
              : `${lastDay.length} problem${lastDay.length === 1 ? "" : "s"} in the last 24 hours, ${lastHour.length} in the last hour.`}
          </span>
        </div>
        <div className="flex gap-3">
          <div className="rounded-xl border border-border bg-card px-4 py-2.5 text-center shadow-card">
            <p className="text-xl font-bold tabular-nums">{lastHour.length}</p>
            <p className="text-[11px] text-muted-foreground">last hour</p>
          </div>
          <div className="rounded-xl border border-border bg-card px-4 py-2.5 text-center shadow-card">
            <p className="text-xl font-bold tabular-nums">{lastDay.length}</p>
            <p className="text-[11px] text-muted-foreground">last 24 h</p>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <AdminSectionLabel>Gemini keys · last 24 hours</AdminSectionLabel>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {keyStatus.map((key) => {
            const KeyIcon = LEVEL_ICONS[key.level];
            return (
              <div
                key={key.role}
                className={cn(adminCardClass, "relative flex flex-col gap-3 overflow-hidden p-5", LEVEL_STYLES[key.level].card)}
              >
                <span aria-hidden className={cn("absolute inset-x-0 top-0 h-1", LEVEL_STYLES[key.level].bar)} />
                <div className="flex items-start justify-between gap-2">
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", LEVEL_STYLES[key.level].tile)}>
                    <KeyIcon className="size-4" aria-hidden />
                  </span>
                  <StatusBadge
                    level={key.level}
                    label={key.limitNow ? "Limit reached" : key.level === "amber" ? "Had problems" : undefined}
                  />
                </div>
                <span className="text-[15px] font-semibold">{key.label}</span>
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">
                  {key.level === "grey"
                    ? `${key.env} isn't set — this feature borrows the other keys.`
                    : key.failures === 0
                      ? "No failures."
                      : `${key.failures} failure${key.failures === 1 ? "" : "s"}${
                          key.quota > 0 ? `, daily limit hit ${key.quota}×` : ""
                        } · last ${timeAgo(key.last!, now)}`}
                </p>
                {key.limitNow ? (
                  <p className="rounded-lg bg-card/70 px-2.5 py-1.5 text-[12px] text-muted-foreground">
                    Other keys are covering for it until the limit resets at {resetTime}.
                  </p>
                ) : key.quota > 0 ? (
                  <p className="text-[12px] text-muted-foreground">Limit has reset since — working again.</p>
                ) : null}
              </div>
            );
          })}
        </div>
        <p className="flex items-center gap-2 px-1 text-[12.5px] text-muted-foreground">
          <ShieldCheckIcon
            className={cn("size-4 shrink-0", process.env.GEMINI_API_KEY_BACKUP ? "text-success" : "text-muted-foreground")}
            aria-hidden
          />
          <span>
            Backup key (GEMINI_API_KEY_BACKUP):{" "}
            {process.env.GEMINI_API_KEY_BACKUP
              ? "set — used when a feature's own key fails or hits its limit."
              : "not set — nothing to fall back on if a key hits its limit."}
          </span>
        </p>
      </section>

      <div className="border-t border-border pt-6">
        <ApiUsageSection />
      </div>

      <div className="border-t border-border pt-6">
        <AdminCard
          icon={AlertTriangleIcon}
          title="Problems · last 7 days"
          bodyClassName={cn("p-0 md:p-0", adminTableStyles)}
        >
          {grouped.length === 0 ? (
            <AdminEmpty icon={CheckCircle2Icon} title="Nothing recorded in the last 7 days." />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Problem</TableHead>
                    <TableHead>Feature</TableHead>
                    <TableHead className="text-right">24 h</TableHead>
                    <TableHead className="text-right">7 days</TableHead>
                    <TableHead>Last seen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grouped.map(({ event, day, week, last }) => (
                    <TableRow key={`${event.kind}|${event.feature}|${event.keyRole}|${event.message}`}>
                      <TableCell className="whitespace-normal">
                        <div className="flex flex-col gap-1">
                          <span className="flex items-center gap-2">
                            <span
                              className={cn(
                                "size-2 shrink-0 rounded-full",
                                KIND_LEVEL[event.kind] === "red" ? "bg-destructive" : "bg-warning"
                              )}
                            />
                            <span className="font-semibold">{KIND_LABELS[event.kind]}</span>
                          </span>
                          <span className="pl-4 text-[12.5px] text-muted-foreground">{event.message}</span>
                        </div>
                      </TableCell>
                      <TableCell className="capitalize">
                        {event.feature}
                        {event.keyRole ? <span className="text-muted-foreground"> · {event.keyRole} key</span> : null}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{day}</TableCell>
                      <TableCell className="text-right tabular-nums">{week}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{timeAgo(last, now)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </AdminCard>
      </div>

      {events.length > 0 ? (
        <AdminCard
          icon={ListIcon}
          title={`Latest ${Math.min(RECENT_LIMIT, events.length)} events`}
          bodyClassName={cn("p-0 md:p-0", adminTableStyles)}
        >
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead>Feature</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {events.slice(0, RECENT_LIMIT).map((event) => (
                  <TableRow key={event.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{timeAgo(event.createdAt, now)}</TableCell>
                    <TableCell className="whitespace-normal">
                      <span className="font-semibold">{KIND_LABELS[event.kind]}</span>
                      <span className="text-muted-foreground"> — {event.message}</span>
                    </TableCell>
                    <TableCell className="capitalize">
                      {event.feature}
                      {event.keyRole ? <span className="text-muted-foreground"> · {event.keyRole}</span> : null}
                    </TableCell>
                    <TableCell className="font-mono text-[11.5px] whitespace-normal text-muted-foreground">
                      {event.detail ?? ""}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </AdminCard>
      ) : null}
    </>
  );
}
