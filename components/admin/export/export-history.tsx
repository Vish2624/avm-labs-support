import { FileSpreadsheetIcon, InboxIcon } from "lucide-react";
import { AdminEmpty } from "@/components/admin/admin-ui";
import type { AuditLogEntry } from "@/types/import";

const ACTION_LABELS: Record<string, string> = {
  export_tests: "Test catalog",
  export_prices: "Price list",
};

// Past exports — sourced from audit_log (every export records an entry
// there), not a separate tracking system.
export function ExportHistory({ entries }: { entries: AuditLogEntry[] }) {
  if (entries.length === 0) {
    return <AdminEmpty icon={InboxIcon} title="No exports yet." />;
  }

  return (
    <ul className="flex flex-col text-sm">
      {entries.map((entry) => (
        <li
          key={entry.id}
          className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/50"
        >
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-success/12 text-success-foreground">
            <FileSpreadsheetIcon className="size-4" aria-hidden />
          </span>
          <span className="flex-1 font-semibold">{ACTION_LABELS[entry.action] ?? entry.action}</span>
          <span className="text-[12.5px] text-muted-foreground tabular-nums">
            {new Date(entry.createdAt).toLocaleString()}
          </span>
        </li>
      ))}
    </ul>
  );
}
