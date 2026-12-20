import { FlaskConicalIcon } from "lucide-react";
import { listActiveLocations } from "@/lib/database/locations";
import { LOCATION_CODES } from "@/lib/constants/locations";
import { SupportTestsClient } from "@/components/admin/support-tests/support-tests-client";
import { AdminPageHeader } from "@/components/admin/admin-ui";

// Support tests — the IST (in-house) and OST (outsourced) tests the team sells
// that the website doesn't show. Only here: a website push never changes them,
// and they're never added to a profile. The master switch hides them all from
// the team at once; it starts off.
export default async function SupportTestsPage() {
  const locations = await listActiveLocations();
  // Same order as each test's prices (LOCATION_CODES), so the list, the form and the import line up.
  const ordered = [...locations].sort((a, b) => LOCATION_CODES.indexOf(a.code) - LOCATION_CODES.indexOf(b.code));

  return (
    <>
      <AdminPageHeader
        icon={FlaskConicalIcon}
        title="Support tests"
        description="Tests the support team offers that the website doesn't show — imported from the team's master Excel or added here. IST tests are done in-house, OST tests are outsourced, set per location. The website's own tests and profiles aren't changed here, and a website push never changes these."
      />

      <SupportTestsClient locations={ordered} />
    </>
  );
}
