"use client";

import { SquareCheckIcon, EyeIcon, EyeOffIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { adminRowButtonClass } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import type { ServiceType } from "@/lib/constants/service-types";
import { TYPE_DOT, TYPE_LABELS, TYPE_TEXT } from "./support-test-display";

// Shown while rows are ticked: moves or switches every ticked test at once.
// Sticks to the bottom of the screen while the list scrolls.
export function SupportBulkBar({
  count,
  onMove,
  onSwitch,
  onClear,
}: {
  count: number;
  onMove: (serviceType: ServiceType) => void;
  onSwitch: (active: boolean) => void;
  onClear: () => void;
}) {
  return (
    <div
      role="region"
      aria-label="Actions for the selected tests"
      className="sticky bottom-4 z-20 flex flex-wrap items-center gap-1.5 rounded-2xl border border-primary/20 bg-card/95 px-3 py-2 shadow-lift backdrop-blur avm-pop sm:px-4"
    >
      <span className="mr-1 flex items-center gap-2 text-[13px] font-semibold">
        <SquareCheckIcon className="size-4 text-primary" aria-hidden />
        <span>
          <span className="tabular-nums">{count}</span> selected
        </span>
      </span>
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      {(["in_house", "outsource"] as const).map((type) => (
        <Button
          key={type}
          size="sm"
          variant="ghost"
          className={cn(adminRowButtonClass, "gap-1.5", TYPE_TEXT[type])}
          onClick={() => onMove(type)}
        >
          <span aria-hidden className={cn("size-2 rounded-full", TYPE_DOT[type])} />
          Move to {TYPE_LABELS[type]}
        </Button>
      ))}
      <span aria-hidden className="mx-1 h-5 w-px bg-border" />
      <Button size="sm" variant="ghost" className={cn(adminRowButtonClass, "gap-1.5")} onClick={() => onSwitch(true)}>
        <EyeIcon aria-hidden /> Switch on
      </Button>
      <Button size="sm" variant="ghost" className={cn(adminRowButtonClass, "gap-1.5")} onClick={() => onSwitch(false)}>
        <EyeOffIcon aria-hidden /> Switch off
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className={cn(adminRowButtonClass, "ml-auto gap-1.5 text-muted-foreground")}
        onClick={onClear}
      >
        <XIcon aria-hidden /> Clear
      </Button>
    </div>
  );
}
