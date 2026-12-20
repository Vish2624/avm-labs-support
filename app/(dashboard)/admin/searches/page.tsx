import { SearchXIcon } from "lucide-react";
import { listAllTests } from "@/lib/database/tests";
import { SearchesClient, type SearchesTab } from "@/components/admin/searches/searches-client";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { pickTab } from "@/lib/utils/url-tab";

const SEARCHES_TABS: readonly SearchesTab[] = ["missed", "misranked"];

// Missed searches — what agents searched for and didn't find, turned into
// aliases so the next search for it works.
export default async function MissedSearchesPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const [tests, { tab }] = await Promise.all([listAllTests(), searchParams]);

  return (
    <>
      <AdminPageHeader
        icon={SearchXIcon}
        title="Missed searches"
        description="Searches from the last 90 days that found nothing, or where agents picked a test below the top result. Add an alias and the next search for it finds the right test."
      />

      <SearchesClient tests={tests} initialTab={pickTab(tab, SEARCHES_TABS, "missed")} />
    </>
  );
}
