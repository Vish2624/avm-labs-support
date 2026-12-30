import { formatCurrency } from "@/lib/utils/format-currency";
import { sumMoney } from "@/lib/pricing/money";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import type { ServiceType } from "@/lib/constants/service-types";
import type { FastingInfo } from "@/types/ai-assistant";
import { lineItemKey, type Quotation, type QuotationLineItem } from "@/types/quotation";
import { hasKsaVat } from "./generate-response";
import { WHATSAPP_TEMPLATES } from "./templates";

/**
 * The quote as a table, in the team's own layout: one numbered row per test
 * asked for, its name and price under IST or OST, whether it needs fasting,
 * and the tests we couldn't offer; then the IST and OST totals, with the
 * grand total down the last column. One model feeds the preview, the copied
 * table and the copied picture, so the three always match.
 */
export const QUOTE_TABLE_HEADINGS = [
  "TEST NAMES",
  "IST TESTS",
  "PRICES",
  "OST TESTS",
  "PRICES",
  "FASTING",
  "MISSING TESTS",
  "GRAND TOTAL",
] as const;

export interface QuoteTable {
  /** Every column but the grand total, which spans all the rows. */
  rows: string[][];
  /** The last row: "TOTAL 175.00 AED" under each PRICES column. */
  totals: string[];
  grandTotal: string;
  /** Printed under the table: free home collection, and the Saudi VAT note. */
  notes: string[];
}

/** "Yes (9–12 hours)", "Preferred (4 hours)", "No" — or "Not set" when we have no answer. */
export function fastingLabel(fasting: FastingInfo | null | undefined): string {
  if (!fasting) return "Not set";
  if (fasting.required === "no") return "No";
  const hours = /\d+(?:–\d+)? hours/.exec(fasting.note)?.[0];
  const answer = fasting.required === "yes" ? "Yes" : "Preferred";
  return hours ? `${answer} (${hours})` : answer;
}

/** The missing-tests box as names: one per line, blanks and repeats dropped. */
export function missingTestNames(text: string): string[] {
  const names = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const name = line.trim();
    if (name && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  }
  return [...names.values()];
}

export function buildQuoteTable(
  quotation: Quotation,
  fasting: Record<string, FastingInfo>,
  missing: readonly string[] = []
): QuoteTable {
  const currency = quotation.total.currency;
  const itemsOf = (type: ServiceType) => quotation.lineItems.filter((item) => item.serviceType === type);
  const ist = itemsOf("in_house");
  const ost = itemsOf("outsource");
  const totalOf = (items: QuotationLineItem[]) =>
    `TOTAL ${formatCurrency(sumMoney(items.map((item) => item.price), currency))}`;
  const nameOf = (item: QuotationLineItem) =>
    item.availability === "available" ? item.name : `${item.name} (${AVAILABILITY_LABELS[item.availability]})`;
  const fastingOf = (item: QuotationLineItem) => fastingLabel(fasting[lineItemKey(item)]);

  const cells = [
    ...ist.map((item) => [nameOf(item), formatCurrency(item.price), "", "", fastingOf(item), ""]),
    ...ost.map((item) => ["", "", nameOf(item), formatCurrency(item.price), fastingOf(item), ""]),
    ...missing.map((name) => ["", "", "", "", "", name]),
  ];
  return {
    rows: cells.map((row, index) => [String(index + 1), ...row]),
    totals: ["", "", totalOf(ist), "", totalOf(ost), "", ""],
    grandTotal: formatCurrency(quotation.total),
    notes: [
      ...(quotation.freeHomeCollection ? [WHATSAPP_TEMPLATES.freeHomeCollection] : []),
      ...(hasKsaVat(currency) ? WHATSAPP_TEMPLATES.ksaVat : []),
    ],
  };
}

/** Tab-separated, for where only plain text can be pasted. */
export function quoteTableText({ rows, totals, grandTotal, notes }: QuoteTable): string {
  const clean = (cell: string) => cell.replace(/\s+/g, " ");
  return [
    [...QUOTE_TABLE_HEADINGS],
    ...rows.map((row) => [...row, ""]),
    [...totals, grandTotal],
    ...notes.map((note) => [note]),
  ]
    .map((row) => row.map(clean).join("\t"))
    .join("\n");
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A real table for Excel, Word and email: styles are inline because those drop style sheets. */
export function quoteTableHtml({ rows, totals, grandTotal, notes }: QuoteTable): string {
  const base = "border:1px solid #000;padding:4px 8px;font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#000;";
  const cell = (text: string, style = "") => `<td style="${base}${style}">${escapeHtml(text)}</td>`;
  const row = (cells: string[]) => `<tr>${cells.join("")}</tr>`;
  const grand = `<td rowspan="${rows.length + 1}" style="${base}font-weight:bold;text-align:center;vertical-align:middle;">${escapeHtml(grandTotal)}</td>`;
  return [
    '<table style="border-collapse:collapse;">',
    row(QUOTE_TABLE_HEADINGS.map((heading) => `<th style="${base}font-weight:bold;text-align:center;">${heading}</th>`)),
    ...rows.map((cells, index) =>
      row([...cells.map((text, column) => cell(text, column === 0 ? "text-align:right;" : "")), ...(index === 0 ? [grand] : [])])
    ),
    row([...totals.map((text) => cell(text, "font-weight:bold;")), ...(rows.length === 0 ? [grand] : [])]),
    "</table>",
    ...notes.map((note) => `<p style="font-family:Calibri,Arial,sans-serif;font-size:10pt;">${escapeHtml(note)}</p>`),
  ].join("");
}
