import { test } from "node:test";
import assert from "node:assert/strict";
import { generateWhatsAppResponse, type ReplyStyle } from "@/lib/whatsapp/generate-response";
import type { Quotation, QuotationLineItem } from "@/types/quotation";

// Made-up tests, codes and prices (fils), never real AVM data. A report time of
// "" is a support-only test nobody has set one for.
const aed = (amount: number) => ({ amount, currency: "AED" });
const testLine = (code: string, name: string, tatText: string): QuotationLineItem => ({
  kind: "test",
  testId: code.toLowerCase(),
  code,
  name,
  price: aed(10_000),
  tatText,
  serviceType: "in_house",
  availability: "available",
});
const packageLine = (code: string, name: string, tatText: string): QuotationLineItem => ({
  kind: "package",
  profileId: code.toLowerCase(),
  code,
  name,
  price: aed(10_000),
  tatText,
  serviceType: "in_house",
  availability: "available",
  tests: [],
});
const quotation = (...lineItems: QuotationLineItem[]): Quotation => ({
  locationId: "dub",
  lineItems,
  total: aed(10_000 * lineItems.length),
});

const STYLES: ReplyStyle[] = ["detailed", "summary", "woe"];
const SHARED_LINE = /Reports will be released within/;
const PER_LINE = /report within/i;

/** One item's lines in a detailed reply: "2. Name" and the indented lines under it. */
function detailedLines(reply: string, name: string): string[] {
  const lines = reply.split("\n");
  const start = lines.findIndex((line) => /^\d+\. /.test(line) && line.replace(/^\d+\. /, "") === name);
  assert.notEqual(start, -1, `no line for ${name}`);
  const block = [lines[start]];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith("   ")) break;
    block.push(line);
  }
  return block;
}

const sameTat = quotation(testLine("ZT1", "Test Alpha", "24 hrs"), testLine("ZT2", "Test Beta", "24 hrs"));
const differentTats = quotation(
  testLine("ZT1", "Test Alpha", "6 hrs"),
  testLine("ZT2", "Test Beta", "3 days"),
  packageLine("ZP1", "Profile Gamma", "24 hrs")
);
const someUnknown = quotation(
  testLine("ZT1", "Test Alpha", "24 hrs"),
  testLine("ZS1", "Support Test One", ""),
  packageLine("ZP1", "Profile Gamma", "3 days"),
  testLine("ZS2", "Support Test Two", "   ")
);
const noneKnown = quotation(testLine("ZS1", "Support Test One", ""), packageLine("ZP1", "Profile Gamma", ""));

test("every item with the same report time: one shared line, none per item", () => {
  const detailed = generateWhatsAppResponse(sameTat, "detailed");
  assert.match(detailed, /^Reports will be released within 24 hrs\.$/m);
  assert.doesNotMatch(detailed, PER_LINE);

  const summary = generateWhatsAppResponse(sameTat, "summary");
  assert.match(summary, /^Reports will be released within 24 hrs\.$/m);
  assert.match(summary, /^1\. Test Alpha\n2\. Test Beta$/m);
  assert.doesNotMatch(summary, PER_LINE);
});

test("every item has a report time but they differ: the slowest is the shared line", () => {
  for (const style of ["detailed", "summary"] as const) {
    const reply = generateWhatsAppResponse(differentTats, style);
    assert.match(reply, /^Reports will be released within 3 days\.$/m);
    assert.equal(reply.match(/released within/g)?.length, 1);
    assert.doesNotMatch(reply, PER_LINE);
  }
});

test("report times that can't be compared still go on each line, as before", () => {
  const reply = generateWhatsAppResponse(
    quotation(testLine("ZT1", "Test Alpha", "24 hrs"), testLine("ZT2", "Test Beta", "Ask the lab")),
    "detailed"
  );
  assert.doesNotMatch(reply, SHARED_LINE);
  assert.ok(detailedLines(reply, "Test Alpha").includes("   Report within: 24 hrs"));
  assert.ok(detailedLines(reply, "Test Beta").includes("   Report within: Ask the lab"));
});

test("some items without a report time: no shared line, a report time only on the items that have one", () => {
  const detailed = generateWhatsAppResponse(someUnknown, "detailed");
  assert.doesNotMatch(detailed, SHARED_LINE);
  assert.deepEqual(detailedLines(detailed, "Test Alpha"), [
    "1. Test Alpha",
    "   Price: 100.00 AED",
    "   Report within: 24 hrs",
  ]);
  assert.deepEqual(detailedLines(detailed, "Support Test One"), ["2. Support Test One", "   Price: 100.00 AED"]);
  assert.deepEqual(detailedLines(detailed, "Profile Gamma"), [
    "3. Profile Gamma",
    "   Price: 100.00 AED",
    "   Report within: 3 days",
  ]);
  assert.deepEqual(detailedLines(detailed, "Support Test Two"), ["4. Support Test Two", "   Price: 100.00 AED"]);

  const summary = generateWhatsAppResponse(someUnknown, "summary");
  assert.doesNotMatch(summary, SHARED_LINE);
  assert.match(
    summary,
    /^1\. Test Alpha — report within 24 hrs\n2\. Support Test One\n3\. Profile Gamma — report within 3 days\n4\. Support Test Two$/m
  );
});

test("one known report time next to an unknown one isn't promised for the whole quote", () => {
  const q = quotation(testLine("ZT1", "Test Alpha", "24 hrs"), testLine("ZS1", "Support Test One", ""));
  const detailed = generateWhatsAppResponse(q, "detailed");
  assert.doesNotMatch(detailed, SHARED_LINE);
  assert.ok(detailedLines(detailed, "Test Alpha").includes("   Report within: 24 hrs"));
  assert.doesNotMatch(detailedLines(detailed, "Support Test One").join("\n"), PER_LINE);
  assert.match(generateWhatsAppResponse(q, "summary"), /^1\. Test Alpha — report within 24 hrs\n2\. Support Test One$/m);
});

test("no item with a report time: no report time in the reply at all", () => {
  for (const style of ["detailed", "summary"] as const) {
    const reply = generateWhatsAppResponse(noneKnown, style);
    assert.doesNotMatch(reply, SHARED_LINE);
    assert.doesNotMatch(reply, PER_LINE);
  }
  assert.deepEqual(detailedLines(generateWhatsAppResponse(noneKnown, "detailed"), "Support Test One"), [
    "1. Support Test One",
    "   Price: 100.00 AED",
  ]);
  assert.match(generateWhatsAppResponse(noneKnown, "summary"), /^1\. Support Test One\n2\. Profile Gamma$/m);
});

test("the WOE reply is unchanged: each item's name and code, nothing else", () => {
  assert.equal(
    generateWhatsAppResponse(someUnknown, "woe"),
    "1. Test Alpha — *ZT1*\n2. Support Test One — *ZS1*\n3. Profile Gamma — *ZP1*\n4. Support Test Two — *ZS2*"
  );
  assert.equal(generateWhatsAppResponse(sameTat, "woe"), "1. Test Alpha — *ZT1*\n2. Test Beta — *ZT2*");
});

test('the reply never says "TAT not set"', () => {
  const single = quotation(testLine("ZS1", "Support Test One", ""));
  for (const q of [sameTat, differentTats, someUnknown, noneKnown, single]) {
    for (const style of STYLES) {
      assert.doesNotMatch(generateWhatsAppResponse(q, style), /TAT not set|not set/i);
    }
  }
});
