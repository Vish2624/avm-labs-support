"use client";

import { SERVICE_TYPES, type ServiceType } from "@/lib/constants/service-types";
import { getCurrencyFractionDigits } from "@/lib/pricing/money";
import { cn } from "@/lib/utils";

// IST / OST as the support team says it: IST = in-house (the app's blue),
// OST = outsourced (the quote's red, called "Special" elsewhere in the app).
// Shared by the Support tests table, the add/edit form and the Excel import.

export const TYPE_LABELS: Record<ServiceType, string> = { in_house: "IST", outsource: "OST" };

export const TYPE_TITLES: Record<ServiceType, string> = {
  in_house: "IST — done in-house",
  outsource: "OST — outsourced",
};

/** Text colour for each type (blue / red, lighter red in dark mode). */
export const TYPE_TEXT: Record<ServiceType, string> = {
  in_house: "text-primary",
  outsource: "text-[oklch(0.55_0.2_25)] dark:text-[oklch(0.72_0.17_25)]",
};

/** Small solid dot in the type's colour. */
export const TYPE_DOT: Record<ServiceType, string> = {
  in_house: "bg-primary",
  outsource: "bg-[oklch(0.55_0.2_25)] dark:bg-[oklch(0.72_0.17_25)]",
};

/** Soft tint + ring for a chip or the active segment of a small toggle. */
const TYPE_SOFT: Record<ServiceType, string> = {
  in_house: "bg-primary/10 ring-primary/25",
  outsource:
    "bg-[oklch(0.55_0.2_25/0.1)] ring-[oklch(0.55_0.2_25/0.3)] dark:bg-[oklch(0.72_0.17_25/0.16)] dark:ring-[oklch(0.72_0.17_25/0.35)]",
};

/** All locations IST, all OST, some of each, or no prices at all. */
export type TypeMix = ServiceType | "mixed" | "none";

export function typeMixOf(prices: readonly { serviceType: ServiceType }[]): TypeMix {
  if (prices.length === 0) return "none";
  const first = prices[0].serviceType;
  return prices.every((price) => price.serviceType === first) ? first : "mixed";
}

const amountFormats = new Map<number, Intl.NumberFormat>();

/** A major-unit price with the currency's decimals (BHD 3, else 2), e.g. 78.1 SAR -> "78.10". */
export function formatAmount(price: number, currencyCode: string | undefined): string {
  const digits = getCurrencyFractionDigits(currencyCode ?? "");
  let format = amountFormats.get(digits);
  if (!format) {
    format = new Intl.NumberFormat("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    amountFormats.set(digits, format);
  }
  return format.format(price);
}

/** "SAR 78.10" — the currency first, as the team reads a price list. */
export function formatPrice(price: number, currencyCode: string | undefined): string {
  const amount = formatAmount(price, currencyCode);
  return currencyCode ? `${currencyCode} ${amount}` : amount;
}

/** A read-only IST / OST chip. */
export function TypeChip({ type, className }: { type: ServiceType; className?: string }) {
  return (
    <span
      title={TYPE_TITLES[type]}
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-1.5 text-[10px] font-bold tracking-wide ring-1",
        TYPE_SOFT[type],
        TYPE_TEXT[type],
        className
      )}
    >
      {TYPE_LABELS[type]}
    </span>
  );
}

/**
 * Two-button IST | OST toggle (aria-pressed on each). `value` null highlights
 * neither — a test that's IST at some locations and OST at others. Pressing
 * the highlighted side does nothing.
 *
 * - size "xs": a location's own chip in a table row.
 * - size "sm": the row-level control that moves every location, and the form.
 */
export function TypeToggle({
  value,
  onChange,
  scope,
  groupLabel,
  size = "sm",
  className,
}: {
  value: ServiceType | null;
  onChange: (type: ServiceType) => void;
  /** Where the move applies, e.g. "Riyadh" or "every location". */
  scope: string;
  /** Names the group for screen readers, e.g. "VITD at Riyadh". */
  groupLabel: string;
  size?: "xs" | "sm";
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={groupLabel}
      className={cn("inline-flex shrink-0 items-center gap-0.5 rounded-full bg-card p-0.5 ring-1 ring-border", className)}
    >
      {SERVICE_TYPES.map((type) => {
        const active = value === type;
        return (
          <button
            key={type}
            type="button"
            aria-pressed={active}
            aria-label={`${TYPE_LABELS[type]} at ${scope}`}
            title={active ? `${TYPE_TITLES[type]} at ${scope}` : `Move ${scope} to ${TYPE_LABELS[type]}`}
            onClick={() => {
              if (!active) onChange(type);
            }}
            className={cn(
              "rounded-full font-bold tracking-wide outline-none transition-[background,color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-primary/50",
              size === "xs" ? "h-[18px] min-w-8 px-1.5 text-[10px]" : "h-6 min-w-10 px-2.5 text-[11.5px]",
              active
                ? cn("ring-1", TYPE_SOFT[type], TYPE_TEXT[type])
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            {TYPE_LABELS[type]}
          </button>
        );
      })}
    </div>
  );
}
