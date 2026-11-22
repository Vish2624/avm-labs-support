import { test } from "node:test";
import assert from "node:assert/strict";
import { parameterCount, profileSize } from "@/lib/profiles/profile-size";
import { generateWhatsAppResponse } from "@/lib/whatsapp/generate-response";
import type { ProfileSize, ProfileTestSummary } from "@/types/profile";
import type { Quotation } from "@/types/quotation";

// Made-up tests and profiles, never real AVM data.
const params = new Map([
  ["cbc", 21],
  ["lipid", 8],
  ["tsh", 0], // a test with no parameter list counts as 1
]);

test("a profile counts its tests' parameters, at least 1 per test, plus each calculated item once", () => {
  const size = profileSize(
    {
      kind: "profile",
      testIds: ["cbc", "lipid", "tsh", "cbc"],
      subs: [{ calc: ["eGFR", "LDL/HDL"] }, { calc: ["egfr"] }, { calc: [] }],
      testCount: null,
    },
    params
  );
  assert.deepEqual(size, { count: 21 + 8 + 1 + 2, unit: "parameters" });
});

test("a test hidden on the website (not active here) is left out, as the website does", () => {
  assert.deepEqual(profileSize({ kind: "profile", testIds: ["cbc", "gone"], subs: [], testCount: null }, params), {
    count: 21,
    unit: "parameters",
  });
  assert.equal(profileSize({ kind: "profile", testIds: ["gone"], subs: null, testCount: null }, params), null);
});

test("a special profile shows the number of tests the website shows", () => {
  assert.deepEqual(profileSize({ kind: "special", testIds: ["cbc"], subs: [], testCount: 24 }, params), {
    count: 24,
    unit: "tests",
  });
  assert.equal(profileSize({ kind: "special", testIds: [], subs: [], testCount: null }, params), null);
});

test("a test's parameters are counted once each", () => {
  assert.equal(parameterCount(["Hb", "WBC", "Hb", 3]), 2);
  assert.equal(parameterCount(null), 0);
});

const sar = (amount: number) => ({ amount, currency: "SAR" });
const tests = (n: number): ProfileTestSummary[] =>
  Array.from({ length: n }, (_, i) => ({ testId: `t${i}`, code: `T${i}`, officialName: `Test ${i}` }));
const reply = (lineTests: ProfileTestSummary[], size?: ProfileSize | null) => {
  const quotation: Quotation = {
    locationId: "ruh",
    total: sar(19_900),
    lineItems: [
      {
        kind: "package",
        profileId: "p",
        code: "P1",
        name: "Some Profile",
        price: sar(19_900),
        tatText: "24 hrs",
        serviceType: "in_house",
        availability: "available",
        tests: lineTests,
        size,
      },
    ],
  };
  return generateWhatsAppResponse(quotation, "detailed");
};

test("the reply says how many parameters the profile has, as the website does", () => {
  assert.match(reply(tests(33), { count: 66, unit: "parameters" }), /Includes: 66 parameters\n/);
  assert.match(
    reply(tests(2), { count: 29, unit: "parameters" }),
    /Includes: 29 parameters \(Test 0, Test 1\)/
  );
  assert.match(reply(tests(1), { count: 1, unit: "parameters" }), /Includes: 1 parameter \(Test 0\)/);
});

test("a special profile's reply gives its number of tests without a partial list", () => {
  assert.match(reply(tests(2), { count: 24, unit: "tests" }), /Includes: 24 tests\n/);
});

test("a quote saved before sizes were sent still counts its tests", () => {
  assert.match(reply(tests(8)), /Includes: 8 tests\n/);
  assert.doesNotMatch(reply([]), /Includes:/);
});
