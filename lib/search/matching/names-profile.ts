import { normalizeQuery } from "./normalize-query";
import { BUNDLE_WORDS, queryVariants } from "./query-variants";

const compact = (value: string) => value.replace(/\s+/g, "");

// Words in a profile's name that only say what kind of item it is.
const KIND_WORDS = new Set([...BUNDLE_WORDS, "test", "tests"]);

/**
 * The search names this profile itself: its code, its whole name, or its name
 * without the words that only say it's a bundle ("lipid" -> Lipid Profile,
 * "kidney function" -> Kidney Function Test). One word of a longer name isn't
 * enough: "free" is every free test, not just the Free Thyroid Profile, and
 * "thyroid" isn't the Total Thyroid Profile. Pure — no DB.
 */
export function namesProfile(query: string, profile: { name: string; code: string }): boolean {
  const name = normalizeQuery(profile.name);
  const core = name
    .split(" ")
    .filter((word) => !KIND_WORDS.has(word))
    .join("");
  const targets = new Set([compact(normalizeQuery(profile.code)), compact(name), core].filter(Boolean));
  return queryVariants(query, { forPackages: true }).some((variant) => targets.has(compact(variant)));
}
