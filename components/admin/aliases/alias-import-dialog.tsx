"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { adminPrimaryButtonClass } from "@/components/admin/admin-ui";

interface ImportSummary {
  rowCount: number;
  matchedTests: number;
  newAliases: number;
  alreadyCovered: number;
  unknownCodes: string[];
  conflicts: { testCode: string; alias: string; otherCodes: string[] }[];
  sample: { testCode: string; testName: string; alias: string }[];
}

async function postFile(file: File, mode: "preview" | "commit") {
  const form = new FormData();
  form.append("file", file);
  form.append("mode", mode);
  const response = await fetch("/api/admin/aliases/import", { method: "POST", body: form });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? "Import failed.");
  return body as { summary: ImportSummary; inserted?: number };
}

// Bulk-add aliases from a test-catalog workbook ("Test Code" + "Aliases"
// columns, comma-separated). Preview first, then import — only new aliases
// are added; existing ones and unknown test codes are skipped, never guessed.
export function AliasImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [busy, setBusy] = useState(false);

  function reset() {
    setFile(null);
    setSummary(null);
    setBusy(false);
  }

  async function handleFile(next: File | null) {
    setFile(next);
    setSummary(null);
    if (!next) return;
    setBusy(true);
    try {
      setSummary((await postFile(next, "preview")).summary);
    } catch (error) {
      toast.error((error as Error).message);
      setFile(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleImport() {
    if (!file) return;
    setBusy(true);
    try {
      const { inserted } = await postFile(file, "commit");
      toast.success(`Added ${inserted ?? 0} alias${inserted === 1 ? "" : "es"}.`);
      onImported();
      onOpenChange(false);
      reset();
    } catch (error) {
      toast.error((error as Error).message);
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent className="gap-5 rounded-[20px] p-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold tracking-tight">Import aliases from Excel</DialogTitle>
          <DialogDescription className="leading-relaxed">
            The first sheet needs a &ldquo;Test Code&rdquo; column and an &ldquo;Aliases&rdquo; column (comma-separated).
            &ldquo;Short Name&rdquo; is added as an alias too. Only new aliases are added.
          </DialogDescription>
        </DialogHeader>

        <input
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
          className="w-full cursor-pointer rounded-2xl border-2 border-dashed border-input bg-muted/30 p-4 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 file:mr-3 file:h-10 file:cursor-pointer file:rounded-xl file:border-0 file:bg-primary file:px-4 file:text-[13px] file:font-semibold file:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
        />

        {busy && !summary ? <p className="text-sm text-muted-foreground">Reading the file…</p> : null}

        {summary ? (
          <div className="flex flex-col gap-3 text-sm">
            <div className="flex flex-wrap gap-2 text-[12.5px]">
              <span className="rounded-full bg-success/12 px-3 py-1 font-semibold text-success-foreground">
                {summary.newAliases} new aliases
              </span>
              <span className="rounded-full bg-muted px-3 py-1 font-medium">
                {summary.matchedTests} of {summary.rowCount} tests matched
              </span>
              <span className="rounded-full bg-muted px-3 py-1 font-medium">{summary.alreadyCovered} already covered</span>
              {summary.unknownCodes.length > 0 ? (
                <span className="rounded-full bg-warning/20 px-3 py-1 font-medium text-warning-foreground">
                  {summary.unknownCodes.length} unknown test codes skipped
                </span>
              ) : null}
              {summary.conflicts.length > 0 ? (
                <span className="rounded-full bg-warning/20 px-3 py-1 font-medium text-warning-foreground">
                  {summary.conflicts.length} skipped — already used by another test
                </span>
              ) : null}
            </div>
            {summary.sample.length > 0 ? (
              <div className="max-h-48 overflow-y-auto rounded-xl border border-border bg-card shadow-card">
                {summary.sample.map((row, index) => (
                  <div key={index} className="flex justify-between gap-3 border-b border-border/60 px-3.5 py-2 last:border-b-0">
                    <span className="truncate">{row.alias}</span>
                    <span className="shrink-0 rounded-md bg-primary/8 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-primary">{row.testCode}</span>
                  </div>
                ))}
                {summary.newAliases > summary.sample.length ? (
                  <p className="px-3 py-1.5 text-xs text-muted-foreground">
                    …and {summary.newAliases - summary.sample.length} more
                  </p>
                ) : null}
              </div>
            ) : null}
            {summary.unknownCodes.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Not in the catalog: {summary.unknownCodes.slice(0, 15).join(", ")}
                {summary.unknownCodes.length > 15 ? "…" : ""}
              </p>
            ) : null}
            {summary.conflicts.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                Already name another test:{" "}
                {summary.conflicts
                  .slice(0, 15)
                  .map((conflict) => `${conflict.alias} (${conflict.testCode}; taken by ${conflict.otherCodes.join(", ")})`)
                  .join(" · ")}
                {summary.conflicts.length > 15 ? "…" : ""}
              </p>
            ) : null}
            <Button
              onClick={handleImport}
              disabled={busy || summary.newAliases === 0}
              className={`${adminPrimaryButtonClass} self-end`}
            >
              {busy ? "Importing…" : `Import ${summary.newAliases} aliases`}
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
