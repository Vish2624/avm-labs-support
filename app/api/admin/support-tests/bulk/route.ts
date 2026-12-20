import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/database/audit-log";
import { setSupportTestsEnabled, setSupportTestsServiceType } from "@/lib/database/support-tests";
import { supportTestBulkSchema } from "@/lib/validation/support-test-schema";

// The selected rows of Admin > Support tests at once:
//   { action: "setActive", ids, active }                        -> switch them on or off
//   { action: "setServiceType", ids, serviceType, locationCodes? } -> move them to IST/OST (no codes = every location)
// Answers { changed } — how many tests (setActive) or location prices (setServiceType) changed.
export async function POST(request: NextRequest) {
  const user = await requireAdmin();

  const body = await request.json().catch(() => null);
  const parsed = supportTestBulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }
  const input = parsed.data;

  try {
    let changed: number;
    let auditAction: string;
    if (input.action === "setActive") {
      changed = await setSupportTestsEnabled(input.ids, input.active);
      auditAction = input.active ? "activate_support_tests" : "deactivate_support_tests";
    } else {
      changed = await setSupportTestsServiceType(input.ids, input.serviceType, input.locationCodes);
      auditAction = "set_support_tests_service_type";
    }

    // Best-effort, like every audit entry — the change has already landed.
    await recordAuditLog({ userId: user.id, action: auditAction, entity: "tests", newValue: { ...input, changed } }).catch(
      () => {}
    );
    return NextResponse.json({ changed });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
