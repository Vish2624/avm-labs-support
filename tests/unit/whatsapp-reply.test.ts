import { test } from "node:test";
import assert from "node:assert/strict";
import { generateWhatsAppResponse, sampleTotals, type ReplyStyle } from "@/lib/whatsapp/generate-response";
import type { ServiceType } from "@/lib/constants/service-types";
import type { Quotation, QuotationLineItem, QuotationTestLine } from "@/types/quotation";

// Made-up tests, codes and prices (fils), never real AVM data. A report time of
// "" is a support-only test nobody has set one for.
const aed = (amount: number) => ({ amount, currency: "AED" });
const testLine = (
  code: string,
  name: string,
  tatText: string,
  serviceType: ServiceType = "in_house",
  amount = 10_000
): QuotationLineItem => ({
  kind: "test",
  testId: code.toLowerCase(),
  code,
  name,
  price: aed(amount),
  tatText,
  serviceType,
  availability: "available",
});
const packageLine = (code: string, name: string, tatText: string, serviceType: ServiceType = "in_house"): QuotationLineItem => ({
  kind: "package",
  profileId: code.toLowerCase(),
  code,
  name,
  price: aed(10_000),
  tatText,
  serviceType,
  availability: "available",
  tests: [],
});
const quotation = (...lineItems: QuotationLineItem[]): Quotation => ({
  locationId: "dub",
  lineItems,
  total: aed(lineItems.reduce((sum, item) => sum + item.price.amount, 0)),
});

const STYLES: ReplyStyle[] = ["detailed", "summary", "woe"];
/** Any way a report time could be put: "Reports will be released within", "Report within:", "— report within", "ready in". */
const REPORT_TIME = /report|released|ready in|\bTAT\b|\bhrs\b|\bdays?\b|\bhours?\b/i;

const sameTat = quotation(testLine("ZT1", "Test Alpha", "24 hrs"), testLine("ZT2", "Test Beta", "24 hrs"));
const differentTats = quotation(
  testLine("ZT1", "Test Alpha", "6 hrs"),
  testLine("ZT2", "Test Beta", "3 days", "outsource"),
  packageLine("ZP1", "Profile Gamma", "24 hrs")
);
const someUnknown = quotation(
  testLine("ZT1", "Test Alpha", "24 hrs"),
  testLine("ZS1", "Support Test One", "", "outsource"),
  packageLine("ZP1", "Profile Gamma", "3 days"),
  testLine("ZS2", "Support Test Two", "   ", "outsource")
);
const freeText = quotation(testLine("ZT1", "Test Alpha", "24 hrs"), testLine("ZT2", "Test Beta", "Ask the lab"));
// Outsourced first on the quote, then in-house: the reply still puts IST first.
const mixed = quotation(
  testLine("ZO1", "Outsourced One", "3 days", "outsource", 25_000),
  testLine("ZT1", "Test Alpha", "24 hrs", "in_house", 10_000),
  testLine("ZO2", "Outsourced Two", "", "outsource", 5_050),
  testLine("ZT2", "Test Beta", "6 hrs", "in_house", 7_500)
);

test("the reply never gives a report time, whatever the tests' report times are", () => {
  for (const q of [sameTat, differentTats, someUnknown, freeText, mixed]) {
    for (const style of STYLES) {
      assert.doesNotMatch(generateWhatsAppResponse(q, style), REPORT_TIME);
    }
  }
});

test("detailed: IST then OST, each numbered from 1 with its own total, then the grand total", () => {
  assert.equal(
    generateWhatsAppResponse(mixed, "detailed"),
    [
      "Thank you for waiting.",
      "Here are the details you asked for:",
      "",
      "*IST (In-house tests)*",
      "1. Test Alpha",
      "   Price: 100.00 AED",
      "2. Test Beta",
      "   Price: 75.00 AED",
      "IST total: 175.00 AED",
      "",
      "*OST (Outsourced tests)*",
      "1. Outsourced One",
      "   Price: 250.00 AED",
      "2. Outsourced Two",
      "   Price: 50.50 AED",
      "OST total: 300.50 AED",
      "",
      "*Grand total: 475.50 AED*",
      "",
      "Please let us know if you'd like to proceed with booking.",
    ].join("\n")
  );
});

test("summary: the names by section, each section's total and the grand total, no price per test", () => {
  assert.equal(
    generateWhatsAppResponse({ ...mixed, customerName: "Sara" }, "summary"),
    [
      "Thank you for waiting, Sara.",
      "Here are the details you asked for:",
      "",
      "*IST (In-house tests)*",
      "1. Test Alpha",
      "2. Test Beta",
      "IST total: 175.00 AED",
      "",
      "*OST (Outsourced tests)*",
      "1. Outsourced One",
      "2. Outsourced Two",
      "OST total: 300.50 AED",
      "",
      "*Grand total: 475.50 AED*",
      "",
      "Would you like the price breakup for each test? Just let us know.",
      "Please let us know if you'd like to proceed with booking.",
    ].join("\n")
  );
});

test("only one section on the quote: its heading and the total, no section total or grand total", () => {
  const inHouse = generateWhatsAppResponse(sameTat, "detailed");
  assert.match(inHouse, /^\*IST \(In-house tests\)\*\n1\. Test Alpha\n {3}Price: 100\.00 AED\n2\. Test Beta\n {3}Price: 100\.00 AED\n\n\*Total: 200\.00 AED\*$/m);
  assert.doesNotMatch(inHouse, /OST|IST total|Grand total/);

  const outsourced = generateWhatsAppResponse(
    quotation(testLine("ZO1", "Outsourced One", "", "outsource"), testLine("ZO2", "Outsourced Two", "", "outsource")),
    "summary"
  );
  assert.match(outsourced, /^\*OST \(Outsourced tests\)\*\n1\. Outsourced One\n2\. Outsourced Two\n\n\*Total: 200\.00 AED\*$/m);
  assert.doesNotMatch(outsourced, /IST|OST total|Grand total/);
});

test("a test that isn't available says so on its own line, still with no report time", () => {
  const q = quotation(
    { ...testLine("ZT1", "Test Alpha", "24 hrs"), availability: "temporarily_unavailable" },
    testLine("ZT2", "Test Beta", "24 hrs")
  );
  const detailed = generateWhatsAppResponse(q, "detailed");
  assert.match(detailed, /^1\. Test Alpha\n {3}Price: 100\.00 AED\n {3}Availability: Temporarily Unavailable\n2\. Test Beta$/m);
  assert.doesNotMatch(detailed, REPORT_TIME);
  assert.match(generateWhatsAppResponse(q, "summary"), /^1\. Test Alpha \(Temporarily Unavailable\)\n2\. Test Beta$/m);
});

test("the WOE reply is unchanged: each item's name and code, nothing else", () => {
  assert.equal(
    generateWhatsAppResponse(someUnknown, "woe"),
    "1. Test Alpha — *ZT1*\n2. Support Test One — *ZS1*\n3. Profile Gamma — *ZP1*\n4. Support Test Two — *ZS2*"
  );
  assert.equal(generateWhatsAppResponse(sameTat, "woe"), "1. Test Alpha — *ZT1*\n2. Test Beta — *ZT2*");
});

test("a test asked for through its parameters says which of them it includes, in the detailed and summary replies", () => {
  const bloodCount: QuotationTestLine = {
    ...(testLine("ZBC", "Blood Count Zeta", "24 hrs") as QuotationTestLine),
    includedParameters: ["Param One (P1)", "Param Two", "Param Three"],
  };
  const q = quotation(bloodCount, testLine("ZT1", "Test Alpha", "24 hrs"));
  assert.match(
    generateWhatsAppResponse(q, "detailed"),
    /^1\. Blood Count Zeta\n {3}Includes: Param One \(P1\), Param Two, Param Three\n {3}Price: 100\.00 AED\n2\. Test Alpha\n {3}Price: 100\.00 AED$/m
  );
  assert.match(
    generateWhatsAppResponse(q, "summary"),
    /^1\. Blood Count Zeta\n {3}Includes: Param One \(P1\), Param Two, Param Three\n2\. Test Alpha$/m
  );
  // The team's WOE list stays name and code only.
  assert.equal(generateWhatsAppResponse(q, "woe"), "1. Blood Count Zeta — *ZBC*\n2. Test Alpha — *ZT1*");
});

test('the reply never says "TAT not set"', () => {
  const single = quotation(testLine("ZS1", "Support Test One", ""));
  for (const q of [sameTat, differentTats, someUnknown, freeText, mixed, single]) {
    for (const style of STYLES) {
      assert.doesNotMatch(generateWhatsAppResponse(q, style), /TAT not set|not set/i);
    }
  }
});

test("the WOE list gives each item's sample type when it's known, and nothing in the customer replies", () => {
  const withSample = (line: QuotationLineItem, sampleType: string | null) => ({ ...line, sampleType }) as QuotationLineItem;
  const q = quotation(
    withSample(testLine("ZT1", "Test Alpha", "24 hrs"), "SERUM"),
    withSample(testLine("ZT2", "Test Beta", "24 hrs"), null),
    withSample(testLine("ZT3", "Test Gamma", "24 hrs"), "SERUM + EDTA whole blood")
  );
  assert.equal(
    generateWhatsAppResponse(q, "woe"),
    [
      "1. Test Alpha — *ZT1* — SERUM",
      "2. Test Beta — *ZT2*",
      "3. Test Gamma — *ZT3* — SERUM + EDTA whole blood",
      "",
      "*Total samples: 2 types*",
      "• SERUM — 2 items",
      "• EDTA whole blood — 1 item",
      "• Sample type not set — 1 item",
    ].join("\n")
  );
  for (const style of ["detailed", "summary"] as const) {
    assert.doesNotMatch(generateWhatsAppResponse(q, style), /SERUM|EDTA/);
  }
});

test("the sample totals count each type once per item, whatever its case", () => {
  assert.deepEqual(
    sampleTotals([
      { sampleType: "SERUM + EDTA whole blood + URINE" },
      { sampleType: "serum" },
      { sampleType: "URINE + URINE" },
      { sampleType: null },
      { sampleType: "  " },
    ]),
    {
      samples: [
        { name: "SERUM", count: 2 },
        { name: "EDTA whole blood", count: 1 },
        { name: "URINE", count: 2 },
      ],
      notSet: 2,
    }
  );
  // No sample types at all: no totals, and the WOE list stays as it was.
  assert.deepEqual(sampleTotals([{ sampleType: null }]), { samples: [], notSet: 1 });
});
