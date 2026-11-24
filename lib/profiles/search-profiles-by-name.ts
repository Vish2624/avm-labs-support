import "server-only";
import { listActiveProfilesWithTests } from "@/lib/database/profiles";
import { getProfilePricing } from "./profile-pricing";
import { hydrateProfileTests } from "./hydrate-profile-tests";
import { dedupeProfilesByName } from "./dedupe-profiles";
import { normalizeQuery } from "@/lib/search/matching/normalize-query";
import { matchScore } from "@/lib/search/matching/fuzzy-match";
import { FUZZY_THRESHOLD, buildSearchCandidates } from "@/lib/search/matching/build-search-candidates";
import { rankResults } from "@/lib/search/matching/rank-results";
import { listActiveTests } from "@/lib/database/tests";
import { listActiveAliases } from "@/lib/database/aliases";
import { loadWebsiteSearchExtras } from "@/lib/database/website-catalog";
import { queryVariants, VARIANT_SCORE_FACTOR } from "@/lib/search/matching/query-variants";
import type { Profile } from "@/types/profile";
import type { ServiceType } from "@/lib/constants/service-types";
import type { ProfileSearchResult, ProfileTestSummary } from "@/types/profile";

/** Cap on how many ranked candidates get priced/returned per search. */
const MAX_RESULTS = 20;

/** A test the query resolves to only counts toward "packages containing it" at or above this match score. */
const CONTAINED_TEST_MIN_SCORE = 80;
/** How many of the query's best test matches are looked up inside packages. */
const MAX_CONTAINED_TESTS = 3;

/**
 * Search profiles by name or code — exact match first, then fuzzy (the same
 * Jaccard trigram scoring searchTests() uses for the test catalog) — and
 * also by what they contain: when the query names a test or parameter
 * ("platelet count"), the packages that include it are listed after the
 * name matches, smallest package first, so a parameter that's never sold
 * alone still leads the agent to the Hemogram it belongs to. Powers the
 * Quote search and /profiles' "search by name" mode; ranking by test
 * overlap instead is findMatchingProfiles().
 */
export async function searchProfilesByName(
  query: string,
  locationId: string,
  serviceType: ServiceType
): Promise<ProfileSearchResult[]> {
  // As typed, then plain-words phrasings with "profile"/"package" dropped
  // ("thyroid profile" -> Total Thyroid, "female health package" ->
  // female wellness). Only real package names/codes are ever matched.
  const variants = queryVariants(query, { forPackages: true });
  if (variants.length === 0) return [];

  const [profiles, tests, aliases, extras] = await Promise.all([
    listActiveProfilesWithTests(locationId),
    listActiveTests(),
    listActiveAliases(),
    loadWebsiteSearchExtras(),
  ]);

  const scored: {
    profile: Profile;
    testIds: string[];
    score: number;
    includedTest?: ProfileTestSummary;
    includedGroup?: string;
  }[] = [];
  for (const { profile, testIds } of profiles) {
    const codeNorm = normalizeQuery(profile.code);
    const nameNorm = normalizeQuery(profile.name);
    const score = Math.max(
      ...variants.map((variant, i) => {
        const variantScore =
          variant === codeNorm || variant === nameNorm
            ? 100
            : Math.max(matchScore(variant, codeNorm), matchScore(variant, nameNorm)) * 100;
        return i === 0 ? variantScore : variantScore * VARIANT_SCORE_FACTOR;
      })
    );
    if (score >= FUZZY_THRESHOLD * 100) scored.push({ profile, testIds, score });
  }
  scored.sort((a, b) => b.score - a.score);

  // Packages that contain the test/parameter the query names (the website's
  // parameters included), or a group of tests inside them ("pancreatic" ->
  // the Pancreatic Profile group), even when their own name doesn't match it.
  const testById = new Map(tests.map((test) => [test.id, test]));
  const testVariants = queryVariants(query);
  const searchable = [...tests, ...extras.parameters];
  const containedTestIds = rankResults(testVariants.flatMap((variant) => buildSearchCandidates(variant, searchable, aliases)))
    .filter((candidate) => candidate.matchType === "exact" || candidate.exact || candidate.score >= CONTAINED_TEST_MIN_SCORE)
    .slice(0, MAX_CONTAINED_TESTS)
    .map((candidate) => candidate.testId);
  const groups = extras.calculated.filter((calc) => calc.kind === "group");
  const matchedGroups = rankResults(variants.flatMap((variant) => buildSearchCandidates(variant, groups, [])))
    .filter((candidate) => candidate.matchType === "exact" || candidate.score >= CONTAINED_TEST_MIN_SCORE)
    .flatMap((candidate) => groups.find((group) => group.id === candidate.testId) ?? []);
  const nameMatchedIds = new Set(scored.map((entry) => entry.profile.id));
  const containing = profiles
    .flatMap(({ profile, testIds }): typeof scored => {
      if (nameMatchedIds.has(profile.id)) return [];
      const group = matchedGroups.find((g) => g.profileIds?.includes(profile.id));
      if (group) return [{ profile, testIds, score: 0, includedGroup: group.officialName }];
      const testId = containedTestIds.find((id) => testIds.includes(id));
      const test = testId ? testById.get(testId) : undefined;
      if (!test) return [];
      return [{ profile, testIds, score: 0, includedTest: { testId: test.id, code: test.code, officialName: test.officialName } }];
    })
    .sort((a, b) => a.testIds.length - b.testIds.length);

  const ranked = [...scored, ...containing].slice(0, MAX_RESULTS);

  if (ranked.length === 0) return [];

  const [pricingByProfileId, testsByProfileId] = await Promise.all([
    getProfilePricing(
      ranked.map((entry) => entry.profile.id),
      locationId,
      serviceType
    ),
    hydrateProfileTests(new Map(ranked.map((entry) => [entry.profile.id, entry.testIds]))),
  ]);

  const results: ProfileSearchResult[] = [];
  for (const { profile, includedTest, includedGroup, score } of ranked) {
    const price = pricingByProfileId.get(profile.id);
    // A matched profile with no current price at this location/service
    // type isn't shown — never backfilled with placeholder data.
    if (!price) continue;

    results.push({
      profileId: profile.id,
      code: profile.code,
      name: profile.name,
      description: profile.description,
      size: profile.size ?? null,
      tests: testsByProfileId.get(profile.id) ?? [],
      price: { amount: price.price, currency: price.currencyCode },
      tatText: price.tatText,
      availability: price.availability,
      serviceType: price.serviceType,
      includedTest: includedTest ?? null,
      includedGroup: includedGroup ?? null,
      nameScore: includedTest || includedGroup ? null : Math.round(score),
    });
  }

  return dedupeProfilesByName(results);
}
