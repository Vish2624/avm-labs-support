"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Shared UI for every route error boundary (app/error.tsx and the
 * segment-scoped ones). Keeps each boundary file a two-line wrapper so the
 * look stays consistent. Logs the error to the console once on mount —
 * useful in dev and picked up by any browser-console log drain in prod.
 */
export function PageError({
  error,
  reset,
  title = "Something went wrong",
  description = "This section failed to load. Try again, and if it keeps happening let an admin know.",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  description?: string;
}) {
  useEffect(() => {
    console.error("[page-error]", error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-6xl justify-center px-4 py-10 md:px-8 md:py-16">
      <div
        role="alert"
        className="flex w-full max-w-md flex-col items-center gap-1.5 rounded-[20px] border border-border bg-card px-6 py-9 text-center shadow-card avm-fade-up"
      >
        <span className="mb-2 grid size-12 place-items-center rounded-2xl bg-destructive/10 text-destructive ring-1 ring-destructive/15">
          <AlertTriangle className="size-[22px]" aria-hidden />
        </span>
        <p className="text-[15px] font-semibold text-foreground">{title}</p>
        <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
        {error.digest ? (
          <span className="mt-2 rounded-md bg-muted px-2 py-1 font-mono text-[11.5px] text-muted-foreground">
            Reference: {error.digest}
          </span>
        ) : null}
        <Button
          variant="outline"
          onClick={reset}
          className="mt-4 h-10 rounded-xl border-border bg-card px-4 font-semibold shadow-card hover:bg-muted"
        >
          <RotateCcw />
          Try again
        </Button>
      </div>
    </div>
  );
}
