"use client";

import { useId, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  CircleAlertIcon,
  FileSpreadsheetIcon,
  GlobeIcon,
  InfoIcon,
  LoaderCircleIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { adminLabelClass, adminPrimaryButtonClass, adminSecondaryButtonClass } from "@/components/admin/admin-ui";
import { LOCATION_CODES } from "@/lib/constants/locations";
import { cn } from "@/lib/utils";
import type { Location } from "@/types/location";
import type {
  SupportImportIssue,
  SupportImportPreview,
  SupportImportResult,
  SupportImportRowSummary,
} from "@/types/support-test";
import { TypeChip, formatAmount } from "./support-test-display";

type StatusFilter = "all" | SupportImportRowSummary["status"];

const STATUS_LABELS: Record<SupportImportRowSummary["status"], string> = {
  new: "New",
  update: "Update",
  unchanged: "Unchanged",
};

const STATUS_CLASSES: Record<SupportImportRowSummary["status"], string> = {
  new: "bg-success/12 text-success-foreground",
  update: "bg-primary/10 text-primary",
  unchanged: "bg-muted text-muted-foreground",
};

async function postImport<T>(file: File, mode: "preview" | "apply"): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  form.append("mode", mode);
  const response = await fetch("/api/admin/support-tests/import", { method: "POST", body: form });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error ?? "The import didn't work — please try again.");
  return body as T;
}

// Imports the team's master Excel of IST / OST tests: pick the file, check the
// preview (what's new, what changes, errors, warnings, names held back), then
// import. Stateless like the aliases import: "Import" sends the same file again
// and the server re-reads it.
export function SupportImportDialog({
  open,
  onOpenChange,
  locations,
  masterOn,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locations: Location[];
  masterOn: boolean;
  onImported: () => void;
}) {
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SupportImportPreview | null>(null);
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  // Remounts the file input, so the same file can be picked again after a reset.
  const [inputKey, setInputKey] = useState(0);
  // Each preview request gets a number; a reply to an older one (the dialog was closed or another file
  // picked) is ignored.
  const requestRef = useRef(0);

  const columns = useMemo(() => {
    const byCode = new Map(locations.map((location) => [location.code, location]));
    const used = new Set(preview?.rows.flatMap((row) => row.prices.map((price) => price.locationCode)) ?? []);
    return LOCATION_CODES.filter((code) => byCode.has(code) || used.has(code)).map((code) => ({
      code,
      name: byCode.get(code)?.name ?? code,
      currencyCode: byCode.get(code)?.currencyCode,
    }));
  }, [locations, preview]);

  const shownRows = useMemo(
    () =>
      !preview ? [] : statusFilter === "all" ? preview.rows : preview.rows.filter((row) => row.status === statusFilter),
    [preview, statusFilter]
  );

  const heldBack = useMemo(
    () =>
      preview?.rows.flatMap((row) => row.heldBack.map((held) => ({ row: row.row, code: row.code, ...held }))) ?? [],
    [preview]
  );

  const importable = preview ? preview.counts.new + preview.counts.update : 0;

  function reset() {
    requestRef.current += 1;
    setFile(null);
    setPreview(null);
    setBusy(null);
    setStatusFilter("all");
    setInputKey((key) => key + 1);
  }

  async function handleFile(next: File | null) {
    requestRef.current += 1;
    const request = requestRef.current;
    setFile(next);
    setPreview(null);
    setStatusFilter("all");
    if (!next) return;

    setBusy("preview");
    try {
      const result = await postImport<SupportImportPreview>(next, "preview");
      if (request === requestRef.current) setPreview(result);
    } catch (error) {
      if (request === requestRef.current) {
        toast.error((error as Error).message);
        setFile(null);
        setInputKey((key) => key + 1);
      }
    } finally {
      if (request === requestRef.current) setBusy(null);
    }
  }

  async function handleImport() {
    if (!file || importable === 0) return;
    setBusy("apply");
    try {
      const result = await postImport<SupportImportResult>(file, "apply");
      toast.success(`Imported: ${result.added} added, ${result.updated} updated`);
      onImported();
      onOpenChange(false);
      reset();
    } catch (error) {
      toast.error((error as Error).message);
      setBusy(null);
    }
  }

  function handleOpenChange(next: boolean) {
    // Stay open while an import is running, so its result is never lost.
    if (!next && busy === "apply") return;
    onOpenChange(next);
    if (!next) reset();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-5 overflow-x-hidden overflow-y-auto rounded-[20px] p-5 sm:max-w-5xl md:p-6">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold tracking-tight">Import support tests from Excel</DialogTitle>
          <DialogDescription className="leading-relaxed">
            The team&rsquo;s master sheet (&ldquo;Master&rdquo;, or else the first sheet): Test Code, Test Name, and In,
            Price and Type (IST or OST) for KSA, Dubai and Bahrain — KSA is Riyadh and Khobar. &ldquo;Test Name
            Alias&rdquo; becomes other names for search. Nothing changes until you press Import.
          </DialogDescription>
        </DialogHeader>

        <p
          className={cn(
            "flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed",
            masterOn ? "bg-success/10 text-success-foreground" : "bg-warning/15 text-warning-foreground"
          )}
        >
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            They follow the master switch — currently <strong>{masterOn ? "On" : "Off"}</strong>
            {masterOn
              ? ", so new tests reach the team as soon as they're imported."
              : ", so the team won't see them until it's switched on."}{" "}
            New tests come in switched on. For tests already here the file replaces the name, prices, IST / OST, other
            names and about text; each keeps its own on/off switch, report times, sample and short name.
          </span>
        </p>

        <div className="flex flex-col gap-2">
          <label htmlFor={inputId} className={adminLabelClass}>
            Master Excel file (.xlsx)
          </label>
          <input
            key={inputKey}
            id={inputId}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={busy !== null}
            onChange={(event) => handleFile(event.target.files?.[0] ?? null)}
            className="w-full cursor-pointer rounded-2xl border-2 border-dashed border-input bg-muted/30 p-4 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 file:mr-3 file:h-10 file:cursor-pointer file:rounded-xl file:border-0 file:bg-primary file:px-4 file:text-[13px] file:font-semibold file:text-primary-foreground disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        {busy === "preview" ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-4 animate-spin" aria-hidden /> Reading the file…
          </p>
        ) : null}

        {preview ? (
          <div className="flex flex-col gap-4">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
              <FileSpreadsheetIcon className="size-4 text-primary" aria-hidden />
              <span className="font-semibold text-foreground">{preview.fileName}</span>
              <span aria-hidden>·</span>
              <span>sheet &ldquo;{preview.sheetName}&rdquo;</span>
              <span aria-hidden>·</span>
              <span>
                <span className="tabular-nums">{preview.rowCount}</span> row{preview.rowCount === 1 ? "" : "s"} read
              </span>
            </p>

            <ul aria-label="Summary" className="flex flex-wrap gap-2 text-[12.5px]">
              <CountChip className="bg-success/12 text-success-foreground" value={preview.counts.new} label="new" />
              <CountChip className="bg-primary/10 text-primary" value={preview.counts.update} label="to update" />
              <CountChip className="bg-muted text-foreground/80" value={preview.counts.unchanged} label="unchanged" />
              <CountChip
                className={preview.counts.errors > 0 ? "bg-destructive/10 text-destructive" : "bg-muted text-foreground/80"}
                value={preview.counts.errors}
                label={preview.counts.errors === 1 ? "error" : "errors"}
              />
              <CountChip
                className={preview.counts.warnings > 0 ? "bg-warning/20 text-warning-foreground" : "bg-muted text-foreground/80"}
                value={preview.counts.warnings}
                label={preview.counts.warnings === 1 ? "warning" : "warnings"}
              />
              <CountChip
                className={
                  preview.counts.heldBackNames > 0 ? "bg-warning/20 text-warning-foreground" : "bg-muted text-foreground/80"
                }
                value={preview.counts.heldBackNames}
                label={preview.counts.heldBackNames === 1 ? "name held back" : "names held back"}
              />
            </ul>

            {preview.errors.length > 0 ? (
              <IssueList tone="error" title="Errors — these rows are skipped" issues={preview.errors} />
            ) : null}
            {preview.warnings.length > 0 ? (
              <IssueList tone="warning" title="Warnings — imported, but check them" issues={preview.warnings} />
            ) : null}

            {heldBack.length > 0 ? (
              <details className="group rounded-xl border border-border bg-card px-4 py-3 shadow-card">
                <summary className="cursor-pointer rounded-md text-[13px] font-semibold outline-none select-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  {heldBack.length} other name{heldBack.length === 1 ? "" : "s"} held back
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    — not imported, so what search finds today doesn&rsquo;t change
                  </span>
                </summary>
                <ul
                  tabIndex={0}
                  aria-label="Other names held back"
                  className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md pr-1 text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  {heldBack.map((held, index) => (
                    <li key={`${held.row}-${index}`} className="flex flex-wrap gap-x-2">
                      <span className="font-semibold text-muted-foreground tabular-nums">Row {held.row}</span>
                      <span className="font-mono text-[11.5px] font-semibold">{held.code}</span>
                      <span className="font-semibold">&ldquo;{held.name}&rdquo;</span>
                      <span className="text-muted-foreground">{held.reason}</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}

            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                  Rows in the file
                </h3>
                <div role="group" aria-label="Show rows" className="inline-flex rounded-full bg-muted p-1">
                  {(["all", "new", "update", "unchanged"] as const).map((value) => {
                    const active = statusFilter === value;
                    const count = value === "all" ? preview.rows.length : preview.counts[value];
                    return (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStatusFilter(value)}
                        className={cn(
                          "h-7 rounded-full px-3 text-[12px] font-semibold whitespace-nowrap outline-none transition-[background,color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-primary/50",
                          active
                            ? "bg-card text-primary shadow-card ring-1 ring-border"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {value === "all" ? "All" : STATUS_LABELS[value]}{" "}
                        <span className="tabular-nums opacity-70">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                role="region"
                aria-label="Rows in the file"
                tabIndex={0}
                className="max-h-[26rem] overflow-auto rounded-xl border border-border bg-card shadow-card outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {shownRows.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-muted-foreground">No rows to show.</p>
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="[&>th]:sticky [&>th]:top-0 [&>th]:z-10 [&>th]:border-b [&>th]:border-border [&>th]:bg-muted [&>th]:px-3 [&>th]:py-2.5 [&>th]:text-left [&>th]:text-[11px] [&>th]:font-semibold [&>th]:tracking-[0.06em] [&>th]:whitespace-nowrap [&>th]:text-muted-foreground [&>th]:uppercase">
                        <th scope="col">Row</th>
                        <th scope="col">Code</th>
                        <th scope="col">Name</th>
                        <th scope="col">Kind</th>
                        <th scope="col">Status</th>
                        {columns.map((column) => (
                          <th key={column.code} scope="col">
                            {column.name}
                            {column.currencyCode ? (
                              <span className="ml-1 font-mono tracking-normal normal-case">{column.currencyCode}</span>
                            ) : null}
                          </th>
                        ))}
                        <th scope="col">Held back</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/70">
                      {shownRows.map((row) => (
                        <ImportRow key={row.row} row={row} columns={columns} />
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-5">
          {preview ? (
            <p className="mr-auto text-xs text-muted-foreground">
              {importable === 0
                ? "Nothing to import: every row is unchanged or has an error."
                : preview.counts.errors > 0
                  ? "Rows with errors are skipped; every other new or changed row is imported."
                  : "Every new or changed row is imported in one go."}
            </p>
          ) : null}
          <Button
            type="button"
            variant="outline"
            className={adminSecondaryButtonClass}
            disabled={busy === "apply"}
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className={cn(adminPrimaryButtonClass, "min-w-36")}
            disabled={!preview || importable === 0 || busy !== null}
            onClick={handleImport}
          >
            {busy === "apply"
              ? "Importing…"
              : preview
                ? `Import ${importable} test${importable === 1 ? "" : "s"}`
                : "Import"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function CountChip({ value, label, className }: { value: number; label: string; className: string }) {
  return (
    <li className={cn("rounded-full px-3 py-1 font-semibold", className)}>
      <span className="tabular-nums">{value}</span> {label}
    </li>
  );
}

function IssueList({
  tone,
  title,
  issues,
}: {
  tone: "error" | "warning";
  title: string;
  issues: SupportImportIssue[];
}) {
  const Icon = tone === "error" ? CircleAlertIcon : TriangleAlertIcon;
  return (
    <section
      className={cn(
        "rounded-xl border px-4 py-3",
        tone === "error" ? "border-destructive/25 bg-destructive/[0.05]" : "border-warning/40 bg-warning/[0.08]"
      )}
    >
      <h3
        className={cn(
          "flex items-center gap-2 text-[13px] font-semibold",
          tone === "error" ? "text-destructive" : "text-warning-foreground"
        )}
      >
        <Icon className="size-4" aria-hidden />
        {title}
        <span className="font-normal tabular-nums">({issues.length})</span>
      </h3>
      <ul
        tabIndex={0}
        aria-label={title}
        className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto rounded-md pr-1 text-[12.5px] outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {issues.map((issue, index) => (
          <li key={`${issue.row}-${index}`} className="flex flex-wrap gap-x-2">
            <span className="font-semibold text-muted-foreground tabular-nums">Row {issue.row}</span>
            {issue.code ? <span className="font-mono text-[11.5px] font-semibold">{issue.code}</span> : null}
            <span className="min-w-0 text-foreground">{issue.message}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ImportRow({
  row,
  columns,
}: {
  row: SupportImportRowSummary;
  columns: { code: string; name: string; currencyCode: string | undefined }[];
}) {
  const otherNames = row.otherNames.join(", ");
  const heldBack = row.heldBack.map((held) => held.name).join(", ");
  return (
    <tr className="align-top transition-colors hover:bg-muted/40 [&>td]:px-3 [&>td]:py-2.5">
      <td className="text-muted-foreground tabular-nums">{row.row}</td>
      <td>
        <span className="rounded-md bg-primary/8 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold whitespace-nowrap text-primary">
          {row.code}
        </span>
      </td>
      <td className="min-w-48">
        <p className="font-semibold leading-snug">{row.name}</p>
        {row.websiteMatch ? (
          <p className="mt-0.5 flex items-start gap-1 text-xs leading-snug text-muted-foreground">
            <GlobeIcon className="mt-px size-3 shrink-0" aria-hidden />
            <span>
              Same code as website test &ldquo;{row.websiteMatch.name}&rdquo; (
              {row.websiteMatch.live ? "live on the website" : "hidden on the website"})
            </span>
          </p>
        ) : null}
        {otherNames ? (
          <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground" title={otherNames}>
            Also: {otherNames}
          </p>
        ) : null}
      </td>
      <td className="whitespace-nowrap text-muted-foreground">{row.kind === "profile" ? "Profile" : "Test"}</td>
      <td>
        <span
          className={cn(
            "inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-semibold tracking-wide whitespace-nowrap uppercase",
            STATUS_CLASSES[row.status]
          )}
        >
          {STATUS_LABELS[row.status]}
        </span>
      </td>
      {columns.map((column) => {
        const price = row.prices.find((entry) => entry.locationCode === column.code);
        return (
          <td key={column.code} className="whitespace-nowrap">
            {price ? (
              <span className="inline-flex items-center gap-1.5">
                <TypeChip type={price.serviceType} />
                <span className="font-semibold tabular-nums">{formatAmount(price.price, column.currencyCode)}</span>
              </span>
            ) : (
              <>
                <span aria-hidden className="text-muted-foreground">
                  —
                </span>
                <span className="sr-only">Not offered</span>
              </>
            )}
          </td>
        );
      })}
      <td className="min-w-32">
        {heldBack ? (
          <span
            className="line-clamp-2 text-xs leading-snug text-warning-foreground"
            title={row.heldBack.map((held) => `${held.name}: ${held.reason}`).join("\n")}
          >
            {heldBack}
          </span>
        ) : (
          <>
            <span aria-hidden className="text-muted-foreground">
              —
            </span>
            <span className="sr-only">None</span>
          </>
        )}
      </td>
    </tr>
  );
}
