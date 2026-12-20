"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { ALIAS_TYPE_LABELS } from "@/lib/constants/alias-types";
import { TagsIcon } from "lucide-react";
import { AdminEmpty, adminCardClass, adminRowButtonClass, adminTableClass } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import type { AliasWithTest } from "@/lib/database/aliases";

// Test alias list — every admin-curated alternative/misspelled/customer
// term mapped to a catalog test.
export function AliasTable({
  aliases,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  aliases: AliasWithTest[];
  onEdit: (alias: AliasWithTest) => void;
  onToggleActive: (alias: AliasWithTest, active: boolean) => void;
  onDelete: (alias: AliasWithTest) => void;
}) {
  if (aliases.length === 0) {
    return (
      <div className={adminCardClass}>
        <AdminEmpty icon={TagsIcon} title="No aliases yet." />
      </div>
    );
  }

  return (
    <div className={adminTableClass}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Alias</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Confidence</TableHead>
            <TableHead>Test</TableHead>
            <TableHead>Active</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {aliases.map((alias) => (
            <TableRow key={alias.id}>
              <TableCell className="font-semibold">{alias.alias}</TableCell>
              <TableCell>
                <Badge variant="outline" className="rounded-md bg-muted/50 text-[10.5px] font-semibold tracking-wide">
                  {ALIAS_TYPE_LABELS[alias.aliasType]}
                </Badge>
              </TableCell>
              <TableCell className="font-semibold tabular-nums text-muted-foreground">{alias.confidence}</TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  <span className="rounded-md bg-primary/8 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-primary">
                    {alias.testCode}
                  </span>
                  <span>{alias.testOfficialName}</span>
                </span>
              </TableCell>
              <TableCell>
                <Switch checked={alias.active} onCheckedChange={(checked) => onToggleActive(alias, checked)} />
              </TableCell>
              <TableCell>
                <div className="flex justify-end gap-1.5">
                  <Button size="sm" variant="outline" className={adminRowButtonClass} onClick={() => onEdit(alias)}>
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={cn(adminRowButtonClass, "text-muted-foreground hover:bg-destructive/10 hover:text-destructive")}
                    onClick={() => onDelete(alias)}
                  >
                    Delete
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
