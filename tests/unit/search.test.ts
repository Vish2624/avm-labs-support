import { test } from "node:test";
import assert from "node:assert/strict";
import { matchScore } from "@/lib/search/matching/fuzzy-match";
import { normalizeQuery } from "@/lib/search/matching/normalize-query";
import { queryVariants } from "@/lib/search/matching/query-variants";
import { namesProfile } from "@/lib/search/matching/names-profile";
import { exactGroupNames, isExactProfile, isExactTest, splitExactMatches } from "@/lib/search/matching/exact-match";
import { searchCatalogProfiles, searchCatalogTests, type SearchCatalog } from "@/lib/search/catalog/search-catalog";
import type { CalculatedSearchResult, SearchTestResult } from "@/types/search";
import type { ProfileSearchResult } from "@/types/profile";

// A small illustrative catalog: dummy codes and prices, never real AVM data.
const CATALOG_TESTS: [code: string, name: string, shortName: string | null][] = [
  ["H6", "Hemogram", "CBC"],
  ["VITD", "Vitamin D 25 Hydroxy", null],
  ["B12", "Vitamin B12", null],
  ["TSH", "Thyroid Stimulating Hormone", "TSH"],
  ["TFT", "Thyroid Profile", null],
  ["HBA1C", "Glycated Hemoglobin", "HbA1c"],
  ["FBS", "Glucose Fasting", null],
  ["LFT", "Liver Function Test", null],
  ["KFT", "Kidney Function Test", null],
  ["ALT", "Alanine Aminotransferase", "ALT"],
  ["AST", "Aspartate Aminotransferase", "AST"],
  ["LIPID", "Lipid Profile", null],
  ["FER", "Ferritin", null],
  ["CRP", "C Reactive Protein", "CRP"],
  ["URIC", "Uric Acid", null],
  ["FOL", "Folic Acid", null],
  ["VITK", "Vitamin K", null],
];

function catalog(): SearchCatalog {
  const tests = CATALOG_TESTS.map(([code, officialName, shortName]) => ({ id: code, code, officialName, shortName }));
  const priced: SearchTestResult[] = tests.map((t) => ({
    testId: t.id,
    code: t.code,
    officialName: t.officialName,
    shortName: t.shortName,
    category: null,
    matchType: "fuzzy",
    matchedAlias: null,
    price: { amount: 1000, currency: "AED" },
    tatText: "24 hours",
    availability: "available",
    serviceType: "in_house",
  }));
  return { tests, aliases: [], priced, profiles: [], calculated: [] };
}

const top = (query: string) => searchCatalogTests(query, catalog())[0]?.code ?? null;

test("exact names and codes come first", () => {
  assert.equal(top("tsh"), "TSH");
  assert.equal(top("ferritin"), "FER");
  assert.equal(top("hba1c"), "HBA1C");
  assert.equal(top("hb a1c"), "HBA1C");
});

test("typos still find the test", () => {
  assert.equal(top("feritin"), "FER");
  assert.equal(top("vitmin b12"), "B12");
  assert.equal(top("thyriod profile"), "TFT");
  assert.equal(top("uric acd"), "URIC");
});

test("everyday shorthand finds the catalog name", () => {
  assert.equal(top("cbc"), "H6");
  assert.equal(top("vit d"), "VITD");
  assert.equal(top("vit d3"), "VITD");
  assert.equal(top("a1c"), "HBA1C");
  assert.equal(top("fbs"), "FBS");
  assert.equal(top("fasting sugar"), "FBS");
  assert.equal(top("sgpt"), "ALT");
  assert.equal(top("sgot"), "AST");
  assert.equal(top("lft"), "LFT");
  assert.equal(top("folate"), "FOL");
  assert.equal(top("t3 t4 tsh"), "TFT");
});

test("conversational words around a test name are ignored", () => {
  assert.equal(top("i need vitamin b12 test please"), "B12");
  assert.equal(top("price of ferritin"), "FER");
});

test("a different short identifier is never read as a lookalike", () => {
  // "vitamin k" must not become Vitamin B12 or Vitamin D.
  assert.equal(top("vitamin k"), "VITK");
  assert.ok(matchScore(normalizeQuery("vitamin k"), normalizeQuery("Vitamin B12")) < 0.45);
});

test("nonsense finds nothing", () => {
  assert.equal(top("qwzx"), null);
});

test("query variants keep the original first and stay bounded", () => {
  const variants = queryVariants("I need cbc test");
  assert.equal(variants[0], "i need cbc test");
  assert.ok(variants.includes("hemogram"));
  assert.ok(variants.length <= 8);
});

test("one word finds every test with that word in its name", () => {
  // Dummy names: "free" is each free test, not only the first.
  const tests = [
    ["FT3", "Free Triiodothyronine"],
    ["FT4", "Free Thyroxine"],
    ["FTES", "Free Testosterone"],
    ["FPSA", "Free PSA"],
    ["TES", "Testosterone Total"],
  ].map(([code, officialName]) => ({ id: code, code, officialName, shortName: null }));
  const base = catalog();
  const priced = tests.map((t) => ({ ...base.priced[0], testId: t.id, code: t.code, officialName: t.officialName }));
  const codes = searchCatalogTests("free", { ...base, tests, priced }).map((result) => result.code);
  assert.deepEqual([...codes].sort(), ["FPSA", "FT3", "FT4", "FTES"]);
});

test("a profile is named exactly only by its whole name or code, never by one word of it", () => {
  const free = { name: "Free Thyroid Profile", code: "FTP" };
  assert.equal(namesProfile("free", free), false);
  assert.equal(namesProfile("thyroid", free), false);
  assert.equal(namesProfile("free thyroid", free), true);
  assert.equal(namesProfile("free thyroid profile", free), true);
  assert.equal(namesProfile("ftp", free), true);
  assert.equal(namesProfile("lipid", { name: "Lipid Profile", code: "LIPID" }), true);
  assert.equal(namesProfile("kidney function", { name: "Kidney Function Test", code: "KFT" }), true);
  assert.equal(namesProfile("thyroid", { name: "Total Thyroid Profile", code: "TTP" }), false);
});

// Dummy profiles over the dummy tests above.
const profile = (code: string, name: string, testIds: string[]): ProfileSearchResult => ({
  profileId: code,
  code,
  name,
  description: null,
  tests: testIds.map((id) => ({ testId: id, code: id, officialName: id })),
  price: { amount: 5000, currency: "AED" },
  tatText: "",
  availability: "available",
  serviceType: "in_house",
  includedTest: null,
  nameScore: null,
});

test("an exact match never hides the rest: 'vitamin' is the Vitamin Profile, and every vitamin test still shows", () => {
  const withProfiles = {
    ...catalog(),
    profiles: [profile("VITP", "Vitamin Profile", ["VITD", "B12"]), profile("WELL", "Wellness Check", ["VITD", "TSH"])],
  };
  const group = {
    tests: searchCatalogTests("vitamin", withProfiles),
    profiles: searchCatalogProfiles("vitamin", withProfiles),
  };
  const { exact, groups } = splitExactMatches("vitamin", [group], []);

  assert.deepEqual(exact.profiles.map((result) => result.code), ["VITP"]);
  assert.deepEqual(exact.tests, []);
  // Every vitamin test, and the profile that only contains one, still listed below it.
  assert.deepEqual(groups[0].tests.map((result) => result.code).sort(), ["B12", "VITD", "VITK"]);
  assert.deepEqual(groups[0].profiles.map((result) => result.code), ["WELL"]);
});

test("with no exact match, the groups come back as they were", () => {
  const group = { tests: searchCatalogTests("thyro", catalog()), profiles: [] };
  assert.ok(group.tests.length >= 2);
  const split = splitExactMatches("thyro", [group], []);
  assert.deepEqual(split.exact, { tests: [], profiles: [], calculated: [] });
  assert.equal(split.groups[0], group);
});

test("an exact code comes first and its lookalikes stay: 't3' is T3, with Free T3 below it", () => {
  const thyroid = [
    { id: "T3", code: "T3", officialName: "Total Triiodothyronine", shortName: "T3" },
    { id: "FT3", code: "FT3", officialName: "Free Triiodothyronine", shortName: "Free T3" },
  ];
  const base = catalog();
  const priced = thyroid.map((t) => ({ ...base.priced[0], testId: t.id, code: t.code, officialName: t.officialName }));
  const results = searchCatalogTests("t3", { ...base, tests: thyroid, priced });
  assert.deepEqual(
    results.map((result) => [result.code, isExactTest("t3", result)]),
    [
      ["T3", true],
      ["FT3", false],
    ]
  );
});

test("an alias or parameter is exact only when typed in full", () => {
  const viaParameter = (name: string) => ({ matchType: "alias" as const, matchedAlias: name });
  assert.equal(isExactTest("hemoglobin", viaParameter("Hemoglobin")), true);
  assert.equal(isExactTest("platelet count", viaParameter("Platelet Count")), true);
  assert.equal(isExactTest("mcv", viaParameter("Mean Corpuscular Volume (MCV)")), false);
  assert.equal(isExactTest("hemo", viaParameter("Hemoglobin")), false);
});

test("a group named exactly makes the profiles with it exact", () => {
  const group = { exact: true, kind: "group", officialName: "Pancreas Group" } as CalculatedSearchResult;
  const groups = exactGroupNames([group, { ...group, exact: false, officialName: "Other Group" }]);
  assert.deepEqual([...groups], ["pancreasgroup"]);
  const withGroup = { ...profile("BIG", "Big Checkup", ["AMY"]), includedGroup: "Pancreas Group" };
  assert.equal(isExactProfile("pancreas group", withGroup, groups), true);
  assert.equal(isExactProfile("pancreas group", profile("BIG", "Big Checkup", ["AMY"]), groups), false);
});
