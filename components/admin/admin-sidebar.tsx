"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ActivityIcon,
  DownloadIcon,
  FlaskConicalIcon,
  GlobeIcon,
  SearchXIcon,
  ShieldCheckIcon,
  TagsIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ADMIN_NAV_ITEMS: readonly { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/admin/website", label: "Website catalog", icon: GlobeIcon },
  { href: "/admin/support-tests", label: "Support tests", icon: FlaskConicalIcon },
  { href: "/admin/aliases", label: "Aliases", icon: TagsIcon },
  { href: "/admin/searches", label: "Missed searches", icon: SearchXIcon },
  { href: "/admin/health", label: "Health & API usage", icon: ActivityIcon },
  { href: "/admin/export", label: "Export", icon: DownloadIcon },
];

// Secondary nav for the Admin section's sub-pages: a sticky left sidebar on
// wide screens, a swipeable pill row on small ones.
export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex flex-col gap-3 lg:sticky lg:top-6 lg:self-start">
      <div className="flex items-center gap-3 lg:rounded-2xl lg:border lg:border-border lg:bg-card lg:p-4 lg:shadow-card">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary to-[oklch(0.45_0.2_275)] text-primary-foreground shadow-card">
          <ShieldCheckIcon className="size-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-primary uppercase">Admin panel</p>
          <p className="text-[13px] text-muted-foreground">Only admins can see this</p>
        </div>
      </div>

      {/* Phones / tablets: pill track. */}
      <nav aria-label="Admin sections" className="-mx-1 overflow-x-auto px-1 pb-1 lg:hidden">
        <div className="inline-flex gap-1 rounded-full bg-muted p-1">
          {ADMIN_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-[background,color,box-shadow] duration-200",
                  active
                    ? "bg-card text-primary shadow-card ring-1 ring-border"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground/80")} aria-hidden />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Wide screens: vertical list in a white card. */}
      <nav
        aria-label="Admin sections"
        className="hidden flex-col gap-0.5 rounded-2xl border border-border bg-card p-2 shadow-card lg:flex"
      >
        {ADMIN_NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-11 items-center gap-3 rounded-xl px-3 text-[13.5px] font-semibold transition-colors duration-200",
                active ? "bg-primary/8 text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {active ? (
                <span aria-hidden className="absolute top-2.5 bottom-2.5 left-0 w-[3px] rounded-full bg-primary" />
              ) : null}
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
                  active ? "bg-card text-primary shadow-card ring-1 ring-primary/15" : "bg-muted/70 text-muted-foreground group-hover:bg-card"
                )}
              >
                <Icon className="size-4" aria-hidden />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
