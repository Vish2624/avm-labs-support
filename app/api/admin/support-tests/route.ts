import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/auth/permissions";
import { recordAuditLog } from "@/lib/database/audit-log";
import { getSupportTestsMasterEnabled, listSupportTests, saveSupportTest } from "@/lib/database/support-tests";
import { supportTestInputSchema } from "@/lib/validation/support-test-schema";
import type { SupportTestsResponse } from "@/types/support-test";

// Admin > Support tests: every support-only test (on or off) with the master switch, and adding one.
export async function GET() {
  await requireAdmin();

  try {
    const [tests, enabled] = await Promise.all([listSupportTests(), getSupportTestsMasterEnabled()]);
    return NextResponse.json({ tests, enabled } satisfies SupportTestsResponse);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const user = await requireAdmin();

  const body = await request.json().catch(() => null);
  const parsed = supportTestInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid input" }, { status: 400 });
  }

  try {
    const id = await saveSupportTest(null, parsed.data);
    // Best-effort, like every audit entry — the test is already saved.
    await recordAuditLog({
      userId: user.id,
      action: "create_support_test",
      entity: "tests",
      entityId: id,
      newValue: parsed.data,
    }).catch(() => {});
    return NextResponse.json({ id });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 400 });
  }
}
