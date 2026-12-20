import { HistoryIcon, DownloadIcon } from "lucide-react";
import { listActiveLocations } from "@/lib/database/locations";
import { listAuditLogEntries } from "@/lib/database/audit-log";
import { ExportOptions } from "@/components/admin/export/export-options";
import { ExportHistory } from "@/components/admin/export/export-history";
import { AdminCard, AdminPageHeader } from "@/components/admin/admin-ui";

// Export — Download current active data as .xlsx: test catalog or a
// location's price list. Always built fresh from the database, never from
// a past upload.
export default async function ExportPage() {
  const [locations, testExports, priceExports] = await Promise.all([
    listActiveLocations(),
    listAuditLogEntries({ action: "export_tests", limit: 10 }),
    listAuditLogEntries({ action: "export_prices", limit: 10 }),
  ]);

  const recentExports = [...testExports, ...priceExports]
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 10);

  return (
    <>
      <AdminPageHeader icon={DownloadIcon} title="Export" description="Download current active data as .xlsx." />

      <ExportOptions locations={locations} />

      <AdminCard icon={HistoryIcon} title="Recent exports" bodyClassName="p-2 md:p-2">
        <ExportHistory entries={recentExports} />
      </AdminCard>
    </>
  );
}
