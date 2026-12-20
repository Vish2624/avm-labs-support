"use client";

import { Fragment, memo } from "react";
import { GlobeIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { adminTableClass } from "@/components/admin/admin-ui";
import { cn } from "@/lib/utils";
import type { ServiceType } from "@/lib/constants/service-types";
import type { LocationCode } from "@/lib/constants/locations";
import type { Location } from "@/types/location";
import type { SupportTest } from "@/types/support-test";
import { TypeToggle, formatPrice, typeMixOf } from "./support-test-display";

export interface SupportTestRowActions {
  onSelect: (id: string, selected: boolean) => void;
  onSetActive: (test: SupportTest, active: boolean) => void;
  /** No location codes = every location. */
  onSetServiceType: (test: SupportTest, serviceType: ServiceType, locationCodes?: LocationCode[]) => void;
  onEdit: (test: SupportTest) => void;
  onDelete: (test: SupportTest) => void;
}

// The Support tests list: ~200 rows, so each row is memoised and only
// re-renders when its own test, selection or handlers change.
export function SupportTestsTable({
  tests,
  selectedIds,
  locationsByCode,
  onSelectAll,
  ...actions
}: SupportTestRowActions & {
  tests: SupportTest[];
  selectedIds: ReadonlySet<string>;
  locationsByCode: ReadonlyMap<LocationCode, Location>;
  onSelectAll: (selected: boolean) => void;
}) {
  let selectedShown = 0;
  for (const test of tests) if (selectedIds.has(test.id)) selectedShown += 1;
  const allSelected = tests.length > 0 && selectedShown === tests.length;

  return (
    <div className={cn(adminTableClass, "[&_td]:px-3 [&_th]:px-3")}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 pl-4!">
              <Checkbox
                checked={allSelected}
                indeterminate={selectedShown > 0 && !allSelected}
                onCheckedChange={(checked) => onSelectAll(checked)}
                aria-label="Select every test shown"
              />
            </TableHead>
            <TableHead>Test</TableHead>
            <TableHead>Price by location</TableHead>
            <TableHead>All locations</TableHead>
            <TableHead>On</TableHead>
            <TableHead className="pr-4!">
              <span className="sr-only">Edit or delete</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tests.map((test) => (
            <SupportTestRow
              key={test.id}
              test={test}
              selected={selectedIds.has(test.id)}
              locationsByCode={locationsByCode}
              {...actions}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const SupportTestRow = memo(function SupportTestRow({
  test,
  selected,
  locationsByCode,
  onSelect,
  onSetActive,
  onSetServiceType,
  onEdit,
  onDelete,
}: SupportTestRowActions & {
  test: SupportTest;
  selected: boolean;
  locationsByCode: ReadonlyMap<LocationCode, Location>;
}) {
  const mix = typeMixOf(test.prices);
  const isProfile = test.category?.trim().toLowerCase() === "profile";
  // Rows the team can't see right now (switched off, or the master switch is off) are dimmed;
  // the controls stay at full strength so they never look disabled.
  const dim = test.visible ? undefined : "opacity-55";
  const otherNames = test.otherNames.join(", ");

  return (
    <TableRow data-state={selected ? "selected" : undefined} className="data-[state=selected]:bg-primary/[0.05]">
      <TableCell className="w-10 pt-3.5! pl-4! align-top">
        <Checkbox
          checked={selected}
          onCheckedChange={(checked) => onSelect(test.id, checked)}
          aria-label={`Select ${test.name} (${test.code})`}
        />
      </TableCell>

      <TableCell className="min-w-56 align-top whitespace-normal">
        <div className={cn("flex flex-col gap-1", dim)}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 leading-snug">
            <span className="rounded-md bg-primary/8 px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-primary">
              {test.code}
            </span>
            <span className="font-semibold text-foreground">{test.name}</span>
            {isProfile ? (
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wide text-foreground/75 uppercase ring-1 ring-border">
                Profile
              </span>
            ) : null}
          </p>
          {test.websiteMatch ? (
            <p className="flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
              <GlobeIcon className="mt-px size-3.5 shrink-0" aria-hidden />
              <span>
                Same code as website test &ldquo;{test.websiteMatch.name}&rdquo; (
                {test.websiteMatch.live ? "live on the website" : "hidden on the website"})
              </span>
            </p>
          ) : null}
          {otherNames ? (
            <p className="line-clamp-2 text-xs leading-snug text-muted-foreground" title={otherNames}>
              <span className="font-semibold text-foreground/70">Also: </span>
              {otherNames}
            </p>
          ) : null}
        </div>
      </TableCell>

      <TableCell className="align-top">
        {test.prices.length === 0 ? (
          <span className="text-xs text-muted-foreground">No prices</span>
        ) : (
          <div className="grid grid-cols-[auto_auto_auto] items-center justify-start gap-x-2.5 gap-y-1">
            {test.prices.map((price) => {
              const location = locationsByCode.get(price.locationCode);
              const place = location?.name ?? price.locationCode;
              return (
                <Fragment key={price.locationCode}>
                  <span className={cn("text-xs text-muted-foreground", dim)}>{place}</span>
                  <span
                    className={cn("text-right text-[13px] font-semibold tabular-nums", dim)}
                    title={price.tat ? `Report time: ${price.tat}` : "No report time set"}
                  >
                    {formatPrice(price.price, location?.currencyCode)}
                  </span>
                  <TypeToggle
                    size="xs"
                    value={price.serviceType}
                    scope={place}
                    groupLabel={`${test.code} at ${place}`}
                    onChange={(type) => onSetServiceType(test, type, [price.locationCode])}
                  />
                </Fragment>
              );
            })}
          </div>
        )}
      </TableCell>

      <TableCell className="pt-2! align-top">
        <div className="flex flex-col items-start gap-1">
          <TypeToggle
            value={mix === "in_house" || mix === "outsource" ? mix : null}
            scope="every location"
            groupLabel={`${test.code} at every location`}
            onChange={(type) => onSetServiceType(test, type)}
          />
          {mix === "mixed" ? (
            <span className="pl-1.5 text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
              Mixed
            </span>
          ) : null}
        </div>
      </TableCell>

      <TableCell className="align-top">
        <Switch
          checked={test.enabled}
          onCheckedChange={(checked) => onSetActive(test, checked)}
          aria-label={`${test.name} (${test.code}) on or off`}
        />
      </TableCell>

      <TableCell className="pt-2! pr-4! align-top">
        <div className="flex justify-end gap-0.5">
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-lg text-muted-foreground hover:text-foreground"
            aria-label={`Edit ${test.name} (${test.code})`}
            title="Edit"
            onClick={() => onEdit(test)}
          >
            <PencilIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
            aria-label={`Delete ${test.name} (${test.code})`}
            title="Delete"
            onClick={() => onDelete(test)}
          >
            <Trash2Icon />
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
});
