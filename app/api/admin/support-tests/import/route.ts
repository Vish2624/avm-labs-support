import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/database/audit-log";
import { importSupportTests } from "@/lib/database/support-tests";
import { planSupportTestImport } from "@/lib/imports/support-tests/plan-import";
import type { SupportImportPreview, SupportImportResult } from "@/types/support-test";

const modeSchema = z.enum(["preview", "apply"], 'mode must be "preview" or "apply"').default("preview");

// Support-only tests from the team's master Excel (multipart: file + mode). mode=preview only reports what would
// change (SupportImportPreview); mode=apply re-reads the same file, re-plans and imports every new or changed row
// in one transaction (SupportImportResult). Stateless on purpose, like the aliases import: nothing is staged
// between the two calls.
export async function POST(request: NextRequest) {
  const user = await requireAdmin();

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!formData || !(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Choose the master Excel file (.xlsx) to import" }, { status: 400 });
  }
  const mode = modeSchema.safeParse(formData.get("mode") ?? undefined);
  if (!mode.success) {
    return NextResponse.json({ error: mode.error.issues[0]?.message ?? "Invalid mode" }, { status: 400 });
  }

  try {
    const plan = await planSupportTestImport(Buffer.from(await file.arrayBuffer()), file.name);
    if (mode.data === "preview") return NextResponse.json(plan.preview satisfies SupportImportPreview);

    if (plan.items.length === 0) {
      const { unchanged, errors } = plan.preview.counts;
      return NextResponse.json(
        { error: `Nothing to import: ${unchanged} unchanged, ${errors} with errors.` },
        { status: 400 }
      );
    }

    const { added, updated } = await importSupportTests(plan.items);
    const { counts, rowCount, sheetName } = plan.preview;
    // Best-effort, like every audit entry — the tests are already saved.
    await recordAuditLog({
      userId: user.id,
      action: "import_support_tests",
      entity: "tests",
      newValue: {
        fileName: file.name,
        sheetName,
        rowCount,
        added,
        updated,
        unchanged: counts.unchanged,
        errors: counts.errors,
        warnings: counts.warnings,
        heldBackNames: counts.heldBackNames,
      },
    }).catch(() => {});
    return NextResponse.json({ added, updated, preview: plan.preview } satisfies SupportImportResult);
  } catch (error) {
    // A file that can't be read (ExcelParseError) and the database's own refusals are both readable messages.
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
