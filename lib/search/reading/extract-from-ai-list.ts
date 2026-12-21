import "server-only";
import { extractTests, type ExtractTestsResult } from "./extract-tests";
import { isPackage } from "../matching/is-package-name";
import { mergeByTest } from "./included-parameters";
import type { ServiceType } from "@/lib/constants/service-types";
import type { SearchTestResult } from "@/types/search";

/** Matched by an exact code/name/alias or a parameter's full name — never a fuzzy guess. */
const readExactly = (result: SearchTestResult) => result.matchType === "exact" || result.exact === true;

/**
 * Prices what a Gemini reader picked (aiListRequestedTests /
 * aiReadImageTests): its catalog codes go through extractTests(), and the
 * items it marked as not listed are reported as not available — unless the
 * rule-based reader recognises one exactly (a code, name, alias or parameter,
 * e.g. "CBP" or "Hemoglobin" for the Complete Blood Count), which is a real
 * match Gemini missed, or reads it as a parameter of a test already on the
 * read ("MCV" beside the Complete Blood Count), which is listed under that
 * test. Fuzzy guesses are never taken otherwise: that is how "vitamin K"
 * would become Potassium (K). Packages are left out; the paste tab shows
 * tests and profiles only.
 */
export async function extractFromAiList(
  aiList: { codes: string; notListed: string[] },
  locationId: string,
  serviceTypes: readonly ServiceType[]
): Promise<ExtractTestsResult> {
  const [fromCodes, ...fromNames] = await Promise.all([
    extractTests(aiList.codes, locationId, serviceTypes),
    ...aiList.notListed.map((name) => extractTests(name, locationId, serviceTypes)),
  ]);

  const readByRules = (i: number) => fromNames[i].detected.length > 0 && fromNames[i].unmatched.length === 0;
  // Named exactly: the test Gemini missed.
  const recognised = aiList.notListed.map((_, i) => readByRules(i) && fromNames[i].detected.every(readExactly));
  const detected = [
    ...fromCodes.detected,
    ...fromNames.flatMap((rules, i) => (recognised[i] ? rules.detected : [])),
  ];
  // Then a parameter of a test already read — "MCV" when the Complete Blood
  // Count is there — is one of the items that test answers, not a miss.
  const readIds = new Set(detected.map((result) => result.testId));
  const stillMissing: string[] = [];
  // A test we have but don't price here ("urine routine" in Khobar) is
  // "not offered here", not "not in our list" — the rule-based reader knows.
  const notOffered = [...fromCodes.notOffered];
  aiList.notListed.forEach((name, i) => {
    if (recognised[i]) return;
    const rules = fromNames[i];
    const covered =
      readByRules(i) && rules.detected.every((result) => Boolean(result.includedParameter) && readIds.has(result.testId));
    if (covered) detected.push(...rules.detected);
    else if (rules.detected.length === 0 && rules.unmatched.length === 0 && rules.notOffered.length > 0) {
      for (const test of rules.notOffered) if (!notOffered.some((known) => known.code === test.code)) notOffered.push(test);
    } else stillMissing.push(name);
  });

  return {
    ...fromCodes,
    notOffered,
    detected: mergeByTest(detected),
    packages: fromCodes.packages.filter(({ result }) => !isPackage(result)),
    unmatched: [...new Set([...fromCodes.unmatched, ...stillMissing])],
  };
}

/**
 * Adds back the tests the rule-based reader found by their exact code or
 * name, or one of their parameters' full names, that Gemini left out — it
 * can skip an item in a long list (pasting a profile's 40 test names once
 * lost Testosterone, silently). Not when a profile in Gemini's reading
 * already has the test.
 */
export function withExactMisses<T extends ExtractTestsResult>(ai: T, rules: ExtractTestsResult): T {
  const have = new Set([
    ...ai.detected.map((result) => result.testId),
    ...ai.packages.flatMap(({ result }) => result.tests.map((test) => test.testId)),
  ]);
  const missed = rules.detected.filter(
    (result) =>
      (result.matchType === "exact" || (result.exact === true && Boolean(result.includedParameter))) &&
      !have.has(result.testId)
  );
  return missed.length === 0 ? ai : { ...ai, detected: [...ai.detected, ...missed] };
}
