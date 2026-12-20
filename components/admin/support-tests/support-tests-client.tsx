"use client";

import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { FlaskConicalIcon, RotateCwIcon, SearchXIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminEmpty, adminCardClass, adminSecondaryButtonClass } from "@/components/admin/admin-ui";
import { normalizeQuery } from "@/lib/search/matching/normalize-query";
import type { LocationCode } from "@/lib/constants/locations";
import type { ServiceType } from "@/lib/constants/service-types";
import { fetcher } from "@/lib/utils/fetcher";
import { cn } from "@/lib/utils";
import type { Location } from "@/types/location";
import type { SupportTest, SupportTestsResponse } from "@/types/support-test";
import type {
  SupportTestAction,
  SupportTestBulkInput,
  SupportTestInput,
} from "@/lib/validation/support-test-schema";
import { SupportBulkBar } from "./support-bulk-bar";
import { SupportImportDialog } from "./support-import-dialog";
import { SupportMasterCard, type SupportTestCounts } from "./support-master-card";
import { TYPE_LABELS, typeMixOf, type TypeMix } from "./support-test-display";
import { SupportTestForm } from "./support-test-form";
import { SupportTestsTable } from "./support-tests-table";
import { SupportTestsToolbar, type StateFilter, type TypeFilter } from "./support-tests-toolbar";

const API = "/api/admin/support-tests";
const NO_TESTS: SupportTest[] = [];
const NO_IDS: ReadonlySet<string> = new Set();
const EMPTY_RESPONSE: SupportTestsResponse = { tests: [], enabled: false };

/** A test with what the filters need, worked out once per load rather than on every keystroke. */
interface IndexedTest {
  test: SupportTest;
  mix: TypeMix;
  /** Code, name, short name and other names, lower-cased. */
  fields: string[];
  /** The same through normalizeQuery(), so "25-OH" finds "25 OH". */
  normalized: string[];
}

async function send<T = unknown>(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error ?? "Something went wrong — please try again.");
  return result as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Something went wrong — please try again.";
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** `change` applied to the tests in `ids`; every other test keeps its object, so its row doesn't re-render. */
function updateTests(
  data: SupportTestsResponse,
  ids: readonly string[],
  change: (test: SupportTest) => SupportTest
): SupportTestsResponse {
  const targets = new Set(ids);
  return { ...data, tests: data.tests.map((test) => (targets.has(test.id) ? change(test) : test)) };
}

/** The test moved to `serviceType` at `locationCodes` (none = every location). */
function moveTest(test: SupportTest, serviceType: ServiceType, locationCodes?: readonly LocationCode[]): SupportTest {
  return {
    ...test,
    prices: test.prices.map((price) =>
      !locationCodes || locationCodes.includes(price.locationCode) ? { ...price, serviceType } : price
    ),
  };
}

// Admin > Support tests: the master switch, the list (search, IST/OST and
// on/off filters, per-location and whole-test IST/OST moves, on/off switches),
// bulk actions on ticked rows, add/edit, delete and the master Excel import.
// Every change shows at once (optimistic) and then re-reads the list.
export function SupportTestsClient({ locations }: { locations: Location[] }) {
  const { data, error, mutate } = useSWR<SupportTestsResponse>(API, fetcher);
  const tests = data?.tests ?? NO_TESTS;
  const masterOn = data?.enabled ?? false;

  const locationsByCode = useMemo(
    () => new Map(locations.map((location) => [location.code, location] as const)),
    [locations]
  );

  // ---- Search and filters ----------------------------------------------------
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [stateFilter, setStateFilter] = useState<StateFilter>("all");

  const indexed = useMemo<IndexedTest[]>(
    () =>
      tests.map((test) => {
        const fields = [test.code, test.name, test.shortName ?? "", ...test.otherNames].filter(Boolean);
        return {
          test,
          mix: typeMixOf(test.prices),
          fields: fields.map((field) => field.toLowerCase()),
          normalized: fields.map((field) => normalizeQuery(field)),
        };
      }),
    [tests]
  );

  const counts = useMemo<SupportTestCounts>(() => {
    const result: SupportTestCounts = { total: indexed.length, on: 0, ist: 0, ost: 0, mixed: 0 };
    for (const { test, mix } of indexed) {
      if (test.enabled) result.on += 1;
      if (mix === "in_house") result.ist += 1;
      else if (mix === "outsource") result.ost += 1;
      else if (mix === "mixed") result.mixed += 1;
    }
    return result;
  }, [indexed]);

  const filtered = useMemo(() => {
    const raw = deferredQuery.trim().toLowerCase();
    const normalized = raw ? normalizeQuery(raw) : "";
    return indexed
      .filter(({ test, mix, fields, normalized: normalizedFields }) => {
        if (typeFilter !== "all" && mix !== typeFilter) return false;
        if (stateFilter === "on" && !test.enabled) return false;
        if (stateFilter === "off" && test.enabled) return false;
        if (!raw) return true;
        return (
          fields.some((field) => field.includes(raw)) ||
          (normalized !== "" && normalizedFields.some((field) => field.includes(normalized)))
        );
      })
      .map(({ test }) => test);
  }, [indexed, deferredQuery, typeFilter, stateFilter]);

  // ---- Selection ---------------------------------------------------------------
  // Only rows on screen stay ticked: a search, a filter or a move that hides a row unticks it, so a bulk action
  // never reaches a test the admin can't see.
  const [selected, setSelected] = useState<ReadonlySet<string>>(NO_IDS);
  const [selectionView, setSelectionView] = useState(filtered);
  if (selectionView !== filtered) {
    setSelectionView(filtered);
    if (selected.size > 0) {
      const shown = new Set(filtered.map((test) => test.id));
      if ([...selected].some((id) => !shown.has(id))) {
        setSelected(new Set([...selected].filter((id) => shown.has(id))));
      }
    }
  }

  const handleSelect = useCallback((id: string, isSelected: boolean) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (isSelected) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  function handleSelectAll(isSelected: boolean) {
    setSelected(isSelected ? new Set(filtered.map((test) => test.id)) : NO_IDS);
  }

  // ---- Writes ----------------------------------------------------------------------
  // Requests go out one at a time, in the order they were made, so quick clicks can't land out of order. Each
  // shows its change at once (optimistic), rolls back if it fails, and re-reads the list when done.
  const writeQueue = useRef<Promise<unknown>>(Promise.resolve());

  const runWrite = useCallback(
    async <T,>(
      request: () => Promise<T>,
      optimistic?: (data: SupportTestsResponse) => SupportTestsResponse
    ): Promise<{ value: T } | null> => {
      const queued = writeQueue.current.then(request);
      writeQueue.current = queued.catch(() => undefined);
      let value: T | undefined;
      try {
        await mutate(
          queued.then((result) => {
            value = result;
            return undefined;
          }),
          {
            optimisticData: optimistic
              ? (current, displayed) => optimistic(displayed ?? current ?? EMPTY_RESPONSE)
              : undefined,
            rollbackOnError: true,
            populateCache: false,
            revalidate: true,
          }
        );
        return { value: value as T };
      } catch (writeError) {
        toast.error(errorMessage(writeError));
        return null;
      }
    },
    [mutate]
  );

  const handleSetActive = useCallback(
    (test: SupportTest, active: boolean) => {
      const body: SupportTestAction = { action: "setActive", active };
      void runWrite(
        () => send(`${API}/${test.id}`, "PATCH", body),
        (current) =>
          updateTests(current, [test.id], (entry) => ({ ...entry, enabled: active, visible: active && current.enabled }))
      );
    },
    [runWrite]
  );

  const handleSetServiceType = useCallback(
    (test: SupportTest, serviceType: ServiceType, locationCodes?: LocationCode[]) => {
      const body: SupportTestAction = { action: "setServiceType", serviceType, locationCodes };
      void runWrite(
        () => send(`${API}/${test.id}`, "PATCH", body),
        (current) => updateTests(current, [test.id], (entry) => moveTest(entry, serviceType, locationCodes))
      );
    },
    [runWrite]
  );

  async function handleMasterChange(enabled: boolean) {
    const result = await runWrite(
      () => send(`${API}/settings`, "PATCH", { enabled }),
      (current) => ({
        ...current,
        enabled,
        tests: current.tests.map((test) => ({ ...test, visible: test.enabled && enabled })),
      })
    );
    if (!result) return;
    toast.success(
      enabled
        ? "Support tests are on: the team now sees every test that's switched on."
        : "Support tests are off: the team no longer sees any of them."
    );
  }

  async function handleBulkMove(serviceType: ServiceType) {
    const ids = [...selected];
    if (ids.length === 0) return;
    const moving = tests.filter(
      (test) => selected.has(test.id) && test.prices.some((price) => price.serviceType !== serviceType)
    ).length;
    const body: SupportTestBulkInput = { action: "setServiceType", ids, serviceType };
    const result = await runWrite(
      () => send<{ changed: number }>(`${API}/bulk`, "POST", body),
      (current) => updateTests(current, ids, (test) => moveTest(test, serviceType))
    );
    if (!result) return;
    const label = TYPE_LABELS[serviceType];
    toast.success(
      result.value.changed === 0
        ? `Already ${label} — nothing to move.`
        : `Moved ${plural(moving || ids.length, "test")} to ${label}.`
    );
  }

  async function handleBulkSwitch(active: boolean) {
    const ids = [...selected];
    if (ids.length === 0) return;
    const body: SupportTestBulkInput = { action: "setActive", ids, active };
    const result = await runWrite(
      () => send<{ changed: number }>(`${API}/bulk`, "POST", body),
      (current) => updateTests(current, ids, (test) => ({ ...test, enabled: active, visible: active && current.enabled }))
    );
    if (!result) return;
    toast.success(`Switched ${active ? "on" : "off"}: ${plural(result.value.changed, "test")}.`);
  }

  // ---- Add / edit --------------------------------------------------------------------
  // `test` stays set while the dialog animates closed; `key` gives every opening a fresh form.
  const [form, setForm] = useState<{ open: boolean; test: SupportTest | null; key: number }>({
    open: false,
    test: null,
    key: 0,
  });
  const [saving, setSaving] = useState(false);

  const handleEdit = useCallback((test: SupportTest) => {
    setForm((previous) => ({ open: true, test, key: previous.key + 1 }));
  }, []);

  function openCreate() {
    setForm((previous) => ({ open: true, test: null, key: previous.key + 1 }));
  }

  function closeForm() {
    setForm((previous) => ({ ...previous, open: false }));
  }

  async function handleSave(input: SupportTestInput) {
    const editing = form.test;
    setSaving(true);
    const result = await runWrite(() =>
      editing ? send(`${API}/${editing.id}`, "PATCH", input) : send<{ id: string }>(API, "POST", input)
    );
    setSaving(false);
    if (!result) return;
    toast.success(editing ? `Saved ${input.name}.` : `Added ${input.name}.`);
    closeForm();
  }

  // ---- Delete ------------------------------------------------------------------------
  const [removal, setRemoval] = useState<{ open: boolean; test: SupportTest | null }>({ open: false, test: null });

  const handleDelete = useCallback((test: SupportTest) => {
    setRemoval({ open: true, test });
  }, []);

  async function handleConfirmDelete() {
    const test = removal.test;
    if (!removal.open || !test) return;
    setRemoval((previous) => ({ ...previous, open: false }));
    const result = await runWrite(
      () => send(`${API}/${test.id}`, "DELETE"),
      (current) => ({ ...current, tests: current.tests.filter((entry) => entry.id !== test.id) })
    );
    if (result) toast.success(`Deleted ${test.name}.`);
  }

  // ---- Import ------------------------------------------------------------------------
  const [importing, setImporting] = useState(false);

  function clearFilters() {
    setQuery("");
    setTypeFilter("all");
    setStateFilter("all");
  }

  return (
    <div className="flex flex-col gap-6">
      <SupportMasterCard
        enabled={masterOn}
        counts={counts}
        loading={!data}
        failed={!data && Boolean(error)}
        onChange={handleMasterChange}
      />

      <SupportTestsToolbar
        query={query}
        onQueryChange={setQuery}
        typeFilter={typeFilter}
        onTypeFilterChange={setTypeFilter}
        stateFilter={stateFilter}
        onStateFilterChange={setStateFilter}
        shown={filtered.length}
        total={tests.length}
        onImport={() => setImporting(true)}
        onCreate={openCreate}
      />

      {!data ? (
        error ? (
          <div className={cn(adminCardClass, "pb-8")}>
            <AdminEmpty
              icon={TriangleAlertIcon}
              title="Couldn't load the support tests."
              description={errorMessage(error)}
            />
            <div className="flex justify-center">
              <Button variant="outline" className={adminSecondaryButtonClass} onClick={() => void mutate()}>
                <RotateCwIcon aria-hidden /> Try again
              </Button>
            </div>
          </div>
        ) : (
          <div role="status" className={cn(adminCardClass, "flex flex-col gap-3 p-5")}>
            <span className="sr-only">Loading support tests…</span>
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full rounded-xl" />
            ))}
          </div>
        )
      ) : filtered.length === 0 ? (
        <div className={cn(adminCardClass, tests.length > 0 && "pb-8")}>
          {tests.length === 0 ? (
            <AdminEmpty
              icon={FlaskConicalIcon}
              title="No support tests yet."
              description="Import the team's master Excel, or add a test by hand."
            />
          ) : (
            <>
              <AdminEmpty
                icon={SearchXIcon}
                title="No support tests match."
                description="Try another search, or show every type and state."
              />
              <div className="flex justify-center">
                <Button variant="outline" className={adminSecondaryButtonClass} onClick={clearFilters}>
                  Clear search and filters
                </Button>
              </div>
            </>
          )}
        </div>
      ) : (
        <SupportTestsTable
          tests={filtered}
          selectedIds={selected}
          locationsByCode={locationsByCode}
          onSelectAll={handleSelectAll}
          onSelect={handleSelect}
          onSetActive={handleSetActive}
          onSetServiceType={handleSetServiceType}
          onEdit={handleEdit}
          onDelete={handleDelete}
        />
      )}

      {selected.size > 0 ? (
        <SupportBulkBar
          count={selected.size}
          onMove={handleBulkMove}
          onSwitch={handleBulkSwitch}
          onClear={() => setSelected(NO_IDS)}
        />
      ) : null}

      <Dialog
        open={form.open}
        onOpenChange={(open) => {
          if (!open) closeForm();
        }}
      >
        <DialogContent className="max-h-[calc(100dvh-2rem)] grid-cols-1 gap-5 overflow-x-hidden overflow-y-auto rounded-[20px] p-5 sm:max-w-3xl md:p-6">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold tracking-tight">
              {form.test ? `Edit ${form.test.name}` : "New support test"}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              Only for the support team: the website&rsquo;s own tests and profiles aren&rsquo;t changed, and a website
              push never changes this test.
            </DialogDescription>
          </DialogHeader>
          <SupportTestForm
            key={form.key}
            locations={locations}
            initial={form.test}
            masterOn={masterOn}
            submitting={saving}
            onSubmit={handleSave}
            onCancel={closeForm}
          />
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={removal.open}
        onOpenChange={(open) => {
          if (!open) setRemoval((previous) => ({ ...previous, open: false }));
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {removal.test?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes {removal.test ? <span className="font-mono">{removal.test.code}</span> : "the test"}, its
              prices and its other names for good. To hide it for now, switch it off instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="font-semibold" onClick={handleConfirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SupportImportDialog
        open={importing}
        onOpenChange={setImporting}
        locations={locations}
        masterOn={masterOn}
        onImported={() => void mutate()}
      />
    </div>
  );
}
