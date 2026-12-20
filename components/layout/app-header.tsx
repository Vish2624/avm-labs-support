"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import { ChevronDownIcon, HistoryIcon, LogOutIcon, PackageIcon, ReceiptTextIcon, ShieldCheckIcon, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "./theme-toggle";
import { useQuote } from "@/components/workspace/quote/quote-provider";
import { signOutAction } from "@/app/(dashboard)/actions";
import type { AuthUser } from "@/types/auth";

const navItems: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/workspace", label: "Quote Builder", icon: ReceiptTextIcon },
  { href: "/profiles", label: "Packages", icon: PackageIcon },
  { href: "/updates", label: "Updates", icon: HistoryIcon },
];

const adminItem = { href: "/admin", label: "Admin", icon: ShieldCheckIcon };

// Pages whose content is priced per location — the header's location
// picker only shows on these, so it never looks like it does something on
// a page it doesn't affect (Admin screens keep their own pickers).
const LOCATION_SCOPED_PATHS = ["/workspace", "/profiles"];

// Sets `--loc` to the location's own colour token (see globals.css), falling
// back to the brand colour for a location code without one.
function locationColor(code: string | undefined): CSSProperties {
  return { "--loc": code ? `var(--loc-${code.toLowerCase()}, var(--primary))` : "var(--primary)" } as CSSProperties;
}

function displayName(email: string): string {
  const local = email.split("@")[0] ?? "";
  return local ? local.charAt(0).toUpperCase() + local.slice(1) : "Signed in";
}

// Top app bar: logo + primary nav on the left, the location picker in the
// middle (the one control every quote depends on), identity/sign out on the
// right. Replaces the old icon rail so the workspace gets the full width.
export function AppHeader({ user }: { user: AuthUser }) {
  const pathname = usePathname();
  const { locations, locationId, setLocationId, lineItems } = useQuote();
  const items = user.role === "admin" ? [...navItems, adminItem] : navItems;
  const showLocation = LOCATION_SCOPED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
  const name = displayName(user.email);
  const selectedLocation = locations.find((location) => location.id === locationId);

  const navLinks = items.map(({ href, label, icon: Icon }) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13.5px] whitespace-nowrap font-semibold transition-[background,color,box-shadow] duration-200",
          active
            ? "bg-card text-primary shadow-card ring-1 ring-border"
            : "text-muted-foreground hover:bg-card/70 hover:text-foreground"
        )}
      >
        <Icon className={cn("size-4", active ? "text-primary" : "text-muted-foreground/80")} />
        {label}
        {/* What's on the quote, visible from every page. */}
        {href === "/workspace" && lineItems.length > 0 ? (
          <span
            key={lineItems.length}
            aria-label={`${lineItems.length} on the quote`}
            className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground avm-check"
          >
            {lineItems.length}
          </span>
        ) : null}
      </Link>
    );
  });

  return (
    <header className="relative z-20 shrink-0 border-b border-border bg-card/90 backdrop-blur-md">
      {/* The logo + menu column takes the width it needs (so "Admin" is never
          cut off); the location picker centres in the space left. */}
      <div className="grid h-16 grid-cols-[auto_1fr_auto] items-center gap-2 px-3 md:h-[72px] md:gap-4 md:px-5">
        <div className="flex min-w-0 items-center gap-3 lg:gap-6">
          <Link href="/workspace" className="shrink-0" title="AVM Support">
            {/* eslint-disable-next-line @next/next/no-img-element -- static local SVG, no benefit from next/image */}
            <img
              src="/logo/avm-labs-logo-full.svg"
              alt="AVM Labs"
              className="h-12 w-auto rounded-lg p-0.5 md:h-[62px] dark:bg-white"
            />
          </Link>
          <nav className="hidden shrink-0 gap-1 rounded-full bg-muted p-1 md:flex">{navLinks}</nav>
        </div>

        {showLocation && locations.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Pricing location"
              style={locationColor(selectedLocation?.code)}
              className="group relative flex h-10 min-w-0 cursor-pointer items-center gap-2 justify-self-center rounded-full border border-(--loc)/35 bg-(--loc)/[0.07] pr-3 pl-3.5 text-[11px] font-semibold md:h-11 md:gap-2.5 md:pr-3.5 md:pl-4 tracking-[0.06em] whitespace-nowrap text-(--loc) uppercase shadow-[0_2px_10px_-4px] shadow-(color:--loc)/30 transition-[background,border-color,box-shadow,transform,translate,scale,rotate] duration-200 outline-none hover:-translate-y-px hover:border-(--loc)/60 hover:bg-(--loc)/[0.12] hover:shadow-[0_8px_20px_-8px] hover:shadow-(color:--loc)/40 focus-visible:ring-2 focus-visible:ring-(--loc)/40 data-popup-open:border-(--loc)/60 data-popup-open:bg-(--loc)/[0.14]"
            >
              <span aria-hidden className="relative size-2.5 shrink-0 rounded-full bg-(--loc)" />
              <span
                key={locationId}
                className="relative truncate text-[14px] font-semibold tracking-normal text-(--loc) normal-case avm-check md:text-[15px]"
              >
                {selectedLocation ? `${selectedLocation.name} (${selectedLocation.currencyCode})` : "Select"}
              </span>
              <ChevronDownIcon className="relative size-4 text-(--loc)/70 transition-transform duration-250 group-data-popup-open:rotate-180" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" sideOffset={8} className="w-64 rounded-[14px] p-1.5 shadow-elevated avm-pop">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold tracking-[0.05em] uppercase">
                  Pricing location
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup value={locationId} onValueChange={(value) => setLocationId(value as string)}>
                  {locations.map((location) => (
                    <DropdownMenuRadioItem
                      key={location.id}
                      value={location.id}
                      closeOnClick
                      style={locationColor(location.code)}
                      className="h-9 cursor-pointer gap-2.5 pr-9 font-medium data-checked:bg-(--loc)/10 data-checked:text-(--loc)"
                    >
                      <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-(--loc)" />
                      <span className="flex-1">{location.name}</span>
                      <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                        {location.currencyCode}
                      </span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span />
        )}

        <div className="flex items-center justify-end gap-3">
          <div className="hidden sm:block">
            <ThemeToggle />
          </div>
          <form action={signOutAction}>
            <button
              type="submit"
              title={`Sign out (${user.email})`}
              className="group flex h-11 items-center gap-2.5 rounded-full border border-border bg-card py-1 pr-3 pl-1 shadow-card transition-[border-color,box-shadow] hover:border-destructive/30 hover:shadow-lift"
            >
              <span className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-primary to-[oklch(0.45_0.2_275)] text-[13px] font-bold text-primary-foreground">
                {name.charAt(0)}
              </span>
              <span className="hidden flex-col items-start leading-tight sm:flex">
                <span className="text-[13px] font-semibold">{name}</span>
                <span className="text-[11px] text-muted-foreground">{user.role === "admin" ? "Admin" : "Agent"}</span>
              </span>
              <LogOutIcon className="hidden size-4 text-muted-foreground transition-colors group-hover:text-destructive sm:block" />
            </button>
          </form>
        </div>
      </div>

      {/* Phones: the page links get their own swipeable row. */}
      <nav className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden">{navLinks}</nav>
    </header>
  );
}
