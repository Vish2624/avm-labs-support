import "server-only";
import { listActiveTests, listTestCollection } from "@/lib/database/tests";
import { listActiveProfilesWithTests, getCurrentProfilePrices, listProfileFasting } from "@/lib/database/profiles";
import { getCurrentPricesForSearch } from "@/lib/database/prices";
import { hydrateProfileTests } from "@/lib/profiles/hydrate-profile-tests";
import { dedupeProfilesByName } from "@/lib/profiles/dedupe-profiles";
import { fastingForPackage, fastingForTest, fastingFromRecord } from "./fasting-guide";
import { mergeSamples, sampleForTest } from "./sample-guide";
import { isPackage } from "@/lib/search/matching/is-package-name";
import type { ServiceType } from "@/lib/constants/service-types";
import type { AiRelevanceLevel, AiSuggestion } from "@/types/ai-assistant";

/**
 * A catalog test or package with its current price at the agent's location,
 * fasting and samples — everything but the AI's reason.
 */
export type PricedItem =
  | Omit<Extract<AiSuggestion, { kind: "test" }>, "relevanceScore" | "relevanceLevel" | "reason">
  | Omit<Extract<AiSuggestion, { kind: "package" }>, "relevanceScore" | "relevanceLevel" | "reason">;

export interface PricedCatalog {
  /** Every sellable item at this location, keyed by upper-cased code. Tests win over a package sharing their code. */
  byCode: Map<string, PricedItem>;
  items: PricedItem[];
}

const codeKey = (code: string) => code.trim().toUpperCase();

/**
 * The tests and packages the agent can actually quote at this location,
 * each joined to its current price/TAT/availability. `serviceTypes` is
 * tried in order ("All" = in-house first, then outsourced). This is the
 * only list the assistant is allowed to recommend from — the AI hands back
 * codes, and anything not in here is dropped.
 */
// Each read below comes from the server's catalog snapshot
// (lib/database/catalog-cache.ts), which admin writes invalidate — so no
// extra cache is kept here.
export async function loadPricedCatalog(
  locationId: string,
  serviceTypes: readonly ServiceType[]
): Promise<PricedCatalog> {
  const [tests, profiles, collection, profileFasting] = await Promise.all([
    listActiveTests(),
    listActiveProfilesWithTests(locationId),
    listTestCollection(),
    listProfileFasting(),
  ]);
  const testIds = tests.map((test) => test.id);
  const profileIds = profiles.map(({ profile }) => profile.id);

  const [testPrices, profilePrices] = await Promise.all([
    Promise.all(serviceTypes.map((type) => getCurrentPricesForSearch(testIds, locationId, type))),
    Promise.all(serviceTypes.map((type) => getCurrentProfilePrices(profileIds, locationId, type))),
  ]);

  const byCode = new Map<string, PricedItem>();

  const testById = new Map(tests.map((test) => [test.id, test]));
  for (const prices of testPrices) {
    for (const price of prices) {
      const test = testById.get(price.testId);
      if (!test || byCode.has(codeKey(test.code))) continue;
      byCode.set(codeKey(test.code), {
        kind: "test",
        testId: test.id,
        code: test.code,
        name: test.officialName,
        price: { amount: price.price, currency: price.currencyCode },
        tatText: price.tatText,
        availability: price.availability,
        serviceType: price.serviceType,
        fasting: fastingFromRecord(collection.get(test.id)?.fasting, fastingForTest(test.code)),
        samples: [sampleForTest(test.code, test.officialName, collection.get(test.id)?.sample ?? null, collection.get(test.id)?.tube)].filter(
          (sample) => sample !== null
        ),
      });
    }
  }

  const profileById = new Map(profiles.map((entry) => [entry.profile.id, entry]));
  const pricedProfiles: { profileId: string; code: string; name: string; price: (typeof profilePrices)[number][number] }[] = [];
  const seenProfiles = new Set<string>();
  for (const prices of profilePrices) {
    for (const price of prices) {
      const entry = profileById.get(price.profileId);
      if (!entry || seenProfiles.has(entry.profile.id)) continue;
      seenProfiles.add(entry.profile.id);
      pricedProfiles.push({ profileId: entry.profile.id, code: entry.profile.code, name: entry.profile.name, price });
    }
  }
  const keptProfiles = dedupeProfilesByName(pricedProfiles);
  const rosters = await hydrateProfileTests(
    new Map(keptProfiles.map(({ profileId }) => [profileId, profileById.get(profileId)?.testIds ?? []]))
  );
  for (const { profileId, code, name, price } of keptProfiles) {
    if (byCode.has(codeKey(code))) continue;
    const roster = rosters.get(profileId) ?? [];
    byCode.set(codeKey(code), {
      kind: "package",
      profileId,
      code,
      name,
      tests: roster,
      price: { amount: price.price, currency: price.currencyCode },
      tatText: price.tatText,
      availability: price.availability,
      serviceType: price.serviceType,
      fasting: fastingFromRecord(
        profileFasting.get(profileId),
        fastingForPackage(
          code,
          roster.map((test) => test.code)
        ),
        roster.filter((test) => collection.get(test.testId)?.fasting).map((test) => test.officialName)
      ),
      samples: mergeSamples(
        roster.flatMap((test) => sampleForTest(test.code, test.officialName, collection.get(test.testId)?.sample ?? null, collection.get(test.testId)?.tube) ?? [])
      ),
    });
  }

  return { byCode, items: [...byCode.values()] };
}

/**
 * Where an item goes in the assistant's lists: tests first, then profiles,
 * then packages last (profiles and packages share a table; see isPackage()).
 */
export function listOrder(item: { kind: string; name: string; code?: string }): number {
  if (item.kind === "test") return 0;
  return isPackage(item) ? 2 : 1;
}

export function findPriced(catalog: PricedCatalog, code: string): PricedItem | undefined {
  return catalog.byCode.get(codeKey(code));
}

export function toSuggestion(
  item: PricedItem,
  relevance: { score: number; level: AiRelevanceLevel; reason: string }
): AiSuggestion {
  return { ...item, relevanceScore: relevance.score, relevanceLevel: relevance.level, reason: relevance.reason };
}

/** Stable identity across tests and packages, for de-duplication. */
export function suggestionKey(item: PricedItem): string {
  return item.kind === "test" ? `test:${item.testId}` : `package:${item.profileId}`;
}
