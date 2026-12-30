import "server-only";
import { listActiveTests, listTestCollection } from "@/lib/database/tests";
import { listActiveProfilesWithTests, listProfileFasting } from "@/lib/database/profiles";
import type { FastingInfo } from "@/types/ai-assistant";
import { fastingForPackage, fastingForTest, fastingFromRecord } from "./fasting-guide";

/**
 * Fasting for every active test and profile, keyed like a quote line
 * (lineItemKey: "test:<id>", "package:<id>"), for the quote's Table copy. The
 * same answer the Support Assistant gives: the website's record first, then
 * the built-in guide. An item with neither is left out. Empty, never an
 * error, when it can't be read — the quote itself must still open.
 */
export async function loadFasting(): Promise<Record<string, FastingInfo>> {
  try {
    const [tests, profiles, collection, profileFasting] = await Promise.all([
      listActiveTests(),
      listActiveProfilesWithTests(),
      listTestCollection(),
      listProfileFasting(),
    ]);
    const codes = new Map(tests.map((test) => [test.id, test.code]));
    const entries: [string, FastingInfo | null][] = [
      ...tests.map((test): [string, FastingInfo | null] => [
        `test:${test.id}`,
        fastingFromRecord(collection.get(test.id)?.fasting, fastingForTest(test.code)),
      ]),
      ...profiles.map(({ profile, testIds }): [string, FastingInfo | null] => [
        `package:${profile.id}`,
        fastingFromRecord(
          profileFasting.get(profile.id),
          fastingForPackage(profile.code, testIds.flatMap((id) => codes.get(id) ?? []))
        ),
      ]),
    ];
    return Object.fromEntries(entries.filter((entry): entry is [string, FastingInfo] => entry[1] !== null));
  } catch (error) {
    console.error("Fasting could not be read:", error);
    return {};
  }
}
