/**
 * Catalog items the AI must not suggest for a search, even when it means the
 * same thing in general: the lab keeps them apart. A search that names
 * vitamin B9 ("vitamin b9", "vit b9", "b 9", typos like "viatmin b9") is for
 * the B9 test (VITB9, "Vitamin B9/Folic Acid"), never Folate (FOLI), as on
 * the website where Folate no longer has the alias.
 */
const NOT_A_MATCH: { query: RegExp; codes: string[] }[] = [{ query: /\bb\s*-?\s*9\b/i, codes: ["FOLI"] }];

/** The AI's picked codes without the ones this search must not get. */
export function dropNotAMatch(query: string, codes: string[]): string[] {
  const banned = new Set(NOT_A_MATCH.filter((rule) => rule.query.test(query)).flatMap((rule) => rule.codes));
  return banned.size ? codes.filter((code) => !banned.has(code.toUpperCase())) : codes;
}
