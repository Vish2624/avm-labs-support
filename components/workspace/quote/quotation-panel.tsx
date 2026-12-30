"use client";

import { useMemo, useState } from "react";
import { CopyIcon, ReceiptTextIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatCurrency } from "@/lib/utils/format-currency";
import { sumMoney } from "@/lib/pricing/money";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import type { ServiceType } from "@/lib/constants/service-types";
import { lineItemKey, type Quotation, type QuotationLineItem } from "@/types/quotation";
import { hasKsaVat, sampleTotals, type ReplyStyle } from "@/lib/whatsapp/generate-response";
import { WHATSAPP_TEMPLATES } from "@/lib/whatsapp/templates";
import { buildQuoteTable, missingTestNames } from "@/lib/whatsapp/quote-table";
import type { FastingInfo } from "@/types/ai-assistant";
import { QuoteTableCopyButtons, QuoteTablePreview } from "./quote-table";
import { isPackage } from "@/lib/search/matching/is-package-name";

// The quote shows no report times: the section a line sits in already says
// whether it's in-house or outsourced.
function lineMeta(item: QuotationLineItem): string {
  const availability = item.availability === "available" ? "" : ` · ${AVAILABILITY_LABELS[item.availability]}`;
  if (item.kind === "package") {
    return `${item.tests.length} test${item.tests.length === 1 ? "" : "s"}${availability}`;
  }
  return `${item.code}${availability}`;
}

/**
 * The quote's two sections, in order: in-house tests (IST), then outsourced
 * ones (OST, the website's CRL tests and special profiles), each with its
 * own amount. The reply lists them the same way, with the grand total.
 */
const SECTIONS: {
  type: ServiceType;
  label: string;
  title: string;
  chip: string;
  header: string;
  text: string;
}[] = [
  {
    type: "in_house",
    label: "IST",
    title: "In-house tests",
    chip: "bg-primary text-primary-foreground",
    header: "bg-primary/[0.05]",
    text: "text-primary",
  },
  {
    type: "outsource",
    label: "OST",
    title: "Outsourced tests",
    chip: "bg-[oklch(0.55_0.2_25)] text-white dark:bg-[oklch(0.62_0.19_25)]",
    header: "bg-[oklch(0.55_0.2_25/0.06)]",
    text: "text-[oklch(0.5_0.2_25)] dark:text-[oklch(0.74_0.16_25)]",
  },
];

/**
 * The reply as WhatsApp will show it: *text* in bold (the section headings
 * and the total). What's copied is the plain text, asterisks and all.
 */
function WhatsAppText({ text }: { text: string }) {
  return text.split(/(\*[^*\n]+\*)/g).map((part, index) =>
    part.length > 2 && part.startsWith("*") && part.endsWith("*") ? (
      <strong key={index} className="font-semibold">
        {part.slice(1, -1)}
      </strong>
    ) : (
      part
    )
  );
}

/** The reply styles, plus the quote as a table (copied as a table or a picture). */
type CopyStyle = ReplyStyle | "table";

/** Length of a line's slide-out (matches avm-item-out in globals.css). */
const EXIT_MS = 260;

// The in-progress quote: line items in their IST / OST sections, the
// generated WhatsApp reply (with the totals) and the Copy action.
export function QuotationPanel({
  quotation,
  whatsappReplies,
  locationLabel,
  customerName,
  onCustomerNameChange,
  fasting,
  missingTests,
  onMissingTestsChange,
  onRemove,
  onClear,
}: {
  quotation: Quotation;
  /** The reply in every style — the agent picks which one to copy. */
  whatsappReplies: Record<ReplyStyle, string>;
  locationLabel: string | null;
  customerName: string;
  onCustomerNameChange: (name: string) => void;
  /** Fasting by lineItemKey(), for the Table copy. */
  fasting: Record<string, FastingInfo>;
  /** Tests asked for that we couldn't offer, one per line, for the Table copy. */
  missingTests: string;
  onMissingTestsChange: (text: string) => void;
  onRemove: (item: QuotationLineItem) => void;
  onClear: () => void;
}) {
  const [copiedMessage, setCopiedMessage] = useState<string | null>(null);
  const [replyStyle, setReplyStyle] = useState<CopyStyle>("detailed");
  // A single item (test, component or profile) has nothing to summarize — its
  // one price is the total — so Summary only appears from two items up.
  const canSummarize = quotation.lineItems.length > 1;
  const style = replyStyle === "summary" && !canSummarize ? "detailed" : replyStyle;
  // WOE is the team's copy (name, code and sample type) — never sent to the customer.
  const woe = style === "woe";
  const whatsappMessage = style === "table" ? "" : whatsappReplies[style];
  const table = useMemo(
    () => buildQuoteTable(quotation, fasting, missingTestNames(missingTests)),
    [quotation, fasting, missingTests]
  );
  // Lines playing their slide-out before they're actually removed.
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set());

  function removeWithExit(item: QuotationLineItem) {
    const key = lineItemKey(item);
    setLeaving((prev) => new Set(prev).add(key));
    setTimeout(() => {
      onRemove(item);
      setLeaving((prev) => {
        const next = new Set(prev);
        next.delete(key);
        return next;
      });
    }, EXIT_MS);
  }

  function clearWithExit() {
    setLeaving(new Set(quotation.lineItems.map(lineItemKey)));
    setTimeout(() => {
      onClear();
      setLeaving(new Set());
    }, EXIT_MS);
  }
  const count = quotation.lineItems.length;
  const copied = copiedMessage === whatsappMessage;

  const flagged = quotation.lineItems.filter((item) => item.availability !== "available");
  const currency = quotation.total.currency;
  const sections = SECTIONS.map((section) => {
    const items = quotation.lineItems.filter((item) => item.serviceType === section.type);
    return { ...section, items, subtotal: sumMoney(items.map((item) => item.price), currency) };
  }).filter((section) => section.items.length > 0);
  const ksaVat = hasKsaVat(currency);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
    } catch {
      toast.error("Couldn't copy");
      return;
    }
    setCopiedMessage(whatsappMessage);
    toast.success("Copied");
  }

  const header = (
    <div className="flex items-start justify-between gap-3 px-7 pt-6 pb-4">
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <ReceiptTextIcon className="size-5" />
        </span>
        <div>
        <h1 className="text-xl font-bold tracking-tight">Quotation</h1>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {count > 0 ? `${count} item${count === 1 ? "" : "s"}${locationLabel ? ` · ${locationLabel}` : ""}` : locationLabel}
        </p>
        </div>
      </div>
      {count > 0 ? (
        <button
          type="button"
          onClick={clearWithExit}
          className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-[13px] font-semibold text-muted-foreground shadow-card transition-colors hover:border-destructive/40 hover:bg-destructive/[0.06] hover:text-destructive active:scale-[0.97] avm-check"
        >
          <Trash2Icon className="size-4" />
          Clear all
        </button>
      ) : null}
    </div>
  );

  if (count === 0) {
    return (
      <div className="flex h-full flex-col">
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-10 py-6 text-center avm-fade-up">
          <div className="grid size-14 place-items-center rounded-2xl bg-primary/[0.08] text-primary ring-8 ring-primary/[0.03]">
            <ReceiptTextIcon className="size-6" />
          </div>
          <p className="mt-3 text-[15px] font-semibold">Nothing added yet</p>
          <p className="max-w-[320px] text-[13.5px] leading-relaxed text-pretty text-muted-foreground">
            Search or paste the customer&apos;s message, then add tests. Price and the reply update as
            you go.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {header}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex flex-col gap-3 px-7 pt-1">
          {sections.map((section) => {
            let index = 0;
            return (
              <section
                key={section.type}
                aria-label={`${section.label} — ${section.title}`}
                className="overflow-hidden rounded-[14px] border border-border bg-card shadow-[0_1px_2px_oklch(0.2_0.02_258/0.06)] avm-fade-up"
              >
                <header
                  className={cn(
                    "flex items-center justify-between gap-3 border-b border-border px-3.5 py-2",
                    section.header
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn("rounded-[6px] px-1.5 py-0.5 text-[10.5px] font-bold tracking-[0.06em]", section.chip)}>
                      {section.label}
                    </span>
                    <span className="truncate text-[12.5px] font-semibold">{section.title}</span>
                    <span className="shrink-0 rounded-full bg-foreground/[0.06] px-1.5 text-[11px] font-medium text-muted-foreground tabular-nums">
                      {section.items.length}
                    </span>
                  </div>
                  <span className={cn("shrink-0 text-[13px] font-semibold tabular-nums", section.text)}>
                    {formatCurrency(section.subtotal)}
                  </span>
                </header>
                <ol>
                  {section.items.map((item) => {
                    index += 1;
                    const key = lineItemKey(item);
                    return (
                      <li
                        key={key}
                        className={cn(
                          "group flex items-center gap-3 border-b border-border/70 px-3.5 py-2.5 transition-colors last:border-b-0 hover:bg-muted/40",
                          leaving.has(key) ? "pointer-events-none avm-item-out" : "avm-item-in"
                        )}
                        style={{ animationDelay: leaving.has(key) ? "0ms" : undefined }}
                      >
                        <span className="w-4 shrink-0 text-right text-[11.5px] font-medium text-muted-foreground/70 tabular-nums">
                          {index}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[13.5px] font-medium">{item.name}</span>
                            {item.kind === "package" ? (
                              <span className="shrink-0 rounded-[5px] bg-primary/10 px-1.5 py-px text-[10px] font-semibold tracking-wide text-primary">
                                {isPackage(item) ? "PACKAGE" : "PROFILE"}
                              </span>
                            ) : null}
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">{lineMeta(item)}</div>
                          {/* The parameters asked for that this test covers — the reply lists them too. */}
                          {item.kind === "test" && item.includedParameters?.length ? (
                            <p className="mt-1 text-[11.5px] leading-snug text-muted-foreground">
                              <span className="font-semibold text-foreground/80">Includes</span>{" "}
                              {item.includedParameters.join(", ")}
                            </p>
                          ) : null}
                        </div>
                        <span className="shrink-0 text-[13.5px] font-semibold whitespace-nowrap tabular-nums">
                          {formatCurrency(item.price)}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove ${item.name}`}
                          onClick={() => removeWithExit(item)}
                          className="-mr-1 grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground/60 transition-[background,color,transform,translate,scale,rotate] duration-200 group-hover:text-muted-foreground hover:rotate-90 hover:bg-destructive/10 hover:text-destructive focus-visible:text-destructive"
                        >
                          <XIcon className="size-4" />
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>

        {flagged.length > 0 ? (
          <p className="mx-7 mt-3.5 rounded-[11px] bg-warning/20 px-3 py-2.5 text-[12.5px] leading-relaxed text-warning-foreground avm-fade-up">
            Check before sending:{" "}
            {flagged.map((item) => `${item.name} is ${AVAILABILITY_LABELS[item.availability].toLowerCase()}`).join(", ")}.
          </p>
        ) : null}

        {/* No total card here: each section shows its own amount, and the reply below has the grand total. */}
        {ksaVat || quotation.freeHomeCollection ? (
          <div className="mx-7 mt-3.5 flex flex-col gap-2 avm-fade-up">
            {quotation.freeHomeCollection ? (
              <p className="flex items-center gap-2 text-[12.5px] leading-snug text-success-foreground">
                <span className="rounded-full bg-success/15 px-2 py-px text-[11.5px] font-semibold">Free home collection</span>
              </p>
            ) : null}
            {ksaVat ? (
              <p className="text-[12px] leading-snug text-muted-foreground">{WHATSAPP_TEMPLATES.ksaVat.join(" ")}</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5 px-7 pt-5 pb-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <h2 className="text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
                {woe ? "For the team" : style === "table" ? "Quotation table" : "Reply to send"}
              </h2>
              <div role="radiogroup" aria-label="Reply style" className="flex rounded-full bg-muted p-1">
                {(
                  [
                    { value: "detailed", label: "Detailed", hint: "Every test with its own price" },
                    ...(canSummarize
                      ? ([{ value: "summary", label: "Summary", hint: "Test names by section, with the IST, OST and grand totals" }] as const)
                      : []),
                    { value: "woe", label: "WOE", hint: "For the team: each test's name, code and sample type — not for the customer" },
                    { value: "table", label: "Table", hint: "The quote as a table: copy it as a table or as an image" },
                  ] as const
                ).map(({ value, label, hint }) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={style === value}
                    title={hint}
                    onClick={() => setReplyStyle(value)}
                    className={cn(
                      "h-7 rounded-full px-3 text-[12px] font-semibold transition-colors duration-150",
                      style === value
                        ? "bg-card text-primary shadow-card ring-1 ring-border"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {/* The table has no greeting, so no name to ask for. */}
            {style !== "table" ? <input
              value={customerName}
              onChange={(event) => onCustomerNameChange(event.target.value)}
              placeholder="Customer name (optional)"
              aria-label="Customer name"
              className="h-9 w-[200px] max-w-full min-w-0 rounded-xl border border-input bg-card px-3 text-[12.5px] shadow-card outline-none transition-[border-color,box-shadow] duration-200 focus:border-primary focus:ring-4 focus:ring-primary/12"
            /> : null}
          </div>
          {style === "table" ? (
            <QuoteTablePreview table={table} missingTests={missingTests} onMissingTestsChange={onMissingTestsChange} />
          ) : woe ? (
            // Shown as a list with each code highlighted, then the samples to
            // collect for the whole quote; Copy WOE copies the same as text.
            <>
            <ol className="overflow-hidden rounded-[14px] border border-dashed border-primary/40 bg-primary/[0.04]">
              {quotation.lineItems.map((item, index) => (
                <li
                  key={lineItemKey(item)}
                  className="flex items-center gap-3 border-b border-primary/15 px-4 py-2.5 last:border-b-0"
                >
                  <span className="w-5 shrink-0 text-right text-[12px] font-medium text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] leading-snug font-medium text-foreground">{item.name}</span>
                    {/* The sample type from VSoft, so the team knows what to collect. */}
                    <span
                      className={cn(
                        "mt-0.5 block text-[11.5px] leading-snug",
                        item.sampleType ? "font-semibold text-foreground/75" : "text-muted-foreground"
                      )}
                    >
                      {item.sampleType ? `Sample: ${item.sampleType}` : "Sample type not set"}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-[7px] border border-primary/25 bg-primary/12 px-2 py-0.5 font-mono text-[12.5px] font-bold tracking-wide text-primary select-all">
                    {item.code}
                  </span>
                </li>
              ))}
            </ol>
            <WoeSampleTotals items={quotation.lineItems} />
            </>
          ) : (
            <div className="rounded-[4px_18px_18px_18px] bg-bubble px-4 py-3.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-bubble-foreground shadow-card ring-1 ring-success/15 transition-colors duration-300">
              <WhatsAppText text={whatsappMessage} />
            </div>
          )}
        </div>
      </div>
      <div className="shrink-0 border-t border-border px-7 pt-3.5 pb-5">
        {style === "table" ? <QuoteTableCopyButtons table={table} /> : <button
          type="button"
          onClick={handleCopy}
          className={cn(
            "h-12 w-full rounded-xl text-[14.5px] font-semibold text-white transition-[background,transform,translate,scale,rotate,box-shadow] duration-250 hover:-translate-y-px hover:shadow-[0_12px_28px_-12px_var(--primary)] active:scale-[0.985]",
            copied ? "bg-success" : "bg-primary"
          )}
        >
          {copied ? (
            <span key="copied" className="inline-flex items-center gap-2 avm-check">
              {woe ? "✓ Copied — for the team only" : "✓ Copied — paste it into WhatsApp"}
            </span>
          ) : (
            <span className="inline-flex items-center gap-2">
              <CopyIcon className="size-4" />
              {woe ? "Copy WOE" : "Copy reply"}
            </span>
          )}
        </button>}
      </div>
    </div>
  );
}

/** WOE: every sample type the quote needs, each once, with how many items need it. */
function WoeSampleTotals({ items }: { items: QuotationLineItem[] }) {
  const { samples, notSet } = sampleTotals(items);
  if (samples.length === 0) return null;
  const plural = (count: number) => `${count} item${count === 1 ? "" : "s"}`;
  return (
    <div className="mt-2.5 rounded-[14px] border border-primary/25 bg-card px-4 py-3">
      <div className="mb-1.5 text-[11.5px] font-semibold tracking-wide text-muted-foreground uppercase">
        Total samples · {samples.length} type{samples.length === 1 ? "" : "s"}
      </div>
      <ul className="space-y-1">
        {samples.map((sample) => (
          <li key={sample.name} className="flex items-center justify-between gap-3 text-[13px]">
            <span className="font-semibold text-foreground">{sample.name}</span>
            <span className="text-[12px] text-muted-foreground tabular-nums">{plural(sample.count)}</span>
          </li>
        ))}
        {notSet > 0 ? (
          <li className="flex items-center justify-between gap-3 text-[13px]">
            <span className="text-muted-foreground">Sample type not set</span>
            <span className="text-[12px] text-muted-foreground tabular-nums">{plural(notSet)}</span>
          </li>
        ) : null}
      </ul>
    </div>
  );
}
