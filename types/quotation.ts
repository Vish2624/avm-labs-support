import type { Money } from "@/lib/pricing/money";
import type { ServiceType } from "@/lib/constants/service-types";
import type { AvailabilityStatus } from "@/lib/constants/availability";
import type { ProfileSize, ProfileTestSummary } from "@/types/profile";

/**
 * Fields every quotation line carries, whether it's a single test or a
 * package. Every value is copied from a verified database record at the
 * time it was added — never freehand text.
 */
interface QuotationLineBase {
  code: string;
  name: string;
  price: Money;
  tatText: string;
  serviceType: ServiceType;
  availability: AvailabilityStatus;
  /**
   * Its sample type as VSoft has it ("SERUM", "EDTA whole blood"), for the
   * team's WOE copy only. Added when the quote is put together; missing when
   * the team's list has none.
   */
  sampleType?: string | null;
}

/** A single test, priced from its current `test_prices` row. */
export interface QuotationTestLine extends QuotationLineBase {
  kind: "test";
  testId: string;
  /**
   * The parameters the customer asked for that this test includes ("MCV,
   * hematocrit, hemoglobin" -> the Complete Blood Count), shown under it on
   * the quote and in the reply ("Includes: ..."). Missing when it was asked
   * for by its own name.
   */
  includedParameters?: string[];
}

/**
 * A package (profile), priced at its fixed `profile_prices` bundle price —
 * never computed from its component tests' prices.
 */
export interface QuotationPackageLine extends QuotationLineBase {
  kind: "package";
  profileId: string;
  tests: ProfileTestSummary[];
  /** Its size as the website shows it ("66 parameters"); missing on quotes saved before it was added. */
  size?: ProfileSize | null;
}

export type QuotationLineItem = QuotationTestLine | QuotationPackageLine;

/** Stable React key / identity for a line, unique across both kinds. */
export function lineItemKey(item: QuotationLineItem): string {
  return item.kind === "test" ? `test:${item.testId}` : `package:${item.profileId}`;
}

export interface Quotation {
  locationId: string;
  lineItems: QuotationLineItem[];
  total: Money;
  /** Optional customer first name for the reply's greeting. */
  customerName?: string;
  /**
   * A profile on it is priced at or above the location's free home collection
   * limit: the quote gets free home collection.
   */
  freeHomeCollection?: boolean;
}
