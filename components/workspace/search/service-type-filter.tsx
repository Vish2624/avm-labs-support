"use client";

import { cn } from "@/lib/utils";
import {
  SERVICE_TYPE_FILTERS,
  SERVICE_TYPE_FILTER_LABELS,
  type ServiceTypeFilter,
} from "@/lib/constants/service-types";

// Pill filter with an "All" option — Workspace-search-only, since every
// other caller of components/layout/service-type-selector.tsx (Admin
// availability/export/upload, /profiles) needs a single real ServiceType,
// never "all".
export function ServiceTypeFilterSelector({
  value,
  onChange,
}: {
  value: ServiceTypeFilter;
  onChange: (serviceType: ServiceTypeFilter) => void;
}) {
  return (
    <div className="inline-flex rounded-full bg-muted p-1" role="group" aria-label="Service type">
      {SERVICE_TYPE_FILTERS.map((serviceType) => {
        const active = value === serviceType;
        return (
          <button
            key={serviceType}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(serviceType)}
            className={cn(
              "h-8 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-[background,color,box-shadow] duration-200",
              active
                ? "bg-card text-primary shadow-card ring-1 ring-border"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {SERVICE_TYPE_FILTER_LABELS[serviceType]}
          </button>
        );
      })}
    </div>
  );
}
