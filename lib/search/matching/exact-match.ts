import { namesProfile } from "./names-profile";
import type { CalculatedSearchResult, SearchTestResult } from "@/types/search";
import type { ProfileSearchResult } from "@/types/profile";

/**
 * What the Quote search counts as an exact match — shown first, with the
 * EXACT MATCH tag, and what Enter adds. An exact match never hides the other
 * matches: "vitamin" shows the Vitamin Profile first, then every vitamin test.
 */

/** A profile whose own name matches the search at least this well (0-100) can be an exact match. */
export const EXACT_PROFILE_SCORE = 90;

const compact = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The search names this test exactly: its own code, name or short name, or an alias or parameter typed in full. */
export function isExactTest(query: string, result: Pick<SearchTestResult, "matchType" | "matchedAlias">): boolean {
  return result.matchType === "exact" || (result.matchedAlias !== null && compact(result.matchedAlias) === compact(query));
}

/** The groups (compacted names) a search names exactly, from its calculated matches ("pancreatic profile"). */
export function exactGroupNames(calculated: readonly CalculatedSearchResult[]): Set<string> {
  return new Set(
    calculated.filter((result) => result.exact && result.kind === "group").map((result) => compact(result.officialName))
  );
}

/**
 * The search names this profile exactly: its whole name or code — one word
 * of it isn't ("free" is every free test, not just the Free Thyroid Profile) —
 * or a group inside it named in full (see exactGroupNames()).
 */
export function isExactProfile(
  query: string,
  result: Pick<ProfileSearchResult, "name" | "code" | "nameScore" | "includedGroup">,
  exactGroups: ReadonlySet<string>
): boolean {
  if ((result.nameScore ?? 0) >= EXACT_PROFILE_SCORE && namesProfile(query, result)) return true;
  return Boolean(result.includedGroup) && exactGroups.has(compact(result.includedGroup!));
}

/** What a search names exactly — shown first, with the EXACT MATCH tag. */
export interface ExactMatches {
  tests: SearchTestResult[];
  profiles: ProfileSearchResult[];
  calculated: CalculatedSearchResult[];
}

export const NO_EXACT_MATCHES: ExactMatches = { tests: [], profiles: [], calculated: [] };

/**
 * A search's exact matches, taken out of the groups (one per service type)
 * they were found in so they can be shown first — and every other match,
 * still there in its group. Nothing is hidden.
 */
export function splitExactMatches<Group extends { tests: SearchTestResult[]; profiles: ProfileSearchResult[] }>(
  query: string,
  groups: Group[],
  calculated: CalculatedSearchResult[]
): { exact: ExactMatches; groups: Group[]; calculated: CalculatedSearchResult[] } {
  const exactGroups = exactGroupNames(calculated);
  const testIsExact = (result: SearchTestResult) => isExactTest(query, result);
  const profileIsExact = (result: ProfileSearchResult) => isExactProfile(query, result, exactGroups);
  const exact: ExactMatches = {
    tests: groups.flatMap((group) => group.tests.filter(testIsExact)),
    profiles: groups.flatMap((group) => group.profiles.filter(profileIsExact)),
    calculated: calculated.filter((result) => result.exact),
  };
  if (exact.tests.length + exact.profiles.length + exact.calculated.length === 0) {
    return { exact: NO_EXACT_MATCHES, groups, calculated };
  }
  return {
    exact,
    groups: groups.map((group) => ({
      ...group,
      tests: group.tests.filter((result) => !testIsExact(result)),
      profiles: group.profiles.filter((result) => !profileIsExact(result)),
    })),
    calculated: calculated.filter((result) => !result.exact),
  };
}
