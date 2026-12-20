import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/database/audit-log";
import { setSupportTestsMaster } from "@/lib/database/support-tests";
import { supportTestsMasterSchema } from "@/lib/validation/support-test-schema";

// The master switch: { enabled: boolean } shows (with their own switches) or hides every support-only test.
export async function PATCH(request: Request) {
  const user = await requireAdmin();

  const body = await request.json().catch(() => null);
  const parsed = supportTestsMasterSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const { enabled } = parsed.data;

  try {
    await setSupportTestsMaster(enabled);
    // Best-effort, like every audit entry — the switch has already moved.
    await recordAuditLog({
      userId: user.id,
      action: enabled ? "enable_support_tests" : "disable_support_tests",
      entity: "support_catalog_settings",
    }).catch(() => {});
    return NextResponse.json({ enabled });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
