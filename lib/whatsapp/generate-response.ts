import { formatCurrency } from "@/lib/utils/format-currency";
import { sumMoney } from "@/lib/pricing/money";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import type { ServiceType } from "@/lib/constants/service-types";
import { WHATSAPP_TEMPLATES } from "./templates";
import type { Quotation, QuotationLineItem } from "@/types/quotation";

// Past this many component tests, naming them all makes the reply a wall
// of text — the count alone is enough, and the agent can list them on request.
const MAX_NAMED_PACKAGE_TESTS = 6;

// A test asked for through its parameters ("MCV, hematocrit, hemoglobin")
// says which of them it includes, so the customer sees where each one is.
function describeTestParameters(item: QuotationLineItem): string | null {
  return item.kind === "test" && item.includedParameters?.length ? item.includedParameters.join(", ") : null;
}

// The count is the one the website shows for the profile ("66 parameters";
// a special profile's "24 tests"), so the customer sees the same number in
// both places. A quote saved before sizes were sent falls back to its tests.
function describePackageContents(item: QuotationLineItem): string | null {
  if (item.kind !== "package") return null;
  const size = item.size ?? (item.tests.length > 0 ? { count: item.tests.length, unit: "tests" as const } : null);
  if (!size) return null;
  const count = `${size.count} ${size.count === 1 ? size.unit.slice(0, -1) : size.unit}`;
  // A special profile's typed test names are only partly linked to tests, so they aren't listed.
  if (item.tests.length === 0 || item.tests.length > MAX_NAMED_PACKAGE_TESTS) return count;
  if (size.unit === "tests" && size.count !== item.tests.length) return count;
  return `${count} (${item.tests.map((test) => test.officialName).join(", ")})`;
}

/** Saudi prices (SAR — Riyadh, Khobar) carry the 15% VAT note for non-citizens. */
export function hasKsaVat(currency: string): boolean {
  return currency === "SAR";
}

/**
 * The reply's sections, in order — the same two the quotation shows:
 * in-house tests (IST) first, then outsourced ones (OST, the website's CRL
 * tests and special profiles).
 */
const REPLY_SECTIONS: { type: ServiceType; label: string; heading: string }[] = [
  { type: "in_house", label: "IST", heading: "IST (In-house tests)" },
  { type: "outsource", label: "OST", heading: "OST (Outsourced tests)" },
];

/**
 * - detailed: every test with its own price, by section, then the totals
 * - summary: the test names by section and the totals, offering the breakup on request
 * - woe: for the team, never the customer — each item's name, code and sample type, nothing else
 */
export type ReplyStyle = "detailed" | "summary" | "woe";

export interface SampleTotals {
  /** Each sample type to collect, in the order first needed, with how many items need it. */
  samples: { name: string; count: number }[];
  /** Items with no sample type in our records. */
  notSet: number;
}

/**
 * Every sample type the quote's items need — "SERUM + EDTA whole blood" is
 * two — each once, counting the items that need it (the same type spelled in
 * another case counts as one). For the team's WOE copy.
 */
export function sampleTotals(items: readonly Pick<QuotationLineItem, "sampleType">[]): SampleTotals {
  const byKey = new Map<string, { name: string; count: number }>();
  let notSet = 0;
  for (const item of items) {
    const parts = [...new Set((item.sampleType ?? "").split("+").map((part) => part.trim()).filter(Boolean))];
    if (parts.length === 0) notSet += 1;
    const seen = new Set<string>();
    for (const part of parts) {
      const key = part.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const existing = byKey.get(key);
      if (existing) existing.count += 1;
      else byKey.set(key, { name: part, count: 1 });
    }
  }
  return { samples: [...byKey.values()], notSet };
}

/** "On request" and the like — "Available" is the unremarkable default, never worth saying. */
function availabilityNote(item: QuotationLineItem): string | null {
  return item.availability === "available" ? null : AVAILABILITY_LABELS[item.availability];
}

/**
 * Format a quotation's verified DB fields into a copy-ready WhatsApp
 * message. Every value comes from the quotation's line items — themselves
 * built only from searchTests()/findMatchingProfiles() results — so nothing
 * here is generated or guessed.
 *
 * The tests are in two sections, IST then OST, each numbered from 1. With
 * both on the quote each section ends with its own total and the reply with
 * the grand total; with one, there's just the total. The reply never gives
 * a report time (TAT).
 */
export function generateWhatsAppResponse(quotation: Quotation, style: ReplyStyle = "detailed"): string {
  if (quotation.lineItems.length === 0) {
    return WHATSAPP_TEMPLATES.empty;
  }

  if (style === "woe") {
    const lines = quotation.lineItems.map((item, index) =>
      WHATSAPP_TEMPLATES.woeLine(index + 1, item.name, item.code, item.sampleType?.trim() || null)
    );
    const totals = sampleTotals(quotation.lineItems);
    if (totals.samples.length === 0) return lines.join("\n");
    return [
      ...lines,
      "",
      WHATSAPP_TEMPLATES.woeSampleHeading(totals.samples.length),
      ...totals.samples.map((sample) => WHATSAPP_TEMPLATES.woeSampleLine(sample.name, sample.count)),
      ...(totals.notSet > 0 ? [WHATSAPP_TEMPLATES.woeSampleNotSet(totals.notSet)] : []),
    ].join("\n");
  }

  const currency = quotation.total.currency;
  const sections = REPLY_SECTIONS.map((section) => {
    const items = quotation.lineItems.filter((item) => item.serviceType === section.type);
    return { ...section, items, total: sumMoney(items.map((item) => item.price), currency) };
  }).filter((section) => section.items.length > 0);
  // A section's own total only says something when the quote has both.
  const split = sections.length > 1;

  const sectionBlocks = sections.map((section) =>
    [
      WHATSAPP_TEMPLATES.sectionHeading(section.heading),
      ...section.items.map((item, index) =>
        style === "summary"
          ? WHATSAPP_TEMPLATES.summaryLine(index + 1, item.name, availabilityNote(item), describeTestParameters(item))
          : WHATSAPP_TEMPLATES.lineItem(
              index + 1,
              item.name,
              formatCurrency(item.price),
              availabilityNote(item),
              describeTestParameters(item) ?? describePackageContents(item)
            )
      ),
      ...(split ? [WHATSAPP_TEMPLATES.sectionTotal(section.label, formatCurrency(section.total))] : []),
    ].join("\n")
  );

  const total = formatCurrency(quotation.total);
  // Riyadh and Khobar — the Saudi branches, priced in SAR.
  const vatLines = hasKsaVat(currency) ? ["", ...WHATSAPP_TEMPLATES.ksaVat] : [];

  return [
    WHATSAPP_TEMPLATES.intro(quotation.customerName?.trim() || null),
    "",
    sectionBlocks.join("\n\n"),
    "",
    split ? WHATSAPP_TEMPLATES.grandTotal(total) : WHATSAPP_TEMPLATES.total(total),
    ...(quotation.freeHomeCollection ? [WHATSAPP_TEMPLATES.freeHomeCollection] : []),
    ...vatLines,
    "",
    ...(style === "summary" ? [WHATSAPP_TEMPLATES.breakupOffer] : []),
    WHATSAPP_TEMPLATES.outro,
  ].join("\n");
}
