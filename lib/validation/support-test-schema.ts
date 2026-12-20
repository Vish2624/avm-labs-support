import { z } from "zod";
import { LOCATION_CODES } from "@/lib/constants/locations";
import { SERVICE_TYPES } from "@/lib/constants/service-types";
import { testTypeFromCategory } from "@/types/test";

// Admin > Support tests (app/api/admin/support-tests/*). The database functions check the same rules again
// (supabase/migrations/20261219120000_support_only_tests.sql); these give the admin a readable message first.

const optionalText = z.string().trim().max(500).optional().default("");

/**
 * A support test's id. z.guid(), not z.uuid(), like lib/validation/search-event-schema.ts: z.uuid()'s RFC version
 * check rejects fixed ids like 00000000-0000-0000-0000-000000000001.
 */
export const supportTestIdSchema = z.guid("Unknown test");

const locationCodeSchema = z.enum(LOCATION_CODES, "Unknown location");
// IST = in_house, OST = outsource.
const serviceTypeSchema = z.enum(SERVICE_TYPES, "Choose IST or OST");

/** Adding or editing one support-only test — what save_support_test() takes. Prices are major units (125.5). */
export const supportTestInputSchema = z.object({
  code: z.string().trim().min(1, "Code is required").max(40, "Code is too long"),
  name: z.string().trim().min(1, "Test name is required").max(200, "Test name is too long"),
  shortName: optionalText,
  category: optionalText.refine(
    (category) => testTypeFromCategory(category) === "test",
    "That category name is reserved — choose another"
  ),
  description: z.string().trim().max(2000, "About is too long").optional().default(""),
  sample: optionalText,
  active: z.boolean("Choose on or off").default(true),
  otherNames: z.array(z.string().trim().max(200, "An other name is too long")).max(50, "At most 50 other names").default([]),
  prices: z
    .array(
      z.object({
        locationCode: locationCodeSchema,
        price: z.coerce
          .number("Price must be a number")
          .positive("Price must be more than 0")
          .max(1_000_000, "Price is too high"),
        tat: z.string().trim().max(100, "Report time is too long").default(""),
        serviceType: serviceTypeSchema,
      })
    )
    .min(1, "Give a price for at least one location")
    .refine(
      (prices) => new Set(prices.map((price) => price.locationCode)).size === prices.length,
      "Each location can have only one price"
    ),
});

export type SupportTestInput = z.infer<typeof supportTestInputSchema>;

const setActiveFields = { active: z.boolean("Choose on or off") };
// No locationCodes = every location the test has a price at.
const setServiceTypeFields = {
  serviceType: serviceTypeSchema,
  locationCodes: z.array(locationCodeSchema).min(1, "Choose at least one location").optional(),
};

/** PATCH /api/admin/support-tests/[testId] with an action: switch one test on/off, or move it between IST and OST. */
export const supportTestActionSchema = z.discriminatedUnion(
  "action",
  [
    z.object({ action: z.literal("setActive"), ...setActiveFields }),
    z.object({ action: z.literal("setServiceType"), ...setServiceTypeFields }),
  ],
  "Unknown action"
);

export type SupportTestAction = z.infer<typeof supportTestActionSchema>;

const idsSchema = z.array(supportTestIdSchema).min(1, "Select at least one test").max(1000, "Select at most 1000 tests");

/** POST /api/admin/support-tests/bulk: the same actions on the selected tests. */
export const supportTestBulkSchema = z.discriminatedUnion(
  "action",
  [
    z.object({ action: z.literal("setActive"), ids: idsSchema, ...setActiveFields }),
    z.object({ action: z.literal("setServiceType"), ids: idsSchema, ...setServiceTypeFields }),
  ],
  "Unknown action"
);

export type SupportTestBulkInput = z.infer<typeof supportTestBulkSchema>;

/** PATCH /api/admin/support-tests/settings: the master switch. */
export const supportTestsMasterSchema = z.object({ enabled: z.boolean("enabled must be true or false") });
