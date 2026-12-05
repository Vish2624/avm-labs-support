/**
 * Catalog items the AI must not suggest for a search, even when it means the
 * same thing in general: the lab keeps them apart. A search that names
 * vitamin B9 ("vitamin b9", "vit b9", "b 9", typos like "viatmin b9") is for
 * the B9 test (VITB9, "Vitamin B9/Folic Acid"), never Folate (FOLI), as on
 * the website where Folate no longer has the alias.
 */
const NOT_A_MATCH: { query: RegExp; codes: string[]; names: string[] }[] = [
  { query: /\bb\s*-?\s*9\b/i, codes: ["FOLI"], names: ["folate"] },
];

/**
 * The AI's picks without the ones this search must not get. A pick is a
 * reply line: usually just the code ("FOLI"), sometimes the code with its
 * name ("FOLI | Folate") or the name alone ("Folate").
 */
export function dropNotAMatch(query: string, picks: string[]): string[] {
  const rules = NOT_A_MATCH.filter((rule) => rule.query.test(query));
  if (rules.length === 0) return picks;
  const codes = new Set(rules.flatMap((rule) => rule.codes));
  const names = rules.flatMap((rule) => rule.names);
  return picks.filter((pick) => {
    const text = pick.trim().toLowerCase();
    const code = text.split(/[\s|,:;]+/)[0].toUpperCase();
    return !codes.has(code) && !names.some((name) => text === name || text.startsWith(name + " "));
  });
}
