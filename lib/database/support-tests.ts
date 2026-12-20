import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllRows } from "./fetch-all-rows";
import { invalidatesCatalog } from "@/lib/database/catalog-cache";
import { getCurrencyFractionDigits } from "@/lib/pricing/money";
import { isLocationCode, LOCATION_CODES, type LocationCode } from "@/lib/constants/locations";
import { isServiceType, type ServiceType } from "@/lib/constants/service-types";
import type {
  SupportTest,
  SupportTestImportItem,
  SupportTestPrice,
  SupportTestWebsiteMatch,
} from "@/types/support-test";
import type { SupportTestInput } from "@/lib/validation/support-test-schema";

// Support-only tests (tests.support_only): tests the support team sells that the website doesn't list, or lists but
// hides. Saved, switched and moved between IST and OST only through the SQL functions in
// supabase/migrations/20261219120000_support_only_tests.sql, which keep tests.active = the test's own switch
// (support_enabled) AND the master switch — so every other read (listActiveTests(), search, the quote, the AI
// assistant) already shows or hides them with no filter of its own. A website push never touches them.

const SUPPORT_TEST_COLUMNS =
  "id, code, official_name, short_name, category, description, active, support_enabled, " +
  "sample:details->>sample, updated_at, " +
  "test_prices(service_type, price, currency_code, tat_text, effective_to, locations(code)), " +
  "test_aliases(alias, source, active)";

interface SupportTestPriceRow {
  service_type: string;
  price: number;
  currency_code: string;
  tat_text: string | null;
  effective_to: string | null;
  locations: { code: string } | { code: string }[] | null;
}

interface TestAliasSourceRow {
  alias: string;
  source: string | null;
  active: boolean;
}

interface SupportTestRow {
  id: string;
  code: string;
  official_name: string;
  short_name: string | null;
  category: string | null;
  description: string | null;
  active: boolean;
  support_enabled: boolean;
  sample: string | null;
  updated_at: string;
  test_prices: SupportTestPriceRow[] | null;
  test_aliases: TestAliasSourceRow[] | null;
}

interface WebsiteTestCodeRow {
  code: string;
  official_name: string;
  active: boolean;
}

interface WebsiteTestNamesRow {
  id: string;
  code: string;
  official_name: string;
  short_name: string | null;
  test_aliases: TestAliasSourceRow[] | null;
}

interface SupportCatalogSettingsRow {
  tests_enabled: boolean;
}

interface ImportCountsRow {
  added: number;
  updated: number;
}

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });

/** Current price rows (effective_to null) in major units, one per location, in LOCATION_CODES order. */
function mapSupportTestPrices(rows: SupportTestPriceRow[]): SupportTestPrice[] {
  const byLocation = new Map<LocationCode, SupportTestPrice>();
  for (const row of rows) {
    if (row.effective_to !== null) continue;
    const code = (Array.isArray(row.locations) ? row.locations[0] : row.locations)?.code;
    if (!code || !isLocationCode(code) || !isServiceType(row.service_type) || byLocation.has(code)) continue;
    byLocation.set(code, {
      locationCode: code,
      price: row.price / 10 ** getCurrencyFractionDigits(row.currency_code),
      tat: row.tat_text ?? "",
      serviceType: row.service_type,
    });
  }
  return LOCATION_CODES.flatMap((code) => byLocation.get(code) ?? []);
}

function mapSupportTest(row: SupportTestRow, websiteMatch: SupportTestWebsiteMatch | null): SupportTest {
  return {
    id: row.id,
    code: row.code,
    name: row.official_name,
    shortName: row.short_name,
    category: row.category,
    description: row.description,
    sample: row.sample?.trim() || null,
    enabled: row.support_enabled,
    visible: row.active,
    // The search names the team gets: an alias switched off on the Aliases page isn't one.
    otherNames: (row.test_aliases ?? [])
      .filter((alias) => alias.source === "support" && alias.active)
      .map((alias) => alias.alias)
      .sort(byName),
    prices: mapSupportTestPrices(row.test_prices ?? []),
    websiteMatch,
    updatedAt: row.updated_at,
  };
}

function mapWebsiteMatch(row: WebsiteTestCodeRow): SupportTestWebsiteMatch {
  return { code: row.code, name: row.official_name, live: row.active };
}

/** Codes compare ignoring case, like the database's upper(code). */
const codeKey = (code: string) => code.trim().toUpperCase();

/** Every website test (support_only = false) by code, ignoring case — what a support test's websiteMatch is found in. */
async function loadWebsiteTestsByCode(): Promise<Map<string, SupportTestWebsiteMatch[]>> {
  const supabase = createAdminClient();
  const rows = await fetchAllRows<WebsiteTestCodeRow>((from, to) =>
    supabase.from("tests").select("code, official_name, active").eq("support_only", false).order("id").range(from, to)
  );
  const byCode = new Map<string, SupportTestWebsiteMatch[]>();
  for (const row of rows) {
    const key = codeKey(row.code);
    byCode.set(key, [...(byCode.get(key) ?? []), mapWebsiteMatch(row)]);
  }
  return byCode;
}

// The website keeps its codes unique; should two differ only in case, the same spelling wins, then a live one (as
// the support test import's preview picks).
function pickWebsiteMatch(byCode: Map<string, SupportTestWebsiteMatch[]>, code: string): SupportTestWebsiteMatch | null {
  const candidates = byCode.get(codeKey(code)) ?? [];
  return candidates.find((test) => test.code === code) ?? candidates.find((test) => test.live) ?? candidates[0] ?? null;
}

/**
 * Every support-only test, on or off, with its current prices, its search names (aliases with source 'support')
 * and the website test it shares its code with, if any — the Admin > Support tests table. Ordered by code.
 */
export async function listSupportTests(): Promise<SupportTest[]> {
  const supabase = createAdminClient();
  const [rows, websiteTests] = await Promise.all([
    fetchAllRows<SupportTestRow>((from, to) =>
      supabase
        .from("tests")
        // A built-up column list supabase-js can't type: the rows are typed by SupportTestRow instead.
        .select(SUPPORT_TEST_COLUMNS as "*")
        .eq("support_only", true)
        .order("code")
        .order("id")
        .range(from, to)
    ),
    loadWebsiteTestsByCode(),
  ]);
  return rows.map((row) => mapSupportTest(row, pickWebsiteMatch(websiteTests, row.code)));
}

/**
 * For each code: the website test with the same code (ignoring case, live or hidden), or null. Keyed by the codes
 * as given — e.g. for codes in an import file that no support test has yet.
 */
export async function getWebsiteMatches(codes: string[]): Promise<Map<string, SupportTestWebsiteMatch | null>> {
  const websiteTests = await loadWebsiteTestsByCode();
  return new Map(codes.map((code) => [code, pickWebsiteMatch(websiteTests, code)]));
}

/** The master switch (support_catalog_settings.tests_enabled): off hides every support-only test. Starts off. */
export async function getSupportTestsMasterEnabled(): Promise<boolean> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("support_catalog_settings")
    .select("tests_enabled")
    .eq("id", 1)
    .maybeSingle();
  if (error) throw error;
  return (data as SupportCatalogSettingsRow | null)?.tests_enabled === true;
}

export interface WebsiteTestSearchNames {
  testId: string;
  code: string;
  name: string;
  /** The code, official name, short name and active aliases (any source but 'support') — as stored, not normalized. */
  values: string[];
}

/**
 * Every live website test (active, support_only = false) with every text search already finds it by. The support
 * test import holds back an other name that matches one, so searches for live website tests stay as they are.
 */
export async function listLiveWebsiteSearchNames(): Promise<WebsiteTestSearchNames[]> {
  const supabase = createAdminClient();
  const rows = await fetchAllRows<WebsiteTestNamesRow>((from, to) =>
    supabase
      .from("tests")
      .select("id, code, official_name, short_name, test_aliases(alias, source, active)")
      .eq("active", true)
      .eq("support_only", false)
      .order("id")
      .range(from, to)
  );
  return rows.map((row) => {
    const aliases = (row.test_aliases ?? [])
      .filter((alias) => alias.active && alias.source !== "support")
      .map((alias) => alias.alias);
    const values = [row.code, row.official_name, row.short_name ?? "", ...aliases]
      .map((value) => value.trim())
      .filter(Boolean);
    return { testId: row.id, code: row.code, name: row.official_name, values: [...new Set(values)] };
  });
}

// What save_support_test() reads: a key left out keeps the test's current value, a price without "tat" keeps that
// location's report time. Built key by key so nothing else in the object reaches the database.
function toSavePayload(input: SupportTestInput) {
  return {
    code: input.code,
    name: input.name,
    shortName: input.shortName,
    category: input.category,
    description: input.description,
    sample: input.sample,
    active: input.active,
    otherNames: input.otherNames,
    prices: input.prices.map(({ locationCode, price, serviceType, tat }) => ({ locationCode, price, serviceType, tat })),
  };
}

// An import item has no shortName, sample, active or report times, so a re-import keeps what the app has for those.
function toImportPayload(item: SupportTestImportItem) {
  return {
    code: item.code,
    name: item.name,
    category: item.category,
    description: item.description,
    otherNames: item.otherNames,
    prices: item.prices.map(({ locationCode, price, serviceType }) => ({ locationCode, price, serviceType })),
  };
}

// The SQL functions' errors are written for the admin ("Another support test already uses the code …"): their
// message is passed on as it is.
function readable(error: { message: string }): Error {
  return new Error(error.message);
}

async function setSupportTestsMasterUncached(enabled: boolean): Promise<void> {
  const supabase = createAdminClient();
  const { error } = await supabase.rpc("set_support_tests_master", { p_enabled: enabled });
  if (error) throw readable(error);
}

/** Adds (id null) or replaces one support-only test with its prices and other names. Returns its id. */
async function saveSupportTestUncached(id: string | null, input: SupportTestInput): Promise<string> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("save_support_test", { p_id: id, p: toSavePayload(input) });
  if (error) throw readable(error);
  return data as string;
}

/** Switches support-only tests on or off (their own switch). Returns how many tests were changed. */
async function setSupportTestsEnabledUncached(ids: string[], enabled: boolean): Promise<number> {
  if (ids.length === 0) return 0;
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("set_support_tests_enabled", { p_ids: ids, p_enabled: enabled });
  if (error) throw readable(error);
  return Number(data ?? 0);
}

/**
 * Moves support-only tests to IST (in_house) or OST (outsource) at the given locations, or at every location when
 * none are given. Returns how many location prices changed.
 */
async function setSupportTestsServiceTypeUncached(
  ids: string[],
  serviceType: ServiceType,
  locationCodes?: LocationCode[]
): Promise<number> {
  if (ids.length === 0) return 0;
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("set_support_tests_service_type", {
    p_ids: ids,
    p_service: serviceType,
    // An empty list moves nothing; only "no list" means every location.
    p_location_codes: locationCodes ?? null,
  });
  if (error) throw readable(error);
  return Number(data ?? 0);
}

/** Deletes a support-only test with its prices and other names (they cascade). Never a website test. */
async function deleteSupportTestUncached(id: string): Promise<void> {
  const supabase = createAdminClient();
  const { data, error } = await supabase.from("tests").delete().eq("id", id).eq("support_only", true).select("id");
  if (error) throw error;
  if (data?.length) return;

  const { data: other, error: lookupError } = await supabase.from("tests").select("id").eq("id", id).maybeSingle();
  if (lookupError) throw lookupError;
  throw new Error(
    other ? "That's a website test — only support-only tests can be deleted here." : "That support test no longer exists."
  );
}

/**
 * Saves many support-only tests at once (the master Excel), each matched to an existing support test by code
 * ignoring case. All or nothing.
 */
async function importSupportTestsUncached(items: SupportTestImportItem[]): Promise<{ added: number; updated: number }> {
  if (items.length === 0) return { added: 0, updated: 0 };
  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc("import_support_tests", { p_items: items.map(toImportPayload) });
  if (error) throw readable(error);
  const counts = data as ImportCountsRow | null;
  return { added: Number(counts?.added ?? 0), updated: Number(counts?.updated ?? 0) };
}

// Writes drop the search catalog cache (lib/database/catalog-cache.ts) once they settle.
export const setSupportTestsMaster = invalidatesCatalog(setSupportTestsMasterUncached);
export const saveSupportTest = invalidatesCatalog(saveSupportTestUncached);
export const setSupportTestsEnabled = invalidatesCatalog(setSupportTestsEnabledUncached);
export const setSupportTestsServiceType = invalidatesCatalog(setSupportTestsServiceTypeUncached);
export const deleteSupportTest = invalidatesCatalog(deleteSupportTestUncached);
export const importSupportTests = invalidatesCatalog(importSupportTestsUncached);
