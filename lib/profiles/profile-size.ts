import type { ProfileSize } from "@/types/profile";

/** What the website sends in a profile's details that its size is counted from. */
export interface ProfileSizeSource {
  kind: "profile" | "special" | null;
  testIds: string[];
  /** details.subs: the "What's included" groups, each with its calculated items (eGFR…). */
  subs: unknown;
  /** details.testCount: a special profile's number of tests. */
  testCount: unknown;
}

/**
 * A profile's size, counted exactly as the website counts it
 * (src/logic/02-state.js db() on the website):
 * - a profile: each of its tests' parameters (at least 1 per test), plus each
 *   calculated item once ("66 parameters");
 * - a special profile: the number of tests the website shows ("24 tests").
 * parametersByTest: each active test's parameter count. A test that isn't
 * in it is hidden on the website, which leaves it out of the count too.
 * Null when there is nothing to count.
 */
export function profileSize(source: ProfileSizeSource, parametersByTest: Map<string, number>): ProfileSize | null {
  if (source.kind === "special") {
    const count = Number(source.testCount);
    return Number.isInteger(count) && count > 0 ? { count, unit: "tests" } : null;
  }
  let count = 0;
  for (const id of new Set(source.testIds)) {
    const params = parametersByTest.get(id);
    if (params !== undefined) count += Math.max(params, 1);
  }
  const calc = new Set<string>();
  for (const sub of Array.isArray(source.subs) ? source.subs : []) {
    const names: unknown = sub && typeof sub === "object" ? (sub as { calc?: unknown }).calc : null;
    for (const name of Array.isArray(names) ? names : [])
      if (typeof name === "string" && name.trim()) calc.add(name.toLowerCase());
  }
  count += calc.size;
  return count > 0 ? { count, unit: "parameters" } : null;
}

/** A test's parameter count from its details.parameters, each name once (the website does the same). */
export function parameterCount(parameters: unknown): number {
  return Array.isArray(parameters) ? new Set(parameters.filter((p) => typeof p === "string")).size : 0;
}
