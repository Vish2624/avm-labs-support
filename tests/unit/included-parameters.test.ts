import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addParameters,
  itemsAnswered,
  mergeByTest,
  parametersOf,
  withReaderParameters,
} from "@/lib/search/reading/included-parameters";
import type { SearchTestResult } from "@/types/search";

// Made-up tests and parameters, never real AVM data.
const result = (testId: string, fields: Partial<SearchTestResult> = {}): SearchTestResult => ({
  testId,
  code: testId.toUpperCase(),
  officialName: `Test ${testId}`,
  shortName: null,
  category: null,
  matchType: "exact",
  matchedAlias: null,
  includedParameter: null,
  exact: true,
  price: { amount: 1000, currency: "AED" },
  tatText: "",
  availability: "available",
  serviceType: "in_house",
  ...fields,
});
const viaParameter = (testId: string, parameter: string, exact = true) =>
  result(testId, { matchType: "alias", matchedAlias: parameter, includedParameter: parameter, exact });

test("a test read through several of its parameters is one test listing them all, in the order asked", () => {
  const merged = mergeByTest([
    viaParameter("bc", "Param Volume (PV)", false),
    viaParameter("bc", "Param Crit"),
    result("tx"),
    viaParameter("bc", "Param Globin"),
    viaParameter("bc", "Param Crit"),
  ]);
  assert.deepEqual(
    merged.map((r) => [r.testId, r.includedParameters ?? null]),
    [
      ["bc", ["Param Volume (PV)", "Param Crit", "Param Globin"]],
      ["tx", null],
    ]
  );
  // The first parameter is still what the card leads with; one loose match means it wasn't read exactly.
  assert.equal(merged[0].includedParameter, "Param Volume (PV)");
  assert.equal(merged[0].exact, false);
  assert.equal(merged[1].exact, true);
});

test("a test named outright and through a parameter lists the parameter", () => {
  const [merged] = mergeByTest([result("bc"), viaParameter("bc", "Param Crit")]);
  assert.equal(merged.matchType, "exact");
  assert.deepEqual(merged.includedParameters, ["Param Crit"]);
  assert.equal(merged.exact, true);
});

test("the same test under two service types stays two results", () => {
  const merged = mergeByTest([result("bc"), result("bc", { serviceType: "outsource" })]);
  assert.equal(merged.length, 2);
});

test("each parameter asked for counts as an item answered", () => {
  assert.equal(itemsAnswered(result("tx")), 1);
  assert.equal(itemsAnswered(viaParameter("bc", "Param Crit")), 1);
  assert.equal(itemsAnswered({ includedParameter: "A", includedParameters: ["A", "B", "C"] }), 3);
  assert.deepEqual(parametersOf({ includedParameter: "A" }), ["A"]);
  assert.deepEqual(addParameters(["A", "B"], ["B", "C"]), ["A", "B", "C"]);
});

test("the AI's tests get the parameters the rule-based reader found for them, and only for them", () => {
  const ai = { detected: [result("bc"), result("tx")], unmatched: [] as string[] };
  const reader = {
    detected: mergeByTest([
      viaParameter("bc", "Param Volume (PV)", false),
      viaParameter("bc", "Param Crit"),
      viaParameter("uq", "Urine Param"),
    ]),
  };
  const merged = withReaderParameters(ai, reader);
  assert.deepEqual(merged.detected[0].includedParameters, ["Param Volume (PV)", "Param Crit"]);
  assert.equal(merged.detected[0].includedParameter, "Param Volume (PV)");
  assert.equal(merged.detected[1], ai.detected[1]);
  // A test only the rule-based reader found isn't added.
  assert.deepEqual(
    merged.detected.map((r) => r.testId),
    ["bc", "tx"]
  );
  // Nothing to add: the same object back.
  assert.equal(withReaderParameters(ai, { detected: [result("bc")] }), ai);
  assert.equal(withReaderParameters(ai, null), ai);
});

test("the parameters follow the message's order, however the AI's reading ordered them", () => {
  const ai = { detected: mergeByTest([viaParameter("bc", "Param Globin"), viaParameter("bc", "Param Volume (PV)")]) };
  const reader = { detected: mergeByTest([viaParameter("bc", "Param Volume (PV)"), viaParameter("bc", "Param Globin")]) };
  assert.deepEqual(withReaderParameters(ai, reader).detected[0].includedParameters, ["Param Volume (PV)", "Param Globin"]);
  // Already in that order: unchanged.
  assert.equal(withReaderParameters(reader, reader), reader);
});
