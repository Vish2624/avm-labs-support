// Support-only tests: tests the support team sells that the website doesn't list (or lists but hides).
// Added, imported from the team's master Excel and edited in Admin > Support tests; a website push never
// touches them (supabase/migrations/20261219120000_support_only_tests.sql).
import type { ServiceType } from "@/lib/constants/service-types";
import type { LocationCode } from "@/lib/constants/locations";

/** One location's price for a support-only test, in major units (e.g. 125.5). */
export interface SupportTestPrice {
  locationCode: LocationCode;
  price: number;
  /** Report time; "" when not set. */
  tat: string;
  /** IST = "in_house", OST = "outsource" — per location. */
  serviceType: ServiceType;
}

/** A website test with the same code as a support test (hidden on the website, usually). */
export interface SupportTestWebsiteMatch {
  code: string;
  name: string;
  /** Live (shown to the team) on the website. */
  live: boolean;
}

export interface SupportTest {
  id: string;
  code: string;
  name: string;
  shortName: string | null;
  /** "Profile" for the Excel's profiles; otherwise usually null. */
  category: string | null;
  description: string | null;
  sample: string | null;
  /** The test's own on/off switch (tests.support_enabled). */
  enabled: boolean;
  /** What the team sees right now (tests.active = enabled AND master switch). */
  visible: boolean;
  /** Search names (aliases with source 'support'), sorted A–Z. */
  otherNames: string[];
  /** Sorted in LOCATION_CODES order. */
  prices: SupportTestPrice[];
  websiteMatch: SupportTestWebsiteMatch | null;
  updatedAt: string;
}

export interface SupportTestsResponse {
  tests: SupportTest[];
  /** The master switch. */
  enabled: boolean;
}

/** What import_support_tests() takes per test — prices without "tat" keep the current report time. */
export interface SupportTestImportItem {
  code: string;
  name: string;
  category: string | null;
  description: string | null;
  otherNames: string[];
  prices: { locationCode: LocationCode; price: number; serviceType: ServiceType }[];
}

export interface SupportImportIssue {
  /** Excel row number (1-based, header is row 1). */
  row: number;
  code: string | null;
  message: string;
}

export interface SupportImportRowSummary {
  row: number;
  code: string;
  name: string;
  kind: "test" | "profile";
  status: "new" | "update" | "unchanged";
  prices: { locationCode: LocationCode; price: number; serviceType: ServiceType }[];
  otherNames: string[];
  /** Aliases from the file that were not imported, with the reason. */
  heldBack: { name: string; reason: string }[];
  websiteMatch: SupportTestWebsiteMatch | null;
}

export interface SupportImportPreview {
  fileName: string;
  sheetName: string;
  /** Data rows read (blank rows skipped). */
  rowCount: number;
  rows: SupportImportRowSummary[];
  counts: { new: number; update: number; unchanged: number; errors: number; warnings: number; heldBackNames: number };
  errors: SupportImportIssue[];
  warnings: SupportImportIssue[];
}

export interface SupportImportResult {
  added: number;
  updated: number;
  preview: SupportImportPreview;
}
