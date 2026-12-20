import { formatCurrency } from "@/lib/utils/format-currency";
import { formatTat, hasTat } from "@/lib/utils/format-tat";
import { parseTatHours } from "@/lib/utils/parse-tat-hours";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import { WHATSAPP_TEMPLATES } from "./templates";
import type { Quotation, QuotationLineItem } from "@/types/quotation";

// Past this many component tests, naming them all makes the reply a wall
// of text — the count alone is enough, and the agent can list them on request.
const MAX_NAMED_PACKAGE_TESTS = 6;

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

/** The shortest report time promised to a customer, however fast the test itself is. */
const MIN_CUSTOMER_TAT_HOURS = 12;

/**
 * A TAT as the customer is told it: never under 12 hrs, up to 24 in hours,
 * beyond that in whole days ("4 hrs" -> "12 hrs", "48 hrs" -> "2 days",
 * "72 hrs" -> "3 days"). Text that can't be read as a duration is passed
 * through as stored rather than guessed at.
 */
export function customerTat(tatText: string): string {
  const hours = parseTatHours(tatText);
  if (hours === null) return formatTat(tatText);
  if (hours <= 24) return `${Math.max(hours, MIN_CUSTOMER_TAT_HOURS)} hrs`;
  const days = Math.ceil(hours / 24);
  return `${days} day${days === 1 ? "" : "s"}`;
}

/** Saudi prices (SAR — Riyadh, Khobar) carry the 15% VAT note for non-citizens. */
export function hasKsaVat(currency: string): boolean {
  return currency === "SAR";
}

/**
 * - detailed: every test with its own price, then the total
 * - summary: the test names and one overall price, offering the breakup on request
 * - woe: for the team, never the customer — each item's name and code, nothing else
 */
export type ReplyStyle = "detailed" | "summary" | "woe";

/**
 * Format a quotation's verified DB fields into a copy-ready WhatsApp
 * message. Every value comes from the quotation's line items — themselves
 * built only from searchTests()/findMatchingProfiles() results — so nothing
 * here is generated or guessed.
 */
export function generateWhatsAppResponse(quotation: Quotation, style: ReplyStyle = "detailed"): string {
  if (quotation.lineItems.length === 0) {
    return WHATSAPP_TEMPLATES.empty;
  }

  if (style === "woe") {
    return quotation.lineItems.map((item, index) => WHATSAPP_TEMPLATES.woeLine(index + 1, item.name, item.code)).join("\n");
  }

  // An item with no TAT (a support-only test nobody has set one for) takes
  // no part in this and is never shown one. With such an item on the quote
  // there's no shared line either — the slowest report time isn't known —
  // only a per-line TAT on the items that have one.
  const allTimed = quotation.lineItems.every((item) => hasTat(item.tatText));
  const tatTexts = quotation.lineItems.map((item) => formatTat(item.tatText));
  const uniqueTats = Array.from(new Set(tatTexts));

  // Repeating an identical TAT on every line is just noise, and when TATs
  // differ, the customer only needs the slowest one — the whole quotation
  // isn't ready until that test is. Fall back to a per-line TAT only when
  // values differ AND can't be confidently compared (unrecognized
  // free-text format): we never guess at an ordering we can't support.
  let sharedTat: string | null = null;
  if (allTimed && uniqueTats.length === 1) {
    sharedTat = customerTat(uniqueTats[0]);
  } else if (allTimed) {
    const parsedHours = tatTexts.map(parseTatHours);
    if (parsedHours.every((hours): hours is number => hours !== null)) {
      const slowestIndex = parsedHours.indexOf(Math.max(...parsedHours));
      sharedTat = customerTat(tatTexts[slowestIndex]);
    }
  }
  /** An item's own TAT on its line: only without a shared one, and only when it has one. */
  const lineTat = (item: QuotationLineItem) => (sharedTat || !hasTat(item.tatText) ? null : customerTat(item.tatText));

  const homeCollectionLines = quotation.freeHomeCollection ? [WHATSAPP_TEMPLATES.freeHomeCollection] : [];
  // Riyadh and Khobar — the Saudi branches, priced in SAR.
  const vatLines = hasKsaVat(quotation.total.currency) ? ["", ...WHATSAPP_TEMPLATES.ksaVat] : [];

  if (style === "summary") {
    // Names only; a TAT that can't be summarized (differing free-text
    // formats, or one unknown) goes next to each name that has one rather
    // than being guessed at.
    const names = quotation.lineItems.map((item, index) => {
      const tat = lineTat(item);
      return WHATSAPP_TEMPLATES.summaryLine(
        index + 1,
        tat ? `${item.name} — report within ${tat}` : item.name,
        item.availability === "available" ? null : AVAILABILITY_LABELS[item.availability]
      );
    });
    return [
      WHATSAPP_TEMPLATES.intro(quotation.customerName?.trim() || null),
      "",
      ...names,
      "",
      ...(sharedTat ? [WHATSAPP_TEMPLATES.tat(sharedTat)] : []),
      WHATSAPP_TEMPLATES.total(formatCurrency(quotation.total)),
      ...homeCollectionLines,
      ...vatLines,
      "",
      WHATSAPP_TEMPLATES.breakupOffer,
      WHATSAPP_TEMPLATES.outro,
    ].join("\n");
  }

  const lines = quotation.lineItems.map((item, index) =>
    WHATSAPP_TEMPLATES.lineItem(
      index + 1,
      item.name,
      formatCurrency(item.price),
      lineTat(item),
      // "Available" is the unremarkable default — only worth telling the
      // customer when a test isn't.
      item.availability === "available" ? null : AVAILABILITY_LABELS[item.availability],
      describePackageContents(item)
    )
  );

  return [
    WHATSAPP_TEMPLATES.intro(quotation.customerName?.trim() || null),
    "",
    ...lines,
    "",
    ...(sharedTat ? [WHATSAPP_TEMPLATES.tat(sharedTat), ""] : []),
    WHATSAPP_TEMPLATES.total(formatCurrency(quotation.total)),
    ...homeCollectionLines,
    ...vatLines,
    "",
    WHATSAPP_TEMPLATES.outro,
  ].join("\n");
}
