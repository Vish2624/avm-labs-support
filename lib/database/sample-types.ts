import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cachedCatalogRead } from "./catalog-cache";

/**
 * The team's VSoft sample types (`support_sample_types`), one per test or
 * profile code: "SERUM", "EDTA whole blood", "SERUM + EDTA whole blood +
 * URINE". Kept apart from `tests`/`profiles`, so a website push never
 * changes them. Shown on the WOE copy and given to the AI assistant.
 */

interface SampleTypeRow {
  code: string;
  sample_type: string;
}

/** The upper-cased code a sample type is looked up by. */
export const sampleTypeKey = (code: string) => code.trim().toUpperCase();

/**
 * Every code's sample type, keyed by upper-cased code. Empty, never an
 * error, when the table can't be read — the WOE and the assistant then just
 * go without sample types.
 */
export function loadSampleTypes(): Promise<Record<string, string>> {
  return cachedCatalogRead("sample-types", async () => {
    const supabase = createAdminClient();
    const { data, error } = await supabase.from("support_sample_types").select("code, sample_type").limit(5000);
    if (error) {
      console.error("Sample types could not be read:", error.message);
      return {};
    }
    return Object.fromEntries(
      ((data ?? []) as SampleTypeRow[])
        .filter((row) => row.sample_type?.trim())
        .map((row) => [sampleTypeKey(row.code), row.sample_type.trim()])
    );
  });
}
