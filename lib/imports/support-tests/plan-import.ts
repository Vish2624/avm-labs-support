import "server-only";
import { readSupportMasterSheet } from "@/lib/excel/read-support-master";
import { ExcelParseError } from "@/lib/excel/parse-excel";
import { getWebsiteMatches, listLiveWebsiteSearchNames, listSupportTests } from "@/lib/database/support-tests";
import { listActiveLocations } from "@/lib/database/locations";
import { normalizeQuery } from "@/lib/search/matching/normalize-query";
import { getCurrencyFractionDigits } from "@/lib/pricing/money";
import { isLocationCode, type LocationCode } from "@/lib/constants/locations";
import { parseMasterRows, roundPrice, SUPPORT_TEST_LIMITS, type MasterSheetItem } from "./master-sheet";
import type {
  SupportImportPreview,
  SupportImportRowSummary,
  SupportTest,
  SupportTestImportItem,
} from "@/types/support-test";

export interface SupportTestImportPlan {
  preview: SupportImportPreview;
  /**
   * The new and changed tests, for importSupportTests(). Unchanged ones are left out; prices carry no report
   * time, so each location keeps the one set in the app.
   */
  items: SupportTestImportItem[];
}

// Support codes are unique ignoring case (import_support_tests() matches them that way).
const codeKey = (code: string) => code.trim().toUpperCase();

// Prices are compared at their currency's decimals; 3 (the most any currency has) when a location isn't known.
const DEFAULT_FRACTION_DIGITS = 3;

/**
 * Works out what importing the master Excel would do, without writing anything: reads and checks every row
 * (parseMasterRows), holds back other names that would change someone else's search, and compares each row with
 * the support test that has its code. Stateless — the apply step calls this again on the same file.
 */
export async function planSupportTestImport(buffer: Buffer, fileName: string): Promise<SupportTestImportPlan> {
  const sheet = await readSupportMasterSheet(buffer);

  // Prices are rounded to each location's currency decimals, as the database stores them.
  const fractionDigits: Partial<Record<LocationCode, number>> = {};
  for (const location of await listActiveLocations()) {
    if (isLocationCode(location.code)) fractionDigits[location.code] = getCurrencyFractionDigits(location.currencyCode);
  }
  const parsed = parseMasterRows(sheet.rows, { fractionDigits });
  if (parsed.rowCount === 0) {
    throw new ExcelParseError(`The "${sheet.sheetName}" sheet has no rows under its header.`);
  }

  const [existing, liveWebsiteTests, websiteMatches] = await Promise.all([
    listSupportTests(),
    listLiveWebsiteSearchNames(),
    // The website test with each row's code, live or hidden.
    getWebsiteMatches(parsed.items.map((item) => item.code)),
  ]);

  const existingByCode = new Map(existing.map((test) => [codeKey(test.code), test]));
  const fileCodes = new Set(parsed.items.map((item) => codeKey(item.code)));

  // Every name search already finds a live website test by: its code, name, short name and aliases.
  const websiteOwners = new Map<string, { code: string; name: string }>();
  for (const test of liveWebsiteTests) {
    for (const value of test.values) {
      const key = value ? normalizeQuery(value) : "";
      if (key && !websiteOwners.has(key)) websiteOwners.set(key, { code: test.code, name: test.name });
    }
  }

  // Codes and names of the support tests there'll be after the import: the file's rows, and the support tests the
  // file doesn't touch (their other names too — the import leaves them as they are).
  const supportOwners = new Map<string, string[]>();
  const addSupportOwner = (text: string, code: string) => {
    const key = normalizeQuery(text);
    if (key) supportOwners.set(key, [...(supportOwners.get(key) ?? []), code]);
  };
  for (const item of parsed.items) {
    addSupportOwner(item.code, item.code);
    addSupportOwner(item.name, item.code);
  }
  for (const test of existing) {
    if (fileCodes.has(codeKey(test.code))) continue;
    for (const text of [test.code, test.name, ...test.otherNames]) addSupportOwner(text, test.code);
  }

  const digitsFor = (location: LocationCode) => fractionDigits[location] ?? DEFAULT_FRACTION_DIGITS;
  const claimedBy = new Map<string, string>();
  const rows: SupportImportRowSummary[] = [];
  const items: SupportTestImportItem[] = [];

  for (const item of parsed.items) {
    const ownCode = codeKey(item.code);
    const otherNames: string[] = [];
    const heldBack: SupportImportRowSummary["heldBack"] = [];
    for (const name of item.otherNames) {
      const key = normalizeQuery(name);
      const website = websiteOwners.get(key);
      const supportCode = supportOwners.get(key)?.find((code) => codeKey(code) !== ownCode);
      const earlierCode = claimedBy.get(key);
      let reason: string | null = null;
      if (website) reason = `Already finds website test "${website.name}" (${website.code})`;
      else if (supportCode) reason = `Already names support test ${supportCode}`;
      else if (earlierCode !== undefined && codeKey(earlierCode) !== ownCode) reason = `Also listed for ${earlierCode}`;
      else if (otherNames.length >= SUPPORT_TEST_LIMITS.otherNames) {
        reason = `Only the first ${SUPPORT_TEST_LIMITS.otherNames} other names are kept`;
      }
      if (reason) {
        heldBack.push({ name, reason });
        continue;
      }
      claimedBy.set(key, item.code);
      otherNames.push(name);
    }

    const current = existingByCode.get(ownCode);
    const status: SupportImportRowSummary["status"] = !current
      ? "new"
      : isUnchanged(current, item, otherNames, digitsFor)
        ? "unchanged"
        : "update";

    rows.push({
      row: item.row,
      code: item.code,
      name: item.name,
      kind: item.kind,
      status,
      prices: item.prices,
      otherNames,
      heldBack,
      websiteMatch: websiteMatches.get(item.code) ?? null,
    });
    if (status !== "unchanged") {
      items.push({
        code: item.code,
        name: item.name,
        category: item.category,
        description: item.description,
        otherNames,
        prices: item.prices,
      });
    }
  }

  const countOf = (status: SupportImportRowSummary["status"]) => rows.filter((row) => row.status === status).length;
  return {
    preview: {
      fileName,
      sheetName: sheet.sheetName,
      rowCount: parsed.rowCount,
      rows,
      counts: {
        new: countOf("new"),
        update: countOf("update"),
        unchanged: countOf("unchanged"),
        errors: parsed.errors.length,
        warnings: parsed.warnings.length,
        heldBackNames: rows.reduce((total, row) => total + row.heldBack.length, 0),
      },
      errors: parsed.errors,
      warnings: parsed.warnings,
    },
    items,
  };
}

/**
 * True when importing the row would change nothing: same code, name, category and description, the same other
 * names (as a set, ignoring case and punctuation), and the same price and IST/OST at the same locations.
 */
function isUnchanged(
  current: SupportTest,
  item: MasterSheetItem,
  otherNames: string[],
  digitsFor: (location: LocationCode) => number
): boolean {
  if (current.code !== item.code || current.name !== item.name) return false;
  if (current.category !== item.category || current.description !== item.description) return false;

  const nameKeys = (names: string[]) => new Set(names.map((name) => normalizeQuery(name)).filter(Boolean));
  const currentNames = nameKeys(current.otherNames);
  const fileNames = nameKeys(otherNames);
  if (currentNames.size !== fileNames.size || [...fileNames].some((key) => !currentNames.has(key))) return false;

  if (current.prices.length !== item.prices.length) return false;
  const currentPrices = new Map(current.prices.map((price) => [price.locationCode, price]));
  return item.prices.every((price) => {
    const before = currentPrices.get(price.locationCode);
    const digits = digitsFor(price.locationCode);
    return (
      before !== undefined &&
      before.serviceType === price.serviceType &&
      roundPrice(before.price, digits) === roundPrice(price.price, digits)
    );
  });
}
