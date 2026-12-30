import { test } from "node:test";
import assert from "node:assert/strict";
import { buildQuoteTable, fastingLabel, missingTestNames, quoteTableHtml, quoteTableText } from "@/lib/whatsapp/quote-table";
import type { ServiceType } from "@/lib/constants/service-types";
import type { Quotation, QuotationLineItem } from "@/types/quotation";

// Made-up tests and prices, never real AVM data.
const line = (id: string, name: string, serviceType: ServiceType, amount: number, currency = "AED"): QuotationLineItem => ({
  kind: "test",
  testId: id,
  code: id.toUpperCase(),
  name,
  price: { amount, currency },
  tatText: "3 days",
  serviceType,
  availability: "available",
});
const quote = (lineItems: QuotationLineItem[], currency = "AED"): Quotation => ({
  locationId: "dub",
  lineItems,
  total: { amount: lineItems.reduce((sum, item) => sum + item.price.amount, 0), currency },
});
const mixed = quote([
  line("o1", "Outsourced <One>", "outsource", 25_000),
  line("a", "Test Alpha", "in_house", 10_000),
  line("b", "Test Beta", "in_house", 7_500),
]);
const fasting = { "test:a": { required: "yes", note: "9–12 hours fasting (water allowed)" }, "test:b": { required: "no", note: "" } } as const;

test("one numbered row per test: IST, then OST, then the missing ones", () => {
  const table = buildQuoteTable(mixed, fasting, ["Unknown Test"]);
  assert.deepEqual(table.rows, [
    ["1", "Test Alpha", "100.00 AED", "", "", "Yes (9–12 hours)", ""],
    ["2", "Test Beta", "75.00 AED", "", "", "No", ""],
    ["3", "", "", "Outsourced <One>", "250.00 AED", "Not set", ""],
    ["4", "", "", "", "", "", "Unknown Test"],
  ]);
  assert.deepEqual(table.totals, ["", "", "TOTAL 175.00 AED", "", "TOTAL 250.00 AED", "", ""]);
  assert.equal(table.grandTotal, "425.00 AED");
  assert.deepEqual(table.notes, []);
});

test("a quote with only IST or only OST tests leaves the other's columns out", () => {
  const only = (type: ServiceType) => buildQuoteTable(quote([line("a", "Test Alpha", type, 10_000)]), fasting, ["Unknown Test"]);
  for (const [type, label, other] of [["in_house", "IST", "OST"], ["outsource", "OST", "IST"]] as const) {
    const table = only(type);
    assert.deepEqual(table.headings, ["TEST NAMES", `${label} TESTS`, "PRICES", "FASTING", "MISSING TESTS", "GRAND TOTAL"]);
    assert.deepEqual(table.rows, [
      ["1", "Test Alpha", "100.00 AED", "Yes (9–12 hours)", ""],
      ["2", "", "", "", "Unknown Test"],
    ]);
    assert.deepEqual(table.totals, ["", "", "TOTAL 100.00 AED", "", ""]);
    assert.ok(!quoteTableHtml(table).includes(other) && !quoteTableText(table).includes(other));
  }
});

test("copied as text: every row has the same columns, with none for missing tests when nothing is missing", () => {
  const lines = quoteTableText(buildQuoteTable(mixed, fasting)).split("\n");
  assert.equal(lines.length, 5);
  assert.doesNotMatch(lines[0], /MISSING/);
  for (const row of lines) assert.equal(row.split("\t").length, 7);
  assert.match(lines[4], /\t425\.00 AED$/);
});

test("copied as a table: names are escaped, the grand total spans every row, no report time", () => {
  const html = quoteTableHtml(buildQuoteTable(mixed, fasting));
  assert.match(html, /Outsourced &lt;One&gt;/);
  assert.match(html, /rowspan="4"/);
  assert.doesNotMatch(html, /3 days/);
});

test("Saudi prices carry the VAT note", () => {
  const table = buildQuoteTable(quote([line("a", "Test Alpha", "in_house", 10_000, "SAR")], "SAR"), {});
  assert.match(table.notes.join(" "), /VAT 15%/);
});

test("fasting wording, and missing names one per line", () => {
  assert.equal(fastingLabel(null), "Not set");
  assert.equal(fastingLabel({ required: "recommended", note: "Morning fasting sample preferred" }), "Preferred");
  assert.deepEqual(missingTestNames(" 1,25 Dihydroxy D \n\nabc\nABC"), ["1,25 Dihydroxy D", "abc"]);
});
