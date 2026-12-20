import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * What a list shows when it has nothing: an icon, a short title, one line on
 * why or what to do next, and optionally a link to the place that fixes it
 * (e.g. "Upload a price list"). Shared so every empty list reads the same.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: { label: string; href: string };
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-1.5 px-6 py-12 text-center avm-fade-up", className)}>
      <span className="mb-2 grid size-12 place-items-center rounded-2xl bg-primary/8 text-primary ring-1 ring-primary/10">
        <Icon className="size-[22px]" aria-hidden />
      </span>
      <p className="text-[15px] font-semibold text-foreground">{title}</p>
      {description ? (
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? (
        <Link
          href={action.href}
          className={cn(
            buttonVariants({ size: "sm" }),
            "mt-3 h-9 rounded-xl px-4 font-semibold transition-[transform,box-shadow] hover:-translate-y-px hover:shadow-lift"
          )}
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}
