/**
 * Type-level constant only. The authoritative list of active locations —
 * name, currency, timezone, active flag — lives in the `locations` table.
 * Never hardcode location records in application code; this exists purely
 * so code can type-check against the known location codes.
 */
export const LOCATION_CODES = ["DUB", "RUH", "KHO", "BAH"] as const;

export type LocationCode = (typeof LOCATION_CODES)[number];

/**
 * The website country each location takes its prices and rules from. Same
 * mapping as apply_website_catalog() (supabase/migrations/20261115120000_website_catalog.sql).
 */
export const WEBSITE_COUNTRY: Record<LocationCode, string> = { DUB: "AE", RUH: "SA", KHO: "SA", BAH: "BH" };

export function isLocationCode(value: string): value is LocationCode {
  return (LOCATION_CODES as readonly string[]).includes(value);
}
