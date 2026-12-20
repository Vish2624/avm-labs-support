import { cn } from "@/lib/utils";
import { AVAILABILITY_LABELS, type AvailabilityStatus } from "@/lib/constants/availability";

const PILL_CLASSNAME: Record<AvailabilityStatus, string> = {
  available: "bg-success/12 text-success-foreground before:bg-success",
  temporarily_unavailable: "bg-warning/20 text-warning-foreground before:bg-warning",
  unavailable: "bg-destructive/10 text-destructive before:bg-destructive",
};

// Small rounded availability tag used on result rows and package cards.
export function AvailabilityPill({ status, className }: { status: AvailabilityStatus; className?: string }) {
  return (
    <span
      className={cn(
        // A small status dot before the label.
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] leading-tight font-semibold whitespace-nowrap before:size-1.5 before:shrink-0 before:rounded-full",
        PILL_CLASSNAME[status],
        className
      )}
    >
      {AVAILABILITY_LABELS[status]}
    </span>
  );
}
