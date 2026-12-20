import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { listAllTests } from "@/lib/database/tests";
import { listAllAliasesWithTest } from "@/lib/database/aliases";
import { normalizeQuery } from "@/lib/search/matching/normalize-query";
import { parseAliasWorkbook } from "@/lib/excel/parse-alias-workbook";
import type { AliasType } from "@/lib/constants/alias-types";
import type { Test } from "@/types/test";
import { invalidatesCatalog } from "@/lib/database/catalog-cache";

// Aliases from a curated file are trusted, but a hair below a hand-entered
// admin alias (100) so a deliberate manual alias still wins a tie.
const IMPORTED_ALIAS_CONFIDENCE = 95;
const INSERT_CHUNK_SIZE = 500;

export interface PlannedAlias {
  testId: string;
  testCode: string;
  testName: string;
  alias: string;
  normalizedAlias: string;
  aliasType: AliasType;
}

export interface AliasImportPlan {
  /** Rows in the file with a test code. */
  rowCount: number;
  /** Rows whose code matched a catalog test. */
  matchedTests: number;
  /** New aliases that would be created. */
  toCreate: PlannedAlias[];
  /** Aliases skipped because the test already has them (or they only repeat its own code/name). */
  alreadyCovered: number;
  /** Test codes in the file that aren't in the catalog — their aliases are skipped, never attached to a guess. */
  unknownCodes: string[];
  /**
   * Aliases skipped because they already name a *different* test (its code,
   * name, short name or an existing alias), or that an earlier row of the
   * file already claimed for another test — adding them would make that
   * search ambiguous. Also every alias of a row whose code belongs to more
   * than one test (after preferring the active one), with those tests as
   * otherCodes. A code shared by several tests is given as "CODE (name)".
   */
  conflicts: { testCode: string; alias: string; otherCodes: string[] }[];
}

// A support-only test may share its code with a website test (usually one the website hides), so a code can belong
// to more than one test. Codes match case/space-insensitively.
const codeKey = (code: string) => code.replace(/\s+/g, "").toUpperCase();

// Short, space-free tokens with a capital or digit ("A2M", "HbA1c", "25OHD")
// read as abbreviations; anything else is how a customer might phrase it.
function classifyAlias(alias: string): AliasType {
  return !/\s/.test(alias) && alias.length <= 10 && /[A-Z0-9]/.test(alias) ? "abbreviation" : "customer_term";
}

/**
 * Works out which aliases in an uploaded test-catalog workbook are new.
 * Matches rows to catalog tests by test code only (case/space-insensitive)
 * and never creates tests — an unknown code is reported, not guessed. A code
 * more than one test has goes to the active one; if that still leaves more
 * than one, the row's aliases are skipped and reported as conflicts.
 */
export async function planAliasImport(buffer: Buffer): Promise<AliasImportPlan> {
  const [rows, tests, existing] = await Promise.all([
    parseAliasWorkbook(buffer),
    listAllTests(),
    listAllAliasesWithTest(),
  ]);

  const testsByCode = new Map<string, Test[]>();
  for (const test of tests) {
    const key = codeKey(test.code);
    testsByCode.set(key, [...(testsByCode.get(key) ?? []), test]);
  }
  // A shared code is reported with its test's name, so the admin can tell the tests apart.
  const label = (test: Test) =>
    (testsByCode.get(codeKey(test.code))?.length ?? 0) > 1 ? `${test.code} (${test.officialName})` : test.code;
  // Per test: every normalized string search already matches on.
  const covered = new Map<string, Set<string>>();
  for (const test of tests) {
    covered.set(
      test.id,
      new Set([normalizeQuery(test.code), normalizeQuery(test.officialName), normalizeQuery(test.shortName ?? "")])
    );
  }
  for (const alias of existing) covered.get(alias.testId)?.add(alias.normalizedAlias);
  // Reverse view: normalized text -> ids of every test it already names (ids, as codes can be shared).
  const testById = new Map(tests.map((test) => [test.id, test]));
  const ownersByText = new Map<string, Set<string>>();
  for (const [testId, texts] of covered) {
    for (const text of texts) {
      if (!text) continue;
      if (!ownersByText.has(text)) ownersByText.set(text, new Set());
      ownersByText.get(text)!.add(testId);
    }
  }

  const toCreate: PlannedAlias[] = [];
  const unknownCodes = new Set<string>();
  const conflicts: AliasImportPlan["conflicts"] = [];
  let matchedTests = 0;
  let alreadyCovered = 0;

  for (const row of rows) {
    const candidates = testsByCode.get(codeKey(row.testCode));
    if (!candidates) {
      unknownCodes.add(row.testCode);
      continue;
    }
    const active = candidates.filter((candidate) => candidate.active);
    const shortlist = active.length > 0 ? active : candidates;
    if (shortlist.length > 1) {
      // Which test is meant can't be told from the code: never attach the aliases to a guess.
      const otherCodes = shortlist.map(label);
      for (const alias of row.aliases) conflicts.push({ testCode: row.testCode, alias, otherCodes });
      continue;
    }
    const test = shortlist[0];
    matchedTests += 1;
    const seen = covered.get(test.id)!;
    for (const alias of row.aliases) {
      const normalizedAlias = normalizeQuery(alias);
      if (!normalizedAlias || seen.has(normalizedAlias)) {
        alreadyCovered += 1;
        continue;
      }
      const owners = ownersByText.get(normalizedAlias);
      const otherOwners = owners ? [...owners].filter((id) => id !== test.id) : [];
      if (otherOwners.length > 0) {
        const otherCodes = [...new Set(otherOwners.map((id) => label(testById.get(id)!)))];
        conflicts.push({ testCode: test.code, alias, otherCodes });
        continue;
      }
      seen.add(normalizedAlias);
      if (!owners) ownersByText.set(normalizedAlias, new Set());
      ownersByText.get(normalizedAlias)!.add(test.id);
      toCreate.push({
        testId: test.id,
        testCode: test.code,
        testName: test.officialName,
        alias,
        normalizedAlias,
        aliasType: classifyAlias(alias),
      });
    }
  }

  return {
    rowCount: rows.length,
    matchedTests,
    toCreate,
    alreadyCovered,
    unknownCodes: [...unknownCodes],
    conflicts,
  };
}

/** Inserts a plan's new aliases. Re-running the same file is safe: (test_id, alias) duplicates are ignored. */
async function commitAliasImportUncached(plan: AliasImportPlan): Promise<number> {
  const supabase = createAdminClient();
  let inserted = 0;
  for (let start = 0; start < plan.toCreate.length; start += INSERT_CHUNK_SIZE) {
    const chunk = plan.toCreate.slice(start, start + INSERT_CHUNK_SIZE);
    const { data, error } = await supabase
      .from("test_aliases")
      .upsert(
        chunk.map((alias) => ({
          test_id: alias.testId,
          alias: alias.alias,
          normalized_alias: alias.normalizedAlias,
          alias_type: alias.aliasType,
          confidence: IMPORTED_ALIAS_CONFIDENCE,
        })),
        { onConflict: "test_id,alias", ignoreDuplicates: true }
      )
      .select("id");
    if (error) throw error;
    inserted += data?.length ?? 0;
  }
  return inserted;
}

// Writes drop the search catalog cache (lib/database/catalog-cache.ts) once they settle.
export const commitAliasImport = invalidatesCatalog(commitAliasImportUncached);
