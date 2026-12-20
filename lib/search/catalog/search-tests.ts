import "server-only";
import { listActiveTests } from "@/lib/database/tests";
import { listActiveAliases } from "@/lib/database/aliases";
import { loadWebsiteSearchExtras } from "@/lib/database/website-catalog";
import { getCurrentPricesForSearch } from "@/lib/database/prices";
import { queryVariants, VARIANT_SCORE_FACTOR } from "../matching/query-variants";
import { buildSearchCandidates } from "../matching/build-search-candidates";
import { rankResults } from "../matching/rank-results";
import type { ServiceType } from "@/lib/constants/service-types";
import type { SearchCandidate } from "../matching/rank-results";
import type { Test } from "@/types/test";
import type { TestPrice } from "@/types/price";
import type { SearchTestResult } from "@/types/search";

/** Cap on how many ranked candidates get priced/returned per search. */
const MAX_RESULTS = 20;

/**
 * Main entry point: alias lookup + fuzzy ranking against the test catalog,
 * joined to real pricing for the requested location + service type.
 *
 * 1. Check test_aliases for a match against the query (admin-curated, e.g.
 *    "insulin resistance" -> Insulin PP).
 * 2. Trigram similarity against test code/official_name/short_name and
 *    alias text, for typo tolerance.
 * 3. Rank: exact code/name/alias match > alias fuzzy match > catalog fuzzy match.
 * 4. Join to test_prices for the selected location + service type; only
 *    tests with a current price row there are returned — real DB rows only,
 *    never generated text.
 */
export async function searchTests(
  query: string,
  locationId: string,
  serviceType: ServiceType
): Promise<SearchTestResult[]> {
  const variants = queryVariants(query);
  if (variants.length === 0) return [];

  const [tests, aliases, extras] = await Promise.all([listActiveTests(), listActiveAliases(), loadWebsiteSearchExtras()]);
  // The website's parameters ("Platelet Count") match the test(s) they're part of.
  const searchable = [...tests, ...extras.parameters];

  // The query as typed, plus its plain-words phrasings ("I need thyroid
  // test" -> "thyroid", "sugar" -> "glucose"); a match found only through a
  // rephrasing scores slightly below the same match on the original.
  const candidates = variants.flatMap((variant, i) => {
    const found = buildSearchCandidates(variant, searchable, aliases);
    return i === 0 ? found : found.map((candidate) => ({ ...candidate, score: candidate.score * VARIANT_SCORE_FACTOR }));
  });
  const ranked = rankResults(candidates).slice(0, MAX_RESULTS);
  if (ranked.length === 0) return [];

  const testById = new Map(tests.map((test) => [test.id, test]));
  const prices = await getCurrentPricesForSearch(
    ranked.map((candidate) => candidate.testId),
    locationId,
    serviceType
  );
  const priceByTestId = new Map(prices.map((price) => [price.testId, price]));

  const results: SearchTestResult[] = [];
  for (const candidate of ranked) {
    const test = testById.get(candidate.testId);
    const price = priceByTestId.get(candidate.testId);
    // A matched test with no current price at this location/service type
    // isn't shown — never backfilled with placeholder data.
    if (!test || !price) continue;

    results.push(toSearchResult(test, candidate, price));
  }

  return results;
}


/** A ranked candidate joined to its test + current price row — the shape the workspace renders. */
export function toSearchResult(test: Test, candidate: SearchCandidate, price: TestPrice): SearchTestResult {
  return {
    testId: test.id,
    code: test.code,
    officialName: test.officialName,
    shortName: test.shortName,
    category: test.category,
    matchType: candidate.matchType,
    matchedAlias: candidate.matchedAlias ?? null,
    includedParameter: candidate.includedParameter ?? null,
    exact: candidate.matchType === "exact" || candidate.exact === true,
    price: { amount: price.price, currency: price.currencyCode },
    tatText: price.tatText,
    availability: price.availability,
    serviceType: price.serviceType,
  };
}
