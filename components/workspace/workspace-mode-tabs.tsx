"use client";

import { ClipboardPasteIcon, ReceiptTextIcon, SearchIcon, SparklesIcon, Trash2Icon } from "lucide-react";
import { cn } from "@/lib/utils";

export type WorkspaceTab = "search" | "paste" | "ai";

const segmentClassName = (active: boolean) =>
  cn(
    // The white "card" behind the active tab is a separate sliding element.
    "relative flex h-8 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap transition-colors duration-250",
    active ? "text-primary" : "text-muted-foreground hover:text-foreground"
  );

/**
 * Search / Paste switch, plus the Support Assistant button — kept apart from
 * the switch since it's a separate module, not another way of searching.
 */
export function WorkspaceModeTabs({ tab, onChange }: { tab: WorkspaceTab; onChange: (tab: WorkspaceTab) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 max-md:w-full max-md:flex-nowrap max-md:gap-2">
      {/* Two equal segments with a card that slides under the active one
          (hidden while the separate assistant is open). */}
      <div role="tablist" aria-label="Find tests by" className="relative grid grid-cols-2 rounded-full bg-muted p-1 max-md:flex-1">
        <span
          aria-hidden
          className={cn(
            "absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-full bg-card shadow-card ring-1 ring-border transition-[transform,translate,scale,rotate,opacity] duration-400 ease-[cubic-bezier(.34,1.3,.64,1)]",
            tab === "paste" && "translate-x-full",
            tab === "ai" && "opacity-0"
          )}
        />
        <button
          type="button"
          role="tab"
          aria-selected={tab === "search"}
          onClick={() => onChange("search")}
          className={segmentClassName(tab === "search")}
        >
          <SearchIcon aria-hidden className={cn("size-4", tab === "search" ? "text-primary" : "text-muted-foreground/80")} />
          <span>
            Search<span className="max-md:hidden"> tests</span>
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "paste"}
          onClick={() => onChange("paste")}
          className={segmentClassName(tab === "paste")}
        >
          <ClipboardPasteIcon aria-hidden className={cn("size-4", tab === "paste" ? "text-primary" : "text-muted-foreground/80")} />
          <span>
            Paste<span className="max-md:hidden"> text or image</span>
          </span>
        </button>
      </div>
      <button
        type="button"
        onClick={() => onChange("ai")}
        aria-pressed={tab === "ai"}
        className={cn(
          "flex h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13px] font-semibold whitespace-nowrap md:px-4 transition-[transform,translate,scale,rotate,box-shadow,background,border-color] duration-250 hover:-translate-y-px hover:shadow-lift",
          tab === "ai"
            ? "border-primary bg-primary text-primary-foreground shadow-card"
            : "border-border bg-card text-primary shadow-card hover:border-primary/25"
        )}
      >
        <SparklesIcon aria-hidden className="size-4" />
        <span className="md:hidden">Assistant</span>
        <span className="max-md:hidden">Support Assistant</span>
      </button>
    </div>
  );
}

/** The search column's own "Clear all": search box, pasted text and image — never the quote. */
export function ClearSearchButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title="Clear the search, pasted text and image (the quote stays)"
      className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-destructive/25 bg-destructive/[0.06] px-3.5 text-[13px] font-semibold whitespace-nowrap text-destructive transition-colors hover:border-destructive/50 hover:bg-destructive/15 active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 avm-check"
    >
      <Trash2Icon className="size-4" />
      Clear all
    </button>
  );
}

/** Phones show one column at a time; this bottom bar switches between them. */
export function MobileViewSwitch({
  view,
  onChange,
  quoteCount,
}: {
  view: "search" | "quote";
  onChange: (view: "search" | "quote") => void;
  quoteCount: number;
}) {
  const buttonClassName = (active: boolean) =>
    cn(
      "flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-[background,color,box-shadow]",
      active ? "bg-primary/8 text-primary ring-1 ring-primary/15" : "text-muted-foreground hover:bg-muted"
    );
  return (
    <nav
      aria-label="Switch view"
      className="grid shrink-0 grid-cols-2 gap-1.5 border-t border-border bg-card p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
    >
      <button
        type="button"
        onClick={() => onChange("search")}
        aria-pressed={view === "search"}
        className={buttonClassName(view === "search")}
      >
        <SearchIcon className="size-4" />
        Search
      </button>
      <button
        type="button"
        onClick={() => onChange("quote")}
        aria-pressed={view === "quote"}
        className={buttonClassName(view === "quote")}
      >
        <ReceiptTextIcon className="size-4" />
        Quote
        {quoteCount > 0 ? (
          <span
            key={quoteCount}
            className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground avm-check"
          >
            {quoteCount}
          </span>
        ) : null}
      </button>
    </nav>
  );
}
