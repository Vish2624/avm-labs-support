// The support team's master Excel of support-only tests (Admin > Support tests > Import from Excel): turning its
// rows into tests to import. Pure — no database, no exceljs, no "server-only" — so
// tests/unit/support-master-sheet.test.ts runs it on made-up rows. lib/excel/read-support-master.ts reads the
// workbook into MasterSheetRow[]; lib/imports/support-tests/plan-import.ts then holds back other names that clash
// with live website tests or other support tests, and works out what's new, changed or unchanged.
import { normalizeQuery } from "@/lib/search/matching/normalize-query";
import { LOCATION_CODES, WEBSITE_COUNTRY, type LocationCode } from "@/lib/constants/locations";
import type { ServiceType } from "@/lib/constants/service-types";
import type { SupportImportIssue, SupportTestImportItem } from "@/types/support-test";

/** The sheet's columns, each with the header it's read from (row 1). */
export const MASTER_COLUMN_HEADERS = {
  code: "Test Code",
  name: "Test Name",
  otherNames: "Test Name Alias",
  kind: "Test / Profile",
  inKsa: "In KSA",
  inDubai: "In Dubai",
  inBahrain: "In Bahrain",
  priceKsa: "KSA Price",
  priceDubai: "Dubai Price",
  priceBahrain: "Bahrain Price",
  typeKsa: "KSA Type",
  typeDubai: "Dubai Type",
  typeBahrain: "Bahrain Type",
} as const;

export type MasterColumn = keyof typeof MASTER_COLUMN_HEADERS;

const OPTIONAL_COLUMNS: ReadonlySet<MasterColumn> = new Set<MasterColumn>(["otherNames", "kind"]);

export const REQUIRED_MASTER_COLUMNS: readonly MasterColumn[] = (
  Object.keys(MASTER_COLUMN_HEADERS) as MasterColumn[]
).filter((column) => !OPTIONAL_COLUMNS.has(column));

// Other headers accepted for a column, besides its own.
const HEADER_SYNONYMS: Partial<Record<MasterColumn, string[]>> = {
  otherNames: ["Test Name Aliases", "Alias", "Aliases"],
  kind: ["Test or Profile"],
};

/** Header text as it's matched: case and spaces ignored, and anything in brackets ("KSA Price (SAR)" -> "ksaprice"). */
export function masterHeaderKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, "")
    .replace(/\s+/g, "");
}

const COLUMN_BY_HEADER = new Map<string, MasterColumn>(
  (Object.keys(MASTER_COLUMN_HEADERS) as MasterColumn[]).flatMap((column) =>
    [MASTER_COLUMN_HEADERS[column], ...(HEADER_SYNONYMS[column] ?? [])].map(
      (header) => [masterHeaderKey(header), column] as const
    )
  )
);

export interface MasterHeaderMap {
  /** Each column found, by its 0-based position in the header row (the first one wins when a header repeats). */
  columns: Partial<Record<MasterColumn, number>>;
  /** Headers of the required columns that aren't there, e.g. ["In Bahrain", "Bahrain Type"]. */
  missing: string[];
}

/** Finds the columns in the header row (row 1); `headers[i]` is the text of the sheet's (i + 1)th column. */
export function mapMasterHeaders(headers: readonly (string | null | undefined)[]): MasterHeaderMap {
  const columns: Partial<Record<MasterColumn, number>> = {};
  headers.forEach((header, index) => {
    const column = header ? COLUMN_BY_HEADER.get(masterHeaderKey(header)) : undefined;
    if (column && columns[column] === undefined) columns[column] = index;
  });
  const missing = REQUIRED_MASTER_COLUMNS.filter((column) => columns[column] === undefined).map(
    (column) => MASTER_COLUMN_HEADERS[column]
  );
  return { columns, missing };
}

/** A cell as the reader hands it over: text, a number, a ticked/unticked box, or null when blank. */
export type MasterCellValue = string | number | boolean | null;

export interface MasterSheetRow {
  /** Excel row number (1-based, header is row 1). */
  row: number;
  cells: Partial<Record<MasterColumn, MasterCellValue>>;
}

/** One location's price for an imported test, in major units (e.g. 125.5). */
export type MasterSheetPrice = SupportTestImportItem["prices"][number];

/** A row that can be imported. */
export interface MasterSheetItem {
  /** Excel row number (1-based, header is row 1). */
  row: number;
  code: string;
  name: string;
  kind: "test" | "profile";
  /** "Profile" for the sheet's profiles, otherwise null. */
  category: string | null;
  /** The alias cell's text after "|" (e.g. "Includes 14: …"), or null. */
  description: string | null;
  /**
   * The alias cell's names, cleaned up and de-duplicated, without the test's own code and name. Candidates only:
   * the planner still holds back any that would change another test's search.
   */
  otherNames: string[];
  /** Sorted in LOCATION_CODES order; never empty. */
  prices: MasterSheetPrice[];
}

export interface MasterSheetResult {
  /** Data rows read (blank rows skipped). */
  rowCount: number;
  items: MasterSheetItem[];
  /** One per skipped row. */
  errors: SupportImportIssue[];
  warnings: SupportImportIssue[];
}

export interface MasterSheetOptions {
  /**
   * Each location's currency decimals (lib/pricing/money.ts: BHD 3, else 2): prices are rounded to them, as the
   * database stores them. A location left out keeps the file's decimals.
   */
  fractionDigits?: Partial<Record<LocationCode, number>>;
}

/** The add/edit form's limits too (lib/validation/support-test-schema.ts), so an imported test can be edited. */
export const SUPPORT_TEST_LIMITS = {
  code: 40,
  name: 200,
  description: 2000,
  otherName: 200,
  otherNames: 50,
  price: 1_000_000,
} as const;

// Decimals kept for a location whose currency isn't known: only binary noise such as 78.10000000000001 goes.
const FILE_DECIMALS = 6;

// Each country's columns, and its website country: KSA -> RUH + KHO, Dubai -> DUB, Bahrain -> BAH, the same
// mapping as the website's prices (WEBSITE_COUNTRY in lib/constants/locations.ts).
const COUNTRIES = [
  { label: "KSA", websiteCountry: "SA", offered: "inKsa", price: "priceKsa", type: "typeKsa" },
  { label: "Dubai", websiteCountry: "AE", offered: "inDubai", price: "priceDubai", type: "typeDubai" },
  { label: "Bahrain", websiteCountry: "BH", offered: "inBahrain", price: "priceBahrain", type: "typeBahrain" },
] as const;

function countryLocations(websiteCountry: string): LocationCode[] {
  return LOCATION_CODES.filter((code) => WEBSITE_COUNTRY[code] === websiteCountry);
}

/** "NA", "N/A", "-": nothing given. */
const NOT_GIVEN = /^(?:n\s*\/?\s*a|n\.a\.?|-+|–|—)$/i;

// Reviewer notes left in a name: brackets that ask for it to be confirmed or checked — "(please confirm)",
// "(to confirm)", "[confirm]", "(TBC)", "(to be confirmed)", "(No valid name - please check)". Whole words only, so
// real names keep "(Confirmatory)", "(confirmed by LC-MS)" and brackets like "25(OH)2D".
const REVIEWER_NOTE =
  /\s*[([][^()[\]]*?\b(?:(?:please|pls|kindly)\s+(?:confirm|check|verify)|(?:to|needs?\s+to)\s+(?:be\s+)?(?:confirm(?:ed)?|check(?:ed)?|verif(?:y|ied))|confirm|tbc)\b[^()[\]]*[)\]]/gi;

function cellText(value: MasterCellValue | undefined): string {
  return value === null || value === undefined ? "" : String(value).trim();
}

/** Runs of spaces, tabs and line breaks become one space. */
function tidy(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function withoutReviewerNotes(text: string): string {
  return tidy(text.replace(REVIEWER_NOTE, " "));
}

/**
 * Rounds to `digits` decimals in decimal terms, as Postgres round(numeric) does (1.005 -> 1.01, where binary
 * floating point would give 1.00).
 */
export function roundPrice(value: number, digits: number): number {
  const [mantissa, exponent = "0"] = String(value).split("e");
  const scaled = Math.round(Number(`${mantissa}e${Number(exponent) + digits}`));
  const [scaledMantissa, scaledExponent = "0"] = String(scaled).split("e");
  return Number(`${scaledMantissa}e${Number(scaledExponent) - digits}`);
}

type Offered = { kind: "yes" } | { kind: "no"; blank: boolean } | { kind: "unclear"; text: string };

/** "Yes"/"No", any case; blank (or NA) is No. A ticked box is Yes. */
function readOffered(value: MasterCellValue | undefined): Offered {
  if (typeof value === "boolean") return value ? { kind: "yes" } : { kind: "no", blank: false };
  const text = cellText(value);
  const key = text.toLowerCase();
  if (key === "yes" || key === "y" || key === "true" || key === "1") return { kind: "yes" };
  if (key === "") return { kind: "no", blank: true };
  if (key === "no" || key === "n" || key === "false" || key === "0" || NOT_GIVEN.test(key)) {
    return { kind: "no", blank: false };
  }
  return { kind: "unclear", text };
}

type PriceCell = { kind: "none" } | { kind: "number"; value: number } | { kind: "bad"; text: string };

/** A number, or numeric text ("125.50", "1,250", "SAR 78"); blank, "NA" and 0 are no price. */
function readPrice(value: MasterCellValue | undefined): PriceCell {
  let amount: number;
  if (typeof value === "number") {
    amount = value;
  } else {
    const text = cellText(value);
    if (text === "" || NOT_GIVEN.test(text)) return { kind: "none" };
    const plain = text
      .replace(/^(?:sar|aed|bhd)\s*|\s*(?:sar|aed|bhd)$/gi, "")
      .replace(/,(?=\d{3}(?!\d))/g, "")
      .replace(/\s+/g, "");
    if (typeof value === "boolean" || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(plain)) return { kind: "bad", text };
    amount = Number(plain);
  }
  if (amount === 0) return { kind: "none" };
  if (!Number.isFinite(amount) || amount < 0) return { kind: "bad", text: String(value) };
  return { kind: "number", value: amount };
}

type TypeCell = { kind: "none" } | { kind: "type"; serviceType: ServiceType } | { kind: "bad"; text: string };

/** IST = in-house, OST = outsourced ("Special" in the app); blank or "NA" is none. */
function readServiceType(value: MasterCellValue | undefined): TypeCell {
  const text = cellText(value);
  if (text === "" || NOT_GIVEN.test(text)) return { kind: "none" };
  const key = text.toLowerCase().replace(/[\s_-]+/g, "");
  if (key === "ist" || key === "inhouse") return { kind: "type", serviceType: "in_house" };
  if (key === "ost" || key === "outsource" || key === "outsourced" || key === "special") {
    return { kind: "type", serviceType: "outsource" };
  }
  return { kind: "bad", text };
}

const NAME_SEPARATORS = new Set([",", ";", "\n", "\r"]);
const DIGIT = /\d/;

/**
 * Splits the names before "|" on commas, semicolons and line breaks — but not inside brackets, so
 * "Elements (Toxic, Nutrient)" stays one name, nor at a comma between two digits, so "1,25-Dihydroxy Vitamin D"
 * does too. With unbalanced brackets, brackets are ignored. Parts come back as written (untrimmed, blanks kept).
 * The add/edit form (components/admin/support-tests/support-test-form.tsx) splits its "Other names" box with this
 * too, so a name imported from the sheet survives being saved from the form.
 */
export function splitOtherNames(text: string, respectBrackets = true): string[] {
  const chars = [...text];
  const names: string[] = [];
  let current = "";
  let depth = 0;
  chars.forEach((char, index) => {
    if (char === "(" || char === "[") depth += 1;
    else if ((char === ")" || char === "]") && depth > 0) depth -= 1;
    const partOfName =
      (respectBrackets && depth > 0) ||
      (char === "," && DIGIT.test(chars[index - 1] ?? "") && DIGIT.test(chars[index + 1] ?? ""));
    if (!partOfName && NAME_SEPARATORS.has(char)) {
      names.push(current);
      current = "";
    } else {
      current += char;
    }
  });
  names.push(current);
  return respectBrackets && depth !== 0 ? splitOtherNames(text, false) : names;
}

function isBlankRow(cells: MasterSheetRow["cells"]): boolean {
  return Object.values(cells).every((value) => typeof value !== "boolean" && cellText(value) === "");
}

const byLocationOrder = (a: MasterSheetPrice, b: MasterSheetPrice) =>
  LOCATION_CODES.indexOf(a.locationCode) - LOCATION_CODES.indexOf(b.locationCode);

/**
 * Reads the master sheet's rows into tests to import. Per row: code and name are required, and a code may appear
 * once (ignoring case); "Profile" in "Test / Profile" makes a profile; the alias cell is other names before "|"
 * and a description after it; each country marked Yes with a price becomes its location prices (KSA -> Riyadh and
 * Khobar), IST -> in-house and OST -> outsourced. A row with an error is skipped; anything doubtful is imported
 * the safe way with a warning.
 */
export function parseMasterRows(rows: readonly MasterSheetRow[], options: MasterSheetOptions = {}): MasterSheetResult {
  const items: MasterSheetItem[] = [];
  const errors: SupportImportIssue[] = [];
  const warnings: SupportImportIssue[] = [];
  const firstRowByCode = new Map<string, number>();
  const digitsFor = (location: LocationCode) => options.fractionDigits?.[location] ?? FILE_DECIMALS;
  let rowCount = 0;

  for (const { row, cells } of rows) {
    if (isBlankRow(cells)) continue;
    rowCount += 1;

    const code = cellText(cells.code);
    const rawName = tidy(cellText(cells.name));
    const issue = (message: string): SupportImportIssue => ({ row, code: code || null, message });
    const warn = (message: string) => warnings.push(issue(message));
    const skip = (message: string) => errors.push(issue(`${message} — row skipped`));

    // Every row with a code claims it, so a later row with the same code is the one skipped.
    const firstRow = code ? firstRowByCode.get(code.toUpperCase()) : undefined;
    if (code && firstRow === undefined) firstRowByCode.set(code.toUpperCase(), row);

    if (!code || !rawName) {
      skip(!code && !rawName ? "No Test Code or Test Name" : !code ? "No Test Code" : "No Test Name");
      continue;
    }
    if (firstRow !== undefined) {
      skip(`Test Code ${code} is already on row ${firstRow}`);
      continue;
    }
    if (code.length > SUPPORT_TEST_LIMITS.code) {
      skip(`Test Code is longer than ${SUPPORT_TEST_LIMITS.code} characters`);
      continue;
    }

    const name = withoutReviewerNotes(rawName);
    if (!name) {
      skip(`Test Name "${rawName}" is only a reviewer note`);
      continue;
    }
    if (name !== rawName) warn(`Removed the reviewer note from the test name "${rawName}" — read as "${name}"; check it`);
    if (name.length > SUPPORT_TEST_LIMITS.name) {
      skip(`Test Name is longer than ${SUPPORT_TEST_LIMITS.name} characters`);
      continue;
    }

    const kind = cellText(cells.kind).toLowerCase() === "profile" ? "profile" : "test";

    // Alias cell: names before the first "|", the description after it.
    const aliasCell = cellText(cells.otherNames);
    const pipe = aliasCell.indexOf("|");
    const namesText = pipe === -1 ? aliasCell : aliasCell.slice(0, pipe);
    const rawDescription = pipe === -1 ? "" : tidy(aliasCell.slice(pipe + 1));
    const description = withoutReviewerNotes(rawDescription);
    if (description !== rawDescription) warn("Removed a reviewer note from the description (after |); check it");
    if (description.length > SUPPORT_TEST_LIMITS.description) {
      skip(`The description (after |) is longer than ${SUPPORT_TEST_LIMITS.description} characters`);
      continue;
    }

    const prices: MasterSheetPrice[] = [];
    for (const country of COUNTRIES) {
      const offeredHeader = MASTER_COLUMN_HEADERS[country.offered];
      const offered = readOffered(cells[country.offered]);
      const price = readPrice(cells[country.price]);
      const type = readServiceType(cells[country.type]);

      if (offered.kind === "unclear") {
        warn(`${offeredHeader} is "${offered.text}", not Yes or No — not imported in ${country.label}; check it`);
        continue;
      }
      if (offered.kind === "no") {
        const given = [price.kind === "none" ? "" : "a price", type.kind === "none" ? "" : "a type"].filter(Boolean);
        if (given.length > 0) {
          warn(
            `${country.label} has ${given.join(" and ")} but ${offeredHeader} is ${offered.blank ? "blank" : "No"} — ` +
              "not imported there; check it"
          );
        }
        continue;
      }
      if (price.kind === "none") {
        warn(`${country.label} is marked Yes but has no price — not imported there`);
        continue;
      }
      if (price.kind === "bad") {
        warn(`${country.label} price "${price.text}" isn't a number above 0 — not imported there`);
        continue;
      }
      if (price.value > SUPPORT_TEST_LIMITS.price) {
        warn(`${country.label} price ${price.value} is more than ${SUPPORT_TEST_LIMITS.price} — not imported there`);
        continue;
      }
      const amounts = countryLocations(country.websiteCountry).map((locationCode) => ({
        locationCode,
        price: roundPrice(price.value, digitsFor(locationCode)),
      }));
      if (amounts.some((amount) => amount.price <= 0)) {
        warn(`${country.label} price ${price.value} rounds to 0 — not imported there`);
        continue;
      }

      let serviceType: ServiceType = "outsource";
      if (type.kind === "type") serviceType = type.serviceType;
      else if (type.kind === "none") warn(`${country.label} has a price but no IST/OST — imported as OST; check it`);
      else warn(`${country.label} type "${type.text}" isn't IST or OST — imported as OST; check it`);

      for (const amount of amounts) prices.push({ ...amount, serviceType });
    }
    if (prices.length === 0) {
      skip("Not offered anywhere: no country has In = Yes with a price");
      continue;
    }

    // Other names: cleaned, de-duplicated, and without the test's own code and name (search finds those anyway).
    const ownKeys = new Set([normalizeQuery(code), normalizeQuery(name)]);
    const seen = new Set<string>();
    const otherNames: string[] = [];
    for (const part of splitOtherNames(namesText)) {
      const raw = tidy(part);
      if (!raw) continue;
      const otherName = withoutReviewerNotes(raw);
      if (otherName !== raw) {
        warn(
          `Removed the reviewer note from "${raw}" — ` +
            (otherName ? `read as "${otherName}"; check it` : "nothing else is left, so it's left out")
        );
      }
      if (otherName.length > SUPPORT_TEST_LIMITS.otherName) {
        warn(`"${otherName.slice(0, 40)}…" is longer than ${SUPPORT_TEST_LIMITS.otherName} characters — left out`);
        continue;
      }
      const key = normalizeQuery(otherName);
      if (!key || ownKeys.has(key) || seen.has(key)) continue;
      seen.add(key);
      otherNames.push(otherName);
    }

    items.push({
      row,
      code,
      name,
      kind,
      category: kind === "profile" ? "Profile" : null,
      description: description || null,
      otherNames,
      prices: prices.sort(byLocationOrder),
    });
  }

  return { rowCount, items, errors, warnings };
}
