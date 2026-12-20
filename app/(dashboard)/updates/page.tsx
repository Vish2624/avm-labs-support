import {
  CircleDollarSignIcon,
  FlaskConicalIcon,
  GlobeIcon,
  HistoryIcon,
  ShieldCheckIcon,
  TagIcon,
  type LucideIcon,
} from "lucide-react";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { listRecentUpdates, type UpdateKind } from "@/lib/database/updates";
import { formatDateTime } from "@/lib/utils/dates";
import { cn } from "@/lib/utils";

// Updates — a read-only feed of changes that affect what agents quote:
// price-list activations plus one-off availability / profile-price
// corrections. Auth is enforced by the parent (dashboard) layout.
export const dynamic = "force-dynamic";

const KIND_LABEL: Record<UpdateKind, string> = {
  price_list_activated: "Price list",
  availability_changed: "Availability",
  profile_price_changed: "Profile price",
  test_added: "New test",
  website_push: "Website",
};

// Tag color per kind — same blue/amber/green palette the rest of the app
// uses for informational / warning / positive states.
const KIND_TAG_CLASSNAME: Record<UpdateKind, string> = {
  price_list_activated: "bg-primary/10 text-primary",
  availability_changed: "bg-warning/20 text-warning-foreground",
  profile_price_changed: "bg-success/12 text-success-foreground",
  test_added: "bg-success/12 text-success-foreground",
  website_push: "bg-primary/10 text-primary",
};

// The timeline dot for each kind: an icon on the same tint as its tag.
const KIND_ICON: Record<UpdateKind, LucideIcon> = {
  price_list_activated: TagIcon,
  availability_changed: ShieldCheckIcon,
  profile_price_changed: CircleDollarSignIcon,
  test_added: FlaskConicalIcon,
  website_push: GlobeIcon,
};

export default async function UpdatesPage() {
  const updates = await listRecentUpdates();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
      <PageHeader title="What changed" description="Price and availability changes across all locations.">
        {updates.length > 0 ? (
          <span className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-[13px] font-semibold text-muted-foreground shadow-card">
            <HistoryIcon className="size-4 text-primary" aria-hidden />
            <span className="tabular-nums text-foreground">{updates.length}</span> recent
          </span>
        ) : null}
      </PageHeader>

      {updates.length === 0 ? (
        <div className="rounded-[20px] border border-border bg-card shadow-card">
          <EmptyState
            icon={HistoryIcon}
            title="No changes recorded yet"
            description="Each push of the catalog from the website will show up here, newest first."
          />
        </div>
      ) : (
        <ol className="relative flex flex-col gap-3 before:absolute before:top-5 before:bottom-5 before:left-[19px] before:w-px before:bg-border max-sm:before:hidden">
          {updates.map((u, index) => {
            const Icon = KIND_ICON[u.kind];
            return (
              <li
                key={u.id}
                className="relative flex items-start gap-4 avm-row-in"
                style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
              >
                <span
                  aria-hidden
                  className={cn(
                    "relative z-10 mt-3 grid size-10 shrink-0 place-items-center rounded-full ring-4 ring-background max-sm:hidden",
                    "bg-card shadow-card",
                  )}
                >
                  <span className={cn("grid size-8 place-items-center rounded-full", KIND_TAG_CLASSNAME[u.kind])}>
                    <Icon className="size-4" />
                  </span>
                </span>
                <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-5 py-4 shadow-card transition-[box-shadow,border-color] duration-200 hover:border-primary/25 hover:shadow-lift">
                  <div className="min-w-0 flex-1 basis-64">
                    <span
                      className={cn(
                        "inline-flex rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide uppercase",
                        KIND_TAG_CLASSNAME[u.kind]
                      )}
                    >
                      {KIND_LABEL[u.kind]}
                    </span>
                    <p className="mt-1.5 text-[15px] leading-snug font-semibold text-foreground">{u.title}</p>
                    {u.detail ? (
                      <p className="mt-1 text-[13px] text-muted-foreground tabular-nums">{u.detail}</p>
                    ) : null}
                  </div>
                  <time
                    className="shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums"
                    dateTime={u.at}
                  >
                    {formatDateTime(u.at)}
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </main>
  );
}
