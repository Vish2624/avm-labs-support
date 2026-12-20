import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/database/audit-log";
import {
  deleteSupportTest,
  saveSupportTest,
  setSupportTestsEnabled,
  setSupportTestsServiceType,
} from "@/lib/database/support-tests";
import {
  supportTestActionSchema,
  supportTestIdSchema,
  supportTestInputSchema,
} from "@/lib/validation/support-test-schema";

type Context = { params: Promise<{ testId: string }> };

// A whole test (SupportTestInput) never has an "action" key, so any body with one is an action — an unknown action
// is answered "Unknown action", not with the whole-test form's first complaint.
const isAction = (body: unknown) => typeof body === "object" && body !== null && "action" in body;

// Body is one of:
//   { action: "setActive", active }                        -> the test's own switch
//   { action: "setServiceType", serviceType, locationCodes? } -> IST/OST at those locations (none = every location)
//   the whole test (SupportTestInput)                       -> replaces it
// Answers { ok: true, changed? } — changed is how many tests / location prices an action changed.
export async function PATCH(request: Request, { params }: Context) {
  const user = await requireAdmin();
  const { testId } = await params;
  if (!supportTestIdSchema.safeParse(testId).success) {
    return NextResponse.json({ error: "Unknown test" }, { status: 400 });
  }
  const body = await request.json().catch(() => null);

  try {
    if (isAction(body)) {
      const parsed = supportTestActionSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
      }
      const action = parsed.data;

      if (action.action === "setActive") {
        const changed = await setSupportTestsEnabled([testId], action.active);
        // Best-effort, like every audit entry — the change has already landed.
        await recordAuditLog({
          userId: user.id,
          action: action.active ? "activate_support_test" : "deactivate_support_test",
          entity: "tests",
          entityId: testId,
        }).catch(() => {});
        return NextResponse.json({ ok: true, changed });
      }

      const changed = await setSupportTestsServiceType([testId], action.serviceType, action.locationCodes);
      await recordAuditLog({
        userId: user.id,
        action: "set_support_test_service_type",
        entity: "tests",
        entityId: testId,
        newValue: { serviceType: action.serviceType, locationCodes: action.locationCodes ?? null, changed },
      }).catch(() => {});
      return NextResponse.json({ ok: true, changed });
    }

    const parsed = supportTestInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
    }

    await saveSupportTest(testId, parsed.data);
    await recordAuditLog({
      userId: user.id,
      action: "update_support_test",
      entity: "tests",
      entityId: testId,
      newValue: parsed.data,
    }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  const user = await requireAdmin();
  const { testId } = await params;
  if (!supportTestIdSchema.safeParse(testId).success) {
    return NextResponse.json({ error: "Unknown test" }, { status: 400 });
  }

  try {
    await deleteSupportTest(testId);
    await recordAuditLog({ userId: user.id, action: "delete_support_test", entity: "tests", entityId: testId }).catch(
      () => {}
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
