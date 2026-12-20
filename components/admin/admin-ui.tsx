import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared visual building blocks for the Admin section — one place for the
 * card, table, input and button looks so every admin screen reads the same
 * ("Clean & bright": white cards on the grey canvas, AVM blue accents).
 * Pure presentation: no state, no data.
 */

/** Form inputs (pass to <Input className>). */
export const adminInputClass =
  "h-11 rounded-xl border-input bg-card px-3.5 shadow-card transition focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/12";

/** Select triggers (pass to <SelectTrigger className>). */
export const adminSelectClass =
  "rounded-xl border-input pr-3 pl-3.5 shadow-card data-[size=default]:h-11 focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/12";

/** Search box above a list. */
export const adminSearchClass =
  "h-11 rounded-xl border-input bg-card pl-10 shadow-card transition focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/12";

/** Main call to action (pass to <Button className>). */
export const adminPrimaryButtonClass =
  "h-10 gap-2 rounded-xl px-4 text-[13.5px] font-semibold transition-[transform,box-shadow,background] hover:-translate-y-px hover:shadow-lift";

/** Secondary action next to a primary one. */
export const adminSecondaryButtonClass =
  "h-10 gap-2 rounded-xl border-border bg-card px-4 text-[13.5px] font-semibold shadow-card hover:bg-muted";

/** Small buttons inside a table row. */
export const adminRowButtonClass = "h-8 rounded-lg px-3 text-[12.5px] font-semibold";

/** Form field label. */
export const adminLabelClass = "text-[13px] font-semibold text-foreground";

/** White card surface. */
export const adminCardClass = "rounded-2xl border border-border bg-card shadow-card";

/**
 * Wraps a shadcn <Table> in a white card and gives it the admin table look:
 * a tinted uppercase header row, roomy cells, soft row hover.
 */
export const adminTableStyles = cn(
  "[&_thead_tr]:border-b [&_thead_tr]:border-border [&_thead_tr]:bg-muted/50 [&_thead_tr:hover]:bg-muted/50",
  "[&_th]:h-11 [&_th]:px-4 [&_th]:text-[11px] [&_th]:font-semibold [&_th]:tracking-[0.06em] [&_th]:text-muted-foreground [&_th]:uppercase",
  "[&_td]:px-4 [&_td]:py-3 [&_tbody_tr]:border-border/70 [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/40"
);

/** adminTableStyles in its own white card. */
export const adminTableClass = cn(adminCardClass, "overflow-hidden", adminTableStyles);

/** Uppercase eyebrow over a group of cards. */
export function AdminSectionLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <h2 className={cn("text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase", className)}>
      {children}
    </h2>
  );
}

/** Page title block for an admin screen: "Admin" eyebrow, icon, title, description, actions. */
export function AdminPageHeader({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 avm-fade-up">
      <div className="flex min-w-0 items-start gap-4">
        <span className="mt-0.5 hidden size-12 shrink-0 place-items-center rounded-2xl bg-primary/8 text-primary ring-1 ring-primary/10 sm:grid">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-primary uppercase">Admin</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight">{title}</h1>
          {description ? (
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>
      {children ? <div className="flex shrink-0 items-center gap-2">{children}</div> : null}
    </div>
  );
}

/** A white card with an optional header (icon, title, description, actions). */
export function AdminCard({
  icon: Icon,
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  icon?: LucideIcon;
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn(adminCardClass, "flex flex-col", className)}>
      {title ? (
        <div
          className={cn(
            "flex flex-wrap items-start justify-between gap-3 px-5 py-4 md:px-6",
            children !== undefined && "border-b border-border/70"
          )}
        >
          <div className="flex min-w-0 items-start gap-3">
            {Icon ? (
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/8 text-primary">
                <Icon className="size-4" aria-hidden />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold">{title}</h2>
              {description ? <p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{description}</p> : null}
            </div>
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children !== undefined ? <div className={cn("p-5 md:p-6", bodyClassName)}>{children}</div> : null}
    </section>
  );
}

/** Centred "nothing here" message inside a card or table area. */
export function AdminEmpty({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-primary/8 text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="text-[15px] font-semibold">{title}</p>
      {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
    </div>
  );
}
