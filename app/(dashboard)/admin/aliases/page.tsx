import { TagsIcon } from "lucide-react";
import { listAllTests } from "@/lib/database/tests";
import { AliasesClient } from "@/components/admin/aliases/aliases-client";
import { AdminPageHeader } from "@/components/admin/admin-ui";

// Aliases — Manage alternative/misspelled/customer terminology mapped to
// AVM tests.
export default async function AliasesPage() {
  const tests = await listAllTests();

  return (
    <>
      <AdminPageHeader
        icon={TagsIcon}
        title="Aliases"
        description="Curate alternative/misspelled/customer terminology mapped to catalog tests."
      />

      <AliasesClient tests={tests} />
    </>
  );
}
