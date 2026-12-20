"use client";

import { useState } from "react";
import { ListChecksIcon, SearchIcon, TextCursorInputIcon, XIcon } from "lucide-react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { ResolvedTestQuery } from "@/lib/search/catalog/resolve-test-ids";

export type ProfileSearchMode = "name" | "tests";

const modeTriggerClassName = cn(
  "h-8 flex-none gap-1.5 rounded-full border-0 px-3.5 text-[13px] font-semibold text-muted-foreground shadow-none transition-[background,color,box-shadow] duration-200",
  "hover:text-foreground",
  "data-active:bg-card data-active:text-primary data-active:shadow-card data-active:ring-1 data-active:ring-border",
  "dark:data-active:bg-card dark:data-active:text-primary"
);

const searchFieldClassName =
  "h-12 rounded-2xl border border-input bg-card px-3.5 shadow-card transition-[border-color,box-shadow] duration-200 has-[input:focus]:border-primary has-[input:focus]:ring-4 has-[input:focus]:ring-primary/12 dark:bg-card";

// Search by profile name/code, or by one-or-more test-name chips (each chip
// gets resolved to a catalog test id server-side — see resolvedByQuery).
export function ProfileSearch({
  mode,
  onModeChange,
  nameQuery,
  onNameQueryChange,
  testQueries,
  onTestQueriesChange,
  resolvedByQuery,
}: {
  mode: ProfileSearchMode;
  onModeChange: (mode: ProfileSearchMode) => void;
  nameQuery: string;
  onNameQueryChange: (value: string) => void;
  testQueries: string[];
  onTestQueriesChange: (queries: string[]) => void;
  resolvedByQuery: Map<string, ResolvedTestQuery>;
}) {
  const [chipInput, setChipInput] = useState("");

  function addChip() {
    const trimmed = chipInput.trim();
    setChipInput("");
    if (!trimmed || testQueries.includes(trimmed)) return;
    onTestQueriesChange([...testQueries, trimmed]);
  }

  function removeChip(query: string) {
    onTestQueriesChange(testQueries.filter((existing) => existing !== query));
  }

  return (
    <Tabs
      value={mode}
      onValueChange={(value) => onModeChange(value as ProfileSearchMode)}
      className="gap-3 rounded-[20px] border border-border bg-card p-4 shadow-card md:p-5"
    >
      <TabsList className="h-auto gap-0.5 rounded-full bg-muted p-1 group-data-horizontal/tabs:h-auto">
        <TabsTrigger value="name" className={modeTriggerClassName}>
          <TextCursorInputIcon className="size-4" aria-hidden />
          By name
        </TabsTrigger>
        <TabsTrigger value="tests" className={modeTriggerClassName}>
          <ListChecksIcon className="size-4" aria-hidden />
          By test names
        </TabsTrigger>
      </TabsList>

      <TabsContent value="name" className="avm-fade-up">
        <InputGroup className={searchFieldClassName}>
          <InputGroupAddon>
            <SearchIcon className="size-5 text-muted-foreground" />
          </InputGroupAddon>
          <InputGroupInput
            placeholder="Search by package name"
            value={nameQuery}
            onChange={(event) => onNameQueryChange(event.target.value)}
            className="text-[15px]"
            autoFocus
          />
        </InputGroup>
      </TabsContent>

      <TabsContent value="tests" className="avm-fade-up">
        <div className="flex flex-col gap-3">
          <InputGroup className={searchFieldClassName}>
            <InputGroupAddon>
              <SearchIcon className="size-5 text-muted-foreground" />
            </InputGroupAddon>
            <InputGroupInput
              placeholder="Type the tests the customer asked for, press Enter after each"
              value={chipInput}
              onChange={(event) => setChipInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === ",") {
                  event.preventDefault();
                  addChip();
                }
              }}
              className="text-[15px]"
            />
          </InputGroup>
          {testQueries.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {testQueries.map((query) => {
                const resolved = resolvedByQuery.get(query);
                const label = resolved?.test?.officialName ?? query;
                const unresolved = resolved !== undefined && resolved.test === null;
                return (
                  <span
                    key={query}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border pr-1.5 pl-3 text-[13px] font-semibold avm-check",
                      unresolved
                        ? "border-destructive/20 bg-destructive/[0.07] text-destructive"
                        : "border-primary/20 bg-primary/8 text-primary"
                    )}
                  >
                    {label}
                    <button
                      type="button"
                      onClick={() => removeChip(query)}
                      aria-label={`Remove ${label}`}
                      className={cn(
                        "grid size-5 place-items-center rounded-full transition-colors",
                        unresolved ? "hover:bg-destructive/15" : "hover:bg-primary/15"
                      )}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>
      </TabsContent>
    </Tabs>
  );
}
