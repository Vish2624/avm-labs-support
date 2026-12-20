import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mapMasterHeaders,
  masterHeaderKey,
  parseMasterRows,
  roundPrice,
  splitOtherNames,
  type MasterSheetRow,
} from "@/lib/imports/support-tests/master-sheet";

// Made-up tests, codes and prices — never real AVM data.
type Cells = MasterSheetRow["cells"];

const BASE: Cells = {
  code: "ZQ1",
  name: "Alpha Marker",
  kind: "Test",
  otherNames: null,
  inKsa: "Yes",
  inDubai: "Yes",
  inBahrain: "Yes",
  priceKsa: 40,
  priceDubai: 39.5,
  priceBahrain: 4.05,
  typeKsa: "OST",
  typeDubai: "OST",
  typeBahrain: "OST",
};
// Currency decimals as the planner passes them: SAR and AED 2, BHD 3.
const DIGITS = { DUB: 2, RUH: 2, KHO: 2, BAH: 3 };

/** Rows 2, 3, … of a sheet: BASE with each row's changes. */
const sheet = (...rows: Cells[]): MasterSheetRow[] =>
  rows.map((cells, index) => ({ row: index + 2, cells: { ...BASE, ...cells } }));
const parse = (...rows: Cells[]) => parseMasterRows(sheet(...rows), { fractionDigits: DIGITS });
const messages = (issues: { message: string }[]) => issues.map((issue) => issue.message);

test("headers match ignoring case, spaces and anything in brackets", () => {
  assert.equal(masterHeaderKey("KSA Price (SAR)"), "ksaprice");
  const { columns, missing } = mapMasterHeaders([
    "test code",
    "TEST NAME",
    "Aliases",
    "Test/Profile",
    "In KSA",
    "in dubai",
    " In  Bahrain ",
    "KSA Price (SAR)",
    "Dubai Price (AED)",
    "Bahrain Price [BHD]",
    "KSA Type",
    "Dubai Type",
    "BahrainType",
  ]);
  assert.deepEqual(missing, []);
  assert.equal(columns.code, 0);
  assert.equal(columns.otherNames, 2);
  assert.equal(columns.kind, 3);
  assert.equal(columns.inBahrain, 6);
  assert.equal(columns.priceKsa, 7);
  assert.equal(columns.priceBahrain, 9);
  assert.equal(columns.typeBahrain, 12);
  assert.equal(mapMasterHeaders(["Test Code", "Test Name Alias"]).columns.otherNames, 1);
});

test("missing required columns are named; the alias and Test / Profile columns are optional", () => {
  const { missing } = mapMasterHeaders(["Test Code", "Test Name", "In KSA", "KSA Price (SAR)", "KSA Type", null, ""]);
  assert.deepEqual(missing, ["In Dubai", "In Bahrain", "Dubai Price", "Bahrain Price", "Dubai Type", "Bahrain Type"]);
});

test("KSA prices go to Riyadh and Khobar, Dubai's to DUB, Bahrain's to BAH", () => {
  const { items, errors, warnings } = parse({});
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.deepEqual(items[0].prices, [
    { locationCode: "DUB", price: 39.5, serviceType: "outsource" },
    { locationCode: "RUH", price: 40, serviceType: "outsource" },
    { locationCode: "KHO", price: 40, serviceType: "outsource" },
    { locationCode: "BAH", price: 4.05, serviceType: "outsource" },
  ]);
});

test("IST is in-house and OST outsourced, set per country", () => {
  const { items, warnings } = parse({ typeKsa: "IST", typeDubai: "ost", typeBahrain: " Ist " });
  assert.deepEqual(warnings, []);
  assert.deepEqual(
    items[0].prices.map((price) => [price.locationCode, price.serviceType]),
    [
      ["DUB", "outsource"],
      ["RUH", "in_house"],
      ["KHO", "in_house"],
      ["BAH", "in_house"],
    ]
  );
});

test("a price without IST/OST is imported as OST, with a warning", () => {
  const { items, warnings } = parse({ code: "ZQ2", typeBahrain: null, typeDubai: "NA", typeKsa: "IST" });
  const types = Object.fromEntries(items[0].prices.map((price) => [price.locationCode, price.serviceType]));
  assert.deepEqual(types, { DUB: "outsource", RUH: "in_house", KHO: "in_house", BAH: "outsource" });
  assert.deepEqual(warnings, [
    { row: 2, code: "ZQ2", message: "Dubai has a price but no IST/OST — imported as OST; check it" },
    { row: 2, code: "ZQ2", message: "Bahrain has a price but no IST/OST — imported as OST; check it" },
  ]);
});

test("In = No (or NA, or blank) leaves the country out; a price or type there is only a warning", () => {
  const quiet = parse({ inDubai: "No", priceDubai: "NA", typeDubai: "NA" }, { code: "ZQ3", inKsa: "na", priceKsa: "N/A", typeKsa: null });
  assert.deepEqual(quiet.warnings, []);
  assert.deepEqual(quiet.items[0].prices.map((price) => price.locationCode), ["RUH", "KHO", "BAH"]);
  assert.deepEqual(quiet.items[1].prices.map((price) => price.locationCode), ["DUB", "BAH"]);

  const noisy = parse({ inDubai: "no", priceDubai: 12, typeDubai: "OST" }, { code: "ZQ4", inBahrain: null, typeBahrain: "NA" });
  assert.deepEqual(noisy.items[0].prices.map((price) => price.locationCode), ["RUH", "KHO", "BAH"]);
  assert.deepEqual(noisy.items[1].prices.map((price) => price.locationCode), ["DUB", "RUH", "KHO"]);
  assert.deepEqual(messages(noisy.warnings), [
    "Dubai has a price and a type but In Dubai is No — not imported there; check it",
    "Bahrain has a price but In Bahrain is blank — not imported there; check it",
  ]);
});

test("In = Yes without a usable price leaves the country out, with a warning", () => {
  const { items, warnings } = parse({ priceKsa: "NA", priceDubai: "abc", priceBahrain: 0 });
  assert.equal(items.length, 0);
  assert.deepEqual(messages(warnings), [
    "KSA is marked Yes but has no price — not imported there",
    'Dubai price "abc" isn\'t a number above 0 — not imported there',
    "Bahrain is marked Yes but has no price — not imported there",
  ]);
});

test("a row offered nowhere is an error, and skipped", () => {
  const { items, errors } = parse({ code: "ZQ5", inKsa: "No", inDubai: "No", inBahrain: "No" });
  assert.equal(items.length, 0);
  assert.deepEqual(errors, [
    { row: 2, code: "ZQ5", message: "Not offered anywhere: no country has In = Yes with a price — row skipped" },
  ]);
});

test("numeric text prices are read like numbers", () => {
  const { items, warnings } = parse({ priceKsa: " 1,250.50 ", priceDubai: "99.9 AED", priceBahrain: "4.125" });
  assert.deepEqual(warnings, []);
  assert.deepEqual(
    items[0].prices.map((price) => [price.locationCode, price.price]),
    [
      ["DUB", 99.9],
      ["RUH", 1250.5],
      ["KHO", 1250.5],
      ["BAH", 4.125],
    ]
  );
});

test("Bahrain keeps 3 decimals; SAR and AED are rounded to 2 the way the database rounds", () => {
  const rounded = parse({ priceBahrain: 7.825, priceKsa: 12.345, priceDubai: 20.1 });
  const prices = Object.fromEntries(rounded.items[0].prices.map((price) => [price.locationCode, price.price]));
  assert.deepEqual(prices, { DUB: 20.1, RUH: 12.35, KHO: 12.35, BAH: 7.825 });

  // Without currency decimals the file's own decimals are kept.
  const kept = parseMasterRows(sheet({ priceBahrain: 7.825, priceKsa: 12.345 }));
  const keptPrices = Object.fromEntries(kept.items[0].prices.map((price) => [price.locationCode, price.price]));
  assert.deepEqual(keptPrices, { DUB: 39.5, RUH: 12.345, KHO: 12.345, BAH: 7.825 });
});

test("roundPrice rounds in decimal, not binary, terms", () => {
  assert.equal(roundPrice(1.005, 2), 1.01);
  assert.equal(roundPrice(16.6785, 3), 16.679);
  assert.equal(roundPrice(78.10000000000001, 6), 78.1);
  assert.equal(roundPrice(40, 2), 40);
});

test("the alias cell: names before |, a description after it", () => {
  const { items } = parse(
    { otherNames: "Alpha Test, AM-1; Marker A\nAlpha Check | Includes 3: One, Two, Three | and more" },
    { code: "ZQ6", name: "Beta Marker", otherNames: "Beta Test" },
    { code: "ZQ7", name: "Gamma Marker", otherNames: "Gamma Test |  " }
  );
  assert.deepEqual(items[0].otherNames, ["Alpha Test", "AM-1", "Marker A", "Alpha Check"]);
  assert.equal(items[0].description, "Includes 3: One, Two, Three | and more");
  assert.equal(items[1].description, null);
  assert.deepEqual(items[2].otherNames, ["Gamma Test"]);
  assert.equal(items[2].description, null);
});

test("commas inside brackets or between two digits don't split a name", () => {
  const { items } = parse(
    { otherNames: "Epsilon Panel (Toxic, Trace), Epsilon" },
    { code: "ZQ13", name: "Omega Marker", otherNames: "2,4-Omega, 2,4(OH)Omega, Omega 10, Omega 20,Omega-X;Omega Y" },
    { code: "ZQ14", name: "Sigma Marker", otherNames: "Sigma (open, Sigma Two" }
  );
  assert.deepEqual(items[0].otherNames, ["Epsilon Panel (Toxic, Trace)", "Epsilon"]);
  assert.deepEqual(items[1].otherNames, ["2,4-Omega", "2,4(OH)Omega", "Omega 10", "Omega 20", "Omega-X", "Omega Y"]);
  // Unbalanced brackets: every separator splits.
  assert.deepEqual(items[2].otherNames, ["Sigma (open", "Sigma Two"]);
});

test("imported other names survive the add/edit form: joined with ', ' they split back unchanged", () => {
  // The form shows a test's other names joined with ", " and splits the box with splitOtherNames() on save.
  const { items } = parse({
    otherNames: "2,4-Omega, 2,4(OH)Omega, Epsilon Panel (Toxic, Trace), Omega 10, Beta 2; Gamma\nDelta",
  });
  const names = items[0].otherNames;
  assert.deepEqual(names, ["2,4-Omega", "2,4(OH)Omega", "Epsilon Panel (Toxic, Trace)", "Omega 10", "Beta 2", "Gamma", "Delta"]);
  assert.deepEqual(
    splitOtherNames(names.join(", ")).map((part) => part.trim()),
    names
  );
});

test('reviewer notes like "(please confirm)" are removed from a name, with a warning naming the row', () => {
  const { items, warnings } = parse(
    {},
    {
      code: "ZQ8",
      otherNames:
        "Kappa Bits A B C (please confirm), Kappa Thing (To Confirm), Kappa (Confirmatory), (TBC), " +
        "Kappa 2(OH) (confirmed by LC-MS), (No real name - please check)",
    }
  );
  assert.deepEqual(items[1].otherNames, [
    "Kappa Bits A B C",
    "Kappa Thing",
    "Kappa (Confirmatory)",
    "Kappa 2(OH) (confirmed by LC-MS)",
  ]);
  assert.deepEqual(warnings, [
    {
      row: 3,
      code: "ZQ8",
      message: 'Removed the reviewer note from "Kappa Bits A B C (please confirm)" — read as "Kappa Bits A B C"; check it',
    },
    {
      row: 3,
      code: "ZQ8",
      message: 'Removed the reviewer note from "Kappa Thing (To Confirm)" — read as "Kappa Thing"; check it',
    },
    { row: 3, code: "ZQ8", message: 'Removed the reviewer note from "(TBC)" — nothing else is left, so it\'s left out' },
    {
      row: 3,
      code: "ZQ8",
      message: 'Removed the reviewer note from "(No real name - please check)" — nothing else is left, so it\'s left out',
    },
  ]);
});

test("a reviewer note in the test name or the description is removed too, with a warning", () => {
  const { items, warnings } = parse({
    code: "ZQ12",
    name: "Lambda Marker (to be confirmed)",
    otherNames: "Lambda | Includes 2: One, Two (please confirm)",
  });
  assert.equal(items[0].name, "Lambda Marker");
  assert.equal(items[0].description, "Includes 2: One, Two");
  assert.deepEqual(messages(warnings), [
    'Removed the reviewer note from the test name "Lambda Marker (to be confirmed)" — read as "Lambda Marker"; check it',
    "Removed a reviewer note from the description (after |); check it",
  ]);
});

test("other names are de-duplicated, and the test's own code and name dropped", () => {
  const { items } = parse({
    code: "ZQ9",
    name: "Delta Level",
    otherNames: "zq9, Delta level, Delta-Level Test, delta level test, DLT, dlt, , ;",
  });
  assert.deepEqual(items[0].otherNames, ["Delta-Level Test", "DLT"]);
});

test('"Profile" rows are profiles; anything else is a test', () => {
  const { items } = parse({ code: "ZP1", kind: " PROFILE " }, { code: "ZT1", kind: "Test" }, { code: "ZT2", kind: null });
  assert.deepEqual(
    items.map((item) => [item.code, item.kind, item.category]),
    [
      ["ZP1", "profile", "Profile"],
      ["ZT1", "test", null],
      ["ZT2", "test", null],
    ]
  );
});

test("a code already used on an earlier row (in any case) skips the later row", () => {
  const { items, errors } = parse({ code: "ZQ10" }, { code: "zq10", name: "Other Marker" });
  assert.deepEqual(items.map((item) => item.row), [2]);
  assert.deepEqual(errors, [{ row: 3, code: "zq10", message: "Test Code zq10 is already on row 2 — row skipped" }]);
});

test("a row without a code or a name is skipped", () => {
  const { items, errors } = parse({ code: null }, { code: "ZQ11", name: "  " }, { code: " ", name: null });
  assert.equal(items.length, 0);
  assert.deepEqual(errors, [
    { row: 2, code: null, message: "No Test Code — row skipped" },
    { row: 3, code: "ZQ11", message: "No Test Name — row skipped" },
    { row: 4, code: null, message: "No Test Code or Test Name — row skipped" },
  ]);
});

test("blank rows are skipped and not counted", () => {
  const result = parseMasterRows([
    { row: 2, cells: {} },
    { row: 3, cells: { code: " ", name: null, otherNames: "", priceKsa: null } },
    { row: 4, cells: { ...BASE } },
  ]);
  assert.equal(result.rowCount, 1);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.items.map((item) => item.row), [4]);
});
