"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  adminInputClass,
  adminLabelClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
} from "@/components/admin/admin-ui";
import { LOCATION_CODES, type LocationCode } from "@/lib/constants/locations";
import { SERVICE_TYPES, type ServiceType } from "@/lib/constants/service-types";
import { getCurrencyFractionDigits } from "@/lib/pricing/money";
import { splitOtherNames } from "@/lib/imports/support-tests/master-sheet";
import { cn } from "@/lib/utils";
import type { Location } from "@/types/location";
import type { SupportTest } from "@/types/support-test";
import type { SupportTestInput } from "@/lib/validation/support-test-schema";
import { TYPE_DOT, TYPE_LABELS, TYPE_TEXT, TypeToggle, typeMixOf } from "./support-test-display";

interface FormLocation {
  code: LocationCode;
  name: string;
  currencyCode: string;
}

interface PriceDraft {
  price: string;
  tat: string;
  serviceType: ServiceType;
}

const MAX_OTHER_NAMES = 50;
const PRICE_PATTERN = /^(\d+(\.\d*)?|\.\d+)$/;
const EMPTY_DRAFT: PriceDraft = { price: "", tat: "", serviceType: "in_house" };
// Decimals allowed at a location whose currency isn't known (no longer active): the most any currency has (BHD).
// The database still rounds to the location's own currency.
const MAX_FRACTION_DIGITS = 3;

function fractionDigitsOf(location: FormLocation): number {
  return location.currencyCode ? getCurrencyFractionDigits(location.currencyCode) : MAX_FRACTION_DIGITS;
}

const textareaClass =
  "rounded-xl border-input bg-card px-3.5 py-2.5 shadow-card focus-visible:border-primary focus-visible:ring-4 focus-visible:ring-primary/12";

/** The active locations, plus any location the test still has a price at, in LOCATION_CODES order. */
function formLocations(locations: Location[], initial: SupportTest | null): FormLocation[] {
  const rows: FormLocation[] = locations.map(({ code, name, currencyCode }) => ({ code, name, currencyCode }));
  // A price at a location that's no longer active stays in the form, so saving never drops it.
  for (const price of initial?.prices ?? []) {
    if (!rows.some((row) => row.code === price.locationCode)) {
      rows.push({ code: price.locationCode, name: price.locationCode, currencyCode: "" });
    }
  }
  return rows.sort((a, b) => LOCATION_CODES.indexOf(a.code) - LOCATION_CODES.indexOf(b.code));
}

function initialDrafts(rows: FormLocation[], initial: SupportTest | null): Record<string, PriceDraft> {
  // A location without a price starts as OST only when every priced location is OST.
  const fallback: ServiceType = initial && typeMixOf(initial.prices) === "outsource" ? "outsource" : "in_house";
  return Object.fromEntries(
    rows.map((row) => {
      const existing = initial?.prices.find((price) => price.locationCode === row.code);
      const draft: PriceDraft = existing
        ? {
            // Unknown currency: the price as stored, never rounded (toFixed(2) would cut a BHD price's third decimal).
            price: row.currencyCode ? existing.price.toFixed(fractionDigitsOf(row)) : String(existing.price),
            tat: existing.tat,
            serviceType: existing.serviceType,
          }
        : { price: "", tat: "", serviceType: fallback };
      return [row.code, draft];
    })
  );
}

/**
 * "a, b; c" (or one per line) -> trimmed names, blanks and repeats (ignoring case) dropped. Split the way the Excel
 * import splits (splitOtherNames): a comma inside brackets or between two digits isn't a separator, so imported
 * names such as "1,25(OH)2D" or "Panel (Toxic, Trace)" come back whole when the test is saved here.
 */
function parseOtherNames(text: string): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const part of splitOtherNames(text)) {
    const name = part.trim().replace(/\s+/g, " ");
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** A typed price in major units, or why it can't be used. Never rounds: extra decimals are an error. */
function readPrice(raw: string, location: FormLocation): { price: number } | { error: string } {
  if (!PRICE_PATTERN.test(raw)) return { error: `Write the ${location.name} price as a number, e.g. 78.10.` };
  const price = Number(raw);
  if (!(price > 0)) return { error: `The ${location.name} price must be more than 0.` };
  if (price > 1_000_000) return { error: `The ${location.name} price is too high.` };
  const digits = fractionDigitsOf(location);
  const decimals = (raw.split(".")[1] ?? "").replace(/0+$/, "").length;
  if (decimals > digits) {
    return {
      error: location.currencyCode
        ? `${location.currencyCode} prices have at most ${digits} decimals.`
        : `The ${location.name} price can have at most ${digits} decimals.`,
    };
  }
  return { price };
}

// Add or edit one support-only test: its details, other names for search, and
// per location a price, IST or OST and a report time. A blank price means the
// test isn't offered there. Sends SupportTestInput.
export function SupportTestForm({
  locations,
  initial,
  masterOn,
  submitting,
  onSubmit,
  onCancel,
}: {
  locations: Location[];
  initial: SupportTest | null;
  masterOn: boolean;
  submitting: boolean;
  onSubmit: (input: SupportTestInput) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const rows = formLocations(locations, initial);

  const [code, setCode] = useState(initial?.code ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [shortName, setShortName] = useState(initial?.shortName ?? "");
  const [category, setCategory] = useState(initial?.category ?? "");
  const [sample, setSample] = useState(initial?.sample ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [otherNames, setOtherNames] = useState((initial?.otherNames ?? []).join(", "));
  const [active, setActive] = useState(initial?.enabled ?? true);
  const [drafts, setDrafts] = useState(() => initialDrafts(rows, initial));
  const [priceErrors, setPriceErrors] = useState<Partial<Record<string, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const fieldId = (field: string) => `${id}-${field}`;
  const otherNameCount = parseOtherNames(otherNames).length;

  function updateDraft(locationCode: string, change: Partial<PriceDraft>) {
    setDrafts((previous) => ({ ...previous, [locationCode]: { ...(previous[locationCode] ?? EMPTY_DRAFT), ...change } }));
    if (change.price !== undefined && priceErrors[locationCode]) {
      setPriceErrors((previous) => ({ ...previous, [locationCode]: undefined }));
    }
  }

  function setAllTypes(serviceType: ServiceType) {
    setDrafts((previous) =>
      Object.fromEntries(Object.entries(previous).map(([key, draft]) => [key, { ...draft, serviceType }]))
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const errors: Record<string, string> = {};
    const prices: SupportTestInput["prices"] = [];
    for (const row of rows) {
      const draft = drafts[row.code] ?? EMPTY_DRAFT;
      const raw = draft.price.trim();
      if (!raw) continue;
      const read = readPrice(raw, row);
      if ("error" in read) errors[row.code] = read.error;
      else prices.push({ locationCode: row.code, price: read.price, tat: draft.tat.trim(), serviceType: draft.serviceType });
    }
    const names = parseOtherNames(otherNames);

    let problem: string | null = null;
    if (Object.keys(errors).length === 0 && prices.length === 0) {
      problem = "Give a price for at least one location — a blank price means the test isn't offered there.";
    } else if (names.length > MAX_OTHER_NAMES) {
      problem = `At most ${MAX_OTHER_NAMES} other names — there are ${names.length}.`;
    }

    setPriceErrors(errors);
    setFormError(problem);

    // Take the admin to what needs fixing: a bad price, the first price when there's none, or the other names.
    const firstBadPrice = rows.find((row) => errors[row.code]) ?? (prices.length === 0 ? rows[0] : undefined);
    if (firstBadPrice) {
      document.getElementById(fieldId(`price-${firstBadPrice.code}`))?.focus();
      return;
    }
    if (problem) {
      document.getElementById(fieldId("other"))?.focus();
      return;
    }

    onSubmit({
      code: code.trim(),
      name: name.trim(),
      shortName: shortName.trim(),
      category: category.trim(),
      description: description.trim(),
      sample: sample.trim(),
      active,
      otherNames: names,
      prices,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 pt-1">
      <div role="group" aria-labelledby={fieldId("details-title")} className="flex min-w-0 flex-col gap-4">
        <h3
          id={fieldId("details-title")}
          className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
        >
          Details
        </h3>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor={fieldId("code")} className={adminLabelClass}>
              Code
            </Label>
            <Input
              id={fieldId("code")}
              className={cn(adminInputClass, "font-mono")}
              value={code}
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setCode(event.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-2 sm:col-span-2">
            <Label htmlFor={fieldId("name")} className={adminLabelClass}>
              Test name
            </Label>
            <Input
              id={fieldId("name")}
              className={adminInputClass}
              value={name}
              maxLength={200}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-2">
            <Label htmlFor={fieldId("short")} className={adminLabelClass}>
              Short name
            </Label>
            <Input
              id={fieldId("short")}
              className={adminInputClass}
              value={shortName}
              maxLength={500}
              autoComplete="off"
              onChange={(event) => setShortName(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={fieldId("category")} className={adminLabelClass}>
              Category
            </Label>
            <Input
              id={fieldId("category")}
              className={adminInputClass}
              placeholder="e.g. Profile"
              list={fieldId("categories")}
              value={category}
              maxLength={500}
              autoComplete="off"
              onChange={(event) => setCategory(event.target.value)}
            />
            <datalist id={fieldId("categories")}>
              <option value="Profile" />
            </datalist>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={fieldId("sample")} className={adminLabelClass}>
              Sample
            </Label>
            <Input
              id={fieldId("sample")}
              className={adminInputClass}
              placeholder="Blood, Urine…"
              value={sample}
              maxLength={500}
              onChange={(event) => setSample(event.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId("other")} className={adminLabelClass}>
            Other names
          </Label>
          <Textarea
            id={fieldId("other")}
            rows={2}
            className={cn(textareaClass, "min-h-16")}
            placeholder="Comma separated, e.g. Vit D, 25-OH Vitamin D"
            value={otherNames}
            aria-describedby={fieldId("other-hint")}
            onChange={(event) => setOtherNames(event.target.value)}
          />
          <p id={fieldId("other-hint")} className="text-xs text-muted-foreground">
            Comma separated. Search finds the test by these names too
            {otherNameCount > 0 ? ` · ${otherNameCount} of at most ${MAX_OTHER_NAMES}` : ""}.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={fieldId("about")} className={adminLabelClass}>
            About the test
          </Label>
          <Textarea
            id={fieldId("about")}
            rows={3}
            maxLength={2000}
            className={cn(textareaClass, "min-h-20")}
            placeholder="e.g. Includes 14: Vitamin A, …"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label
            className={cn(
              "flex h-11 cursor-pointer items-center gap-3 rounded-xl border px-4 text-sm font-semibold shadow-card transition-colors",
              active ? "border-success/30 bg-success/8" : "border-input bg-card text-muted-foreground"
            )}
          >
            <Switch checked={active} onCheckedChange={setActive} aria-label="Test is on" /> Test is on
          </label>
          <p className="text-xs text-muted-foreground">
            {!active
              ? "Off: the team doesn't see this test."
              : masterOn
                ? "The team sees it as soon as it's saved."
                : "The master switch is off, so the team sees it only once that's switched on too."}
          </p>
        </div>
      </div>

      <div role="group" aria-labelledby={fieldId("prices-title")} className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div>
            <h3
              id={fieldId("prices-title")}
              className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase"
            >
              Price, IST / OST and report time by location
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">Leave the price blank where the test isn&rsquo;t offered.</p>
          </div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            Set all to
            {SERVICE_TYPES.map((type) => (
              <Button
                key={type}
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Set all locations to ${TYPE_LABELS[type]}`}
                className={cn("h-7 gap-1.5 rounded-full px-2.5 text-[11.5px] font-bold", TYPE_TEXT[type])}
                onClick={() => setAllTypes(type)}
              >
                <span aria-hidden className={cn("size-1.5 rounded-full", TYPE_DOT[type])} />
                {TYPE_LABELS[type]}
              </Button>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border">
          <div className="hidden grid-cols-[8.5rem_minmax(0,1fr)_auto_minmax(0,1fr)] gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase sm:grid">
            <span>Location</span>
            <span>Price</span>
            <span>IST / OST</span>
            <span>Report time</span>
          </div>
          <div className="divide-y divide-border/70">
            {rows.map((row) => {
              const draft = drafts[row.code] ?? EMPTY_DRAFT;
              const error = priceErrors[row.code];
              const offered = draft.price.trim() !== "";
              return (
                <div
                  key={row.code}
                  className="grid grid-cols-1 items-center gap-2 px-4 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3"
                >
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    {row.name}
                    {row.currencyCode ? (
                      <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted-foreground">
                        {row.currencyCode}
                      </span>
                    ) : null}
                  </span>
                  <Input
                    id={fieldId(`price-${row.code}`)}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Not offered"
                    aria-label={`${row.name} price${row.currencyCode ? ` (${row.currencyCode})` : ""}`}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? fieldId(`price-${row.code}-error`) : undefined}
                    className={cn(adminInputClass, "tabular-nums")}
                    value={draft.price}
                    onChange={(event) => updateDraft(row.code, { price: event.target.value })}
                  />
                  <TypeToggle
                    value={draft.serviceType}
                    scope={row.name}
                    groupLabel={`${row.name}: IST or OST`}
                    onChange={(serviceType) => updateDraft(row.code, { serviceType })}
                    className={cn(!offered && "opacity-60")}
                  />
                  <Input
                    placeholder="Report time, e.g. 2 days"
                    aria-label={`${row.name} report time`}
                    maxLength={100}
                    className={adminInputClass}
                    value={draft.tat}
                    onChange={(event) => updateDraft(row.code, { tat: event.target.value })}
                  />
                  {error ? (
                    <p
                      id={fieldId(`price-${row.code}-error`)}
                      className="text-xs font-medium text-destructive sm:col-span-3 sm:col-start-2"
                    >
                      {error}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {formError ? (
        <p role="alert" className="rounded-xl bg-destructive/8 px-4 py-2.5 text-sm font-medium text-destructive">
          {formError}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-5">
        <Button type="button" variant="outline" className={adminSecondaryButtonClass} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting} className={cn(adminPrimaryButtonClass, "min-w-28")}>
          {submitting ? "Saving…" : initial ? "Save changes" : "Add test"}
        </Button>
      </div>
    </form>
  );
}
