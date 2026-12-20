import type { SearchTestResult } from "@/types/search";

/**
 * A test asked for through its parameters — "MCV, hematocrit, hemoglobin" are
 * all inside the Complete Blood Count — is one test on the read, listing every
 * parameter asked for. That list follows it onto the quote and into the reply
 * ("Includes: ..."), so the customer sees where each item they asked for is.
 * Pure — no database access.
 */

/** The parameters asked for that this test includes, in the order asked. */
export function parametersOf(result: Pick<SearchTestResult, "includedParameter" | "includedParameters">): string[] {
  return result.includedParameters ?? (result.includedParameter ? [result.includedParameter] : []);
}

/** How many of the message's items this result answers: each parameter asked for, or the test itself. */
export function itemsAnswered(result: Pick<SearchTestResult, "includedParameter" | "includedParameters">): number {
  return Math.max(1, parametersOf(result).length);
}

/** `parameters` followed by those in `more` it doesn't have yet. */
export function addParameters(parameters: readonly string[], more: readonly string[]): string[] {
  return [...new Set([...parameters, ...more])];
}

const resultKey = (result: SearchTestResult) => `${result.testId}|${result.serviceType}`;

/**
 * One result per test (and service type), in the order first read: a test
 * read again — through another of its parameters, or by name — keeps its
 * place and gathers every parameter asked for. It counts as read exactly
 * only when every name that led to it was matched exactly.
 */
export function mergeByTest(results: readonly SearchTestResult[]): SearchTestResult[] {
  const merged = new Map<string, SearchTestResult>();
  for (const result of results) {
    const key = resultKey(result);
    const existing = merged.get(key);
    const parameters = existing ? addParameters(parametersOf(existing), parametersOf(result)) : parametersOf(result);
    merged.set(key, {
      ...(existing ?? result),
      includedParameter: existing?.includedParameter ?? result.includedParameter ?? null,
      includedParameters: parameters.length > 0 ? parameters : undefined,
      exact: existing ? existing.exact === true && result.exact === true : result.exact,
    });
  }
  return [...merged.values()];
}

/**
 * The parameters the rule-based reader found for each test, added to the
 * same tests in the AI's reading. Gemini answers with test codes ("MCV,
 * hematocrit, hemoglobin" -> the Complete Blood Count, once), so which
 * parameters were asked for comes from the rule-based reading of the same
 * message. A test only the rule-based reader found isn't added.
 */
export function withReaderParameters<T extends { detected: SearchTestResult[] }>(
  ai: T,
  reader: { detected: readonly SearchTestResult[] } | null
): T {
  if (!reader) return ai;
  const byTest = new Map<string, string[]>();
  for (const result of reader.detected) {
    const parameters = parametersOf(result);
    if (parameters.length > 0) byTest.set(result.testId, addParameters(byTest.get(result.testId) ?? [], parameters));
  }
  if (byTest.size === 0) return ai;

  let changed = false;
  const detected = ai.detected.map((result) => {
    const fromReader = byTest.get(result.testId);
    if (!fromReader) return result;
    // In the message's own order (the reader went through it top to bottom).
    const own = parametersOf(result);
    const parameters = addParameters(fromReader, own);
    if (parameters.length === own.length && parameters.every((name, i) => name === own[i])) return result;
    changed = true;
    return { ...result, includedParameter: result.includedParameter ?? parameters[0], includedParameters: parameters };
  });
  return changed ? { ...ai, detected } : ai;
}
