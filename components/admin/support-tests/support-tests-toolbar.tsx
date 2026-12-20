"use client";

import { PlusIcon, SearchIcon, UploadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  adminPrimaryButtonClass,
  adminSearchClass,
  adminSecondaryButtonClass,
} from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import { TYPE_DOT } from "./support-test-display";

export type TypeFilter = "all" | "in_house" | "outsource" | "mixed";
export type StateFilter = "all" | "on" | "off";

const TYPE_FILTERS: { value: TypeFilter; label: string; dots: string[] }[] = [
  { value: "all", label: "All", dots: [] },
  { value: "in_house", label: "IST", dots: [TYPE_DOT.in_house] },
  { value: "outsource", label: "OST", dots: [TYPE_DOT.outsource] },
  { value: "mixed", label: "Mixed", dots: [TYPE_DOT.in_house, TYPE_DOT.outsource] },
];

const STATE_FILTERS: { value: StateFilter; label: string; dots: string[] }[] = [
  { value: "all", label: "All", dots: [] },
  { value: "on", label: "On", dots: ["bg-success"] },
  { value: "off", label: "Off", dots: ["bg-muted-foreground/50"] },
];

// Search box, IST/OST and on/off filters, and the page's two actions.
export function SupportTestsToolbar({
  query,
  onQueryChange,
  typeFilter,
  onTypeFilterChange,
  stateFilter,
  onStateFilterChange,
  shown,
  total,
  onImport,
  onCreate,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  typeFilter: TypeFilter;
  onTypeFilterChange: (filter: TypeFilter) => void;
  stateFilter: StateFilter;
  onStateFilterChange: (filter: StateFilter) => void;
  shown: number;
  total: number;
  onImport: () => void;
  onCreate: () => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-sm">
          <SearchIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Search support tests by code, name or other names"
            placeholder="Search code, name or other names…"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            className={adminSearchClass}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className={adminSecondaryButtonClass} onClick={onImport}>
            <UploadIcon /> Import from Excel
          </Button>
          <Button className={adminPrimaryButtonClass} onClick={onCreate}>
            <PlusIcon /> New support test
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <FilterPills label="Type" options={TYPE_FILTERS} value={typeFilter} onChange={onTypeFilterChange} />
        <FilterPills label="State" options={STATE_FILTERS} value={stateFilter} onChange={onStateFilterChange} />
        <p className="ml-auto text-xs text-muted-foreground" aria-live="polite">
          {shown === total ? (
            <>
              <span className="font-semibold text-foreground tabular-nums">{total}</span> support test
              {total === 1 ? "" : "s"}
            </>
          ) : (
            <>
              Showing <span className="font-semibold text-foreground tabular-nums">{shown}</span> of{" "}
              <span className="tabular-nums">{total}</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function FilterPills<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string; dots: string[] }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
      <div role="group" aria-label={`Filter by ${label.toLowerCase()}`} className="inline-flex rounded-full bg-muted p-1">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={cn(
                "flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap outline-none transition-[background,color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-primary/50",
                active ? "bg-card text-primary shadow-card ring-1 ring-border" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {option.dots.length > 0 ? (
                <span aria-hidden className="flex -space-x-0.5">
                  {option.dots.map((dot) => (
                    <span key={dot} className={cn("size-2 rounded-full ring-1 ring-card", dot)} />
                  ))}
                </span>
              ) : null}
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
