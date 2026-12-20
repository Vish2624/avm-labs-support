"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CircleAlertIcon, ClipboardPasteIcon, PlusIcon, SearchXIcon, SparklesIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { TestResultCard } from "../search/test-result-card";
import { useTestsInQuotedProfiles } from "../quote/quote-provider";
import { PackageResultRow } from "../search/package-result-row";
import { CalculatedResultCard, calculatedIsOrderable } from "../search/calculated-result-card";
import type { MessageAiState } from "../search/use-semantic-search";
import type { ProfileSearchResult } from "@/types/profile";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import { isPackage } from "@/lib/search/matching/is-package-name";
import { itemsAnswered } from "@/lib/search/reading/included-parameters";
import type { ServiceTypeFilter } from "@/lib/constants/service-types";
import type { CalculatedSearchResult, SearchTestResult } from "@/types/search";
import type { NotOfferedTest } from "@/lib/search/reading/extract-tests";

export interface Extraction {
  detected: SearchTestResult[];
  packages: { token: string; result: ProfileSearchResult }[];
  notOffered: NotOfferedTest[];
  unmatched: string[];
  /** Calculated parameters asked for ("eGFR"), each with the tests to order for it. */
  calculated?: CalculatedSearchResult[];
  /** Who read the message: Gemini, or the rule-based reader (no key, Gemini failed, or a clean list). */
  readBy?: "ai" | "rules";
}

const EMPTY_EXTRACTION: Extraction = { detected: [], packages: [], notOffered: [], unmatched: [], calculated: [] };

/** The parts of a read the agent still chooses from after "Add all", top to bottom. */
type CheckSection = "calculated" | "profiles" | "packages" | "ai";

const plural = (count: number, noun: string) => (count === 1 ? noun : noun.endsWith("ch") ? `${noun}es` : `${noun}s`);

/** A calculated parameter counts as found when it can be ordered here (its tests, or its profile). */
const calculatedFound = (calculated: CalculatedSearchResult[] = []) => calculated.filter(calculatedIsOrderable).length;

/** How many of the message's items these tests answer: a test asked for through 3 of its parameters answers 3. */
const itemsIn = (results: SearchTestResult[]) => results.reduce((sum, result) => sum + itemsAnswered(result), 0);

/** Packages grouped by the message name they matched ("women package" can match several). */
function groupPackages(packages: Extraction["packages"]) {
  const groups = new Map<string, ProfileSearchResult[]>();
  for (const { token, result } of packages) groups.set(token, [...(groups.get(token) ?? []), result]);
  return [...groups].map(([token, results]) => ({ token, results }));
}

// One toast id, so re-reading an edited message replaces the last
// notification instead of stacking a new one per keystroke pause.
const EXTRACTION_TOAST_ID = "message-extraction";
const MAX_TOAST_NAMES = 4;

/** Pop-up summary of a finished read: how many tests were found, how many weren't. */
function notifyExtraction(extraction: Extraction, failed: boolean) {
  if (failed) {
    toast.error("Couldn't read the tests", { id: EXTRACTION_TOAST_ID });
    return;
  }
  const packageNames = groupPackages(extraction.packages);
  const calculated = extraction.calculated ?? [];
  const requested =
    itemsIn(extraction.detected) +
    packageNames.length +
    extraction.notOffered.length +
    extraction.unmatched.length +
    calculated.length;
  if (requested === 0) {
    toast.error("No tests found", { id: EXTRACTION_TOAST_ID });
    return;
  }
  const available =
    itemsIn(extraction.detected.filter((result) => result.availability === "available")) +
    packageNames.filter(({ results }) => results.some((result) => result.availability === "available")).length +
    calculatedFound(calculated);
  const notAvailable = requested - available;
  const found = `${available} of ${requested} found`;
  if (notAvailable === 0) {
    toast.success(found, { id: EXTRACTION_TOAST_ID });
  } else {
    // Name them right in the pop-up — what's missing is what the agent has
    // to tell the customer. Only the first few; the red box has them all.
    const names = [
      ...extraction.unmatched,
      ...extraction.notOffered.map((test) => test.code),
      ...calculated.filter((result) => !calculatedIsOrderable(result)).map((result) => result.officialName),
      ...extraction.detected.filter((result) => result.availability !== "available").map((result) => result.code),
      ...packageNames
        .filter(({ results }) => results.every((result) => result.availability !== "available"))
        .map(({ token }) => token),
    ];
    const shown = names.slice(0, MAX_TOAST_NAMES).join(", ");
    const more = names.length > MAX_TOAST_NAMES ? ` +${names.length - MAX_TOAST_NAMES} more` : "";
    toast.warning(`${found} · ${notAvailable} not available`, {
      id: EXTRACTION_TOAST_ID,
      description: `${shown}${more}`,
      duration: 6000,
    });
  }
}

/**
 * Reads every test mentioned in a customer's raw message or a pasted list
 * of codes ("ACCP, ALKP, AMYL, ...") via /api/search/extract — the same
 * alias/fuzzy matcher as the search box, run server-side over the whole
 * message in one request (lib/search/reading/extract-tests.ts). Only real
 * catalog/alias matches with a current price at this location come back;
 * tokens that matched nothing are returned too, so the agent can see what
 * still needs a manual search.
 */
const extractionKey = (text: string, locationId: string, serviceType: ServiceTypeFilter, useAi: boolean) =>
  JSON.stringify([text.trim(), locationId, serviceType, useAi]);

/** Reads that arrived already priced (an image read), so they aren't requested again. */
const primedExtractions = new Map<string, Extraction>();
const MAX_PRIMED = 20;

/**
 * Hands the hook a read that is already done — the image reader returns
 * the priced results with the text — so showing that text costs no second
 * request. Call before setting the text.
 */
export function primeExtraction(
  text: string,
  locationId: string,
  serviceType: ServiceTypeFilter,
  useAi: boolean,
  extraction: Extraction
): void {
  if (primedExtractions.size >= MAX_PRIMED) primedExtractions.clear();
  primedExtractions.set(extractionKey(text, locationId, serviceType, useAi), extraction);
  notifyExtraction(extraction, false);
}

export function useMessageExtraction(text: string, locationId: string, serviceType: ServiceTypeFilter, useAi = false) {
  // Results are stored with the request they answer, so "loading" can be
  // derived (does the stored result match the current input?) instead of
  // being reset inside the effect.
  const [result, setResult] = useState<{ key: string; scope: string; extraction: Extraction } | null>(null);

  const trimmed = text.trim();
  const key = trimmed && locationId ? extractionKey(trimmed, locationId, serviceType, useAi) : null;
  // Prices belong to one location + service type.
  const scope = JSON.stringify([locationId, serviceType]);
  const primed = key ? primedExtractions.get(key) : undefined;

  useEffect(() => {
    if (!key || primed) return;

    // Only runs for an explicit read (Find tests, a paste, an image), never
    // per keystroke — so no debounce.
    let cancelled = false;
    (async () => {
      let extraction = EMPTY_EXTRACTION;
      let failed = false;
      try {
        const response = await fetch("/api/search/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: trimmed, locationId, serviceType, ai: useAi }),
        });
        if (response.ok) extraction = (await response.json()) as Extraction;
        else failed = true;
      } catch {
        // Network error — show nothing found rather than a stale list.
        failed = true;
      }
      if (cancelled) return;
      setResult({ key, scope, extraction });
      notifyExtraction(extraction, failed);
    })();

    return () => {
      cancelled = true;
    };
  }, [key, primed, scope, trimmed, locationId, serviceType, useAi]);

  if (!key) return { ...EMPTY_EXTRACTION, loading: false };
  if (primed) return { ...primed, loading: false };
  // While a new read of edited text is pending, keep showing the previous
  // matches rather than flashing back to a skeleton on every keystroke —
  // but never another location's (or service type's) prices.
  const previous = result?.scope === scope ? result.extraction : EMPTY_EXTRACTION;
  return { ...previous, loading: result?.key !== key };
}

/** Eyebrow header for one group of read results, with a small status dot and count. */
function SectionLabel({ label, count, tone }: { label: string; count: number; tone: "primary" | "muted" }) {
  return (
    <div className="flex items-center gap-2 px-2 pt-1 pb-1.5">
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", tone === "primary" ? "bg-primary" : "bg-muted-foreground/50")}
      />
      <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{label}</span>
      <span
        className={cn(
          "rounded-full px-1.5 py-px text-[10.5px] font-semibold tabular-nums",
          tone === "primary" ? "bg-primary/8 text-primary" : "bg-muted text-muted-foreground"
        )}
      >
        {count}
      </span>
      <span aria-hidden className="h-px flex-1 bg-border" />
    </div>
  );
}

/**
 * What the agent needs to tell the customer can't be quoted, grouped by
 * why: not a test we have at all, a real test not priced at this
 * location/service type, or priced but currently marked unavailable.
 */
function NotAvailableSummary({
  notFound,
  notOffered,
  unavailable,
  locationName,
}: {
  notFound: string[];
  notOffered: NotOfferedTest[];
  unavailable: SearchTestResult[];
  locationName: string | null;
}) {
  const total = notFound.length + notOffered.length + unavailable.length;
  if (total === 0) return null;

  const groups = [
    {
      label: "Not in our test list",
      items: notFound.map((token) => ({ key: token, primary: token, secondary: null as string | null })),
    },
    {
      label: locationName ? `Not offered at ${locationName}` : "Not offered at this location",
      items: notOffered.map((test) => ({ key: test.code, primary: test.officialName, secondary: test.code })),
    },
    {
      label: "Currently unavailable",
      items: unavailable.map((result) => ({
        key: result.testId,
        primary: result.officialName,
        secondary: AVAILABILITY_LABELS[result.availability],
      })),
    },
  ].filter((group) => group.items.length > 0);

  return (
    <div className="mb-3 overflow-hidden rounded-2xl border border-destructive/20 bg-card shadow-card avm-fade-up">
      <div className="flex items-center gap-2.5 border-b border-destructive/15 bg-destructive/[0.06] px-4 py-2.5">
        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-destructive/12 text-destructive">
          <CircleAlertIcon className="size-4" />
        </span>
        <p className="text-[13.5px] font-semibold text-destructive">
          {total} test{total === 1 ? "" : "s"} not available
        </p>
      </div>
      <div className="flex flex-col gap-3.5 px-4 py-3.5">
        {groups.map((group) => (
          <div key={group.label}>
            <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              {group.label} <span className="tabular-nums">· {group.items.length}</span>
            </p>
            <ol className="mt-1.5 flex flex-col gap-1 text-[13px] leading-relaxed">
              {group.items.map((item, index) => (
                <li key={item.key} className="flex gap-2.5">
                  <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md bg-destructive/8 text-[10.5px] font-semibold text-destructive tabular-nums">
                    {index + 1}
                  </span>
                  <span className="min-w-0">
                    {item.primary}
                    {item.secondary ? <span className="text-muted-foreground"> · {item.secondary}</span> : null}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MessageExtractionResults({
  text,
  detected,
  packages = [],
  notOffered = [],
  unmatched = [],
  calculated = [],
  loading,
  locationName = null,
  addedTestIds,
  addedProfileIds,
  onAdd,
  onRemove,
  onAddMany,
  onAddPackage,
  onRemovePackage,
  ai = null,
  readingImage = false,
}: {
  /** An image is being read — its tests replace whatever is shown now. */
  readingImage?: boolean;
  text: string;
  detected: SearchTestResult[];
  packages?: { token: string; result: ProfileSearchResult }[];
  notOffered?: NotOfferedTest[];
  unmatched?: string[];
  calculated?: CalculatedSearchResult[];
  loading: boolean;
  locationName?: string | null;
  addedTestIds: Set<string>;
  onAdd: (result: SearchTestResult) => void;
  onRemove: (testId: string) => void;
  /** `note`: what's still to check after adding them, for the "added" notification. */
  onAddMany: (results: SearchTestResult[], note?: string) => void;
  addedProfileIds: Set<string>;
  onAddPackage: (result: ProfileSearchResult) => void;
  onRemovePackage: (profileId: string) => void;
  /** The in-browser AI's picks for the names the reader couldn't recognise. */
  ai?: MessageAiState | null;
}) {
  // Names the AI placed leave "Not in our test list" and show as AI matches.
  const aiTokens = new Set((ai?.matches ?? []).map((match) => match.token));
  const stillUnmatched = unmatched.filter((token) => !aiTokens.has(token));
  const aiFound = (ai?.matches ?? []).filter(
    (match) => match.confidence === "high" && match.item.result.availability === "available"
  ).length;
  const available = detected.filter((result) => result.availability === "available");
  const unavailable = detected.filter((result) => result.availability !== "available");
  const inQuotedProfiles = useTestsInQuotedProfiles();
  const newAvailable = available.filter((result) => !addedTestIds.has(result.testId) && !inQuotedProfiles.has(result.testId));
  const packageNames = groupPackages(packages);
  const availablePackages = packageNames.filter(({ results }) =>
    results.some((result) => result.availability === "available")
  ).length;
  const requested = itemsIn(detected) + packageNames.length + notOffered.length + unmatched.length + calculated.length;
  const availableCount = itemsIn(available) + availablePackages + aiFound + calculatedFound(calculated);
  const notAvailableCount = requested - availableCount;
  const profileGroups = packageNames.filter(({ results }) => !isPackage(results[0]));
  const packageGroups = packageNames.filter(({ results }) => isPackage(results[0]));

  // "Add all" adds the tests only. What's left for the agent to choose — a
  // calculated parameter's tests, a profile or package, an AI match — is
  // scrolled into view and lit up, so it isn't missed further down the list.
  const rootRef = useRef<HTMLDivElement>(null);
  const [highlighted, setHighlighted] = useState<CheckSection | null>(null);
  useEffect(() => {
    if (!highlighted) return;
    const timeout = setTimeout(() => setHighlighted(null), 2200);
    return () => clearTimeout(timeout);
  }, [highlighted]);

  // What's still to choose once Add all has added `newAvailable`.
  const coveredTestIds = new Set([...addedTestIds, ...inQuotedProfiles, ...newAvailable.map((result) => result.testId)]);
  const groupsToChoose = (groups: typeof packageNames) =>
    groups.filter(
      ({ results }) =>
        results.some((result) => result.availability === "available") &&
        !results.some((result) => addedProfileIds.has(result.profileId))
    ).length;
  const toCheck: { section: CheckSection; count: number; noun: string }[] = [
    {
      section: "calculated" as const,
      count: calculated.filter(
        (result) =>
          calculatedIsOrderable(result) &&
          (result.viaProfile
            ? !addedProfileIds.has(result.viaProfile.profileId)
            : result.sources.some((source) => !coveredTestIds.has(source.testId)))
      ).length,
      noun: "calculated parameter",
    },
    { section: "profiles" as const, count: groupsToChoose(profileGroups), noun: "profile" },
    { section: "packages" as const, count: groupsToChoose(packageGroups), noun: "package" },
    {
      section: "ai" as const,
      count: (ai?.matches ?? []).filter(({ item }) =>
        item.kind === "test"
          ? item.result.availability === "available" && !coveredTestIds.has(item.result.testId)
          : item.result.availability === "available" && !addedProfileIds.has(item.result.profileId)
      ).length,
      noun: "AI match",
    },
  ].filter(({ count }) => count > 0);

  function addAll() {
    const note =
      toCheck.length > 0
        ? `Still to check below: ${toCheck.map(({ count, noun }) => `${count} ${plural(count, noun)}`).join(", ")}`
        : undefined;
    onAddMany(newAvailable, note);
    const first = toCheck[0];
    const target = first ? rootRef.current?.querySelector<HTMLElement>(`[data-check-section="${first.section}"]`) : null;
    if (!first || !target) return;
    // After the cards have shown "Added", so the scroll lands where it should.
    requestAnimationFrame(() => {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
      setHighlighted(first.section);
    });
  }
  const sectionHighlight = (section: CheckSection) =>
    cn(
      "scroll-mt-3 rounded-2xl transition-[box-shadow,background-color] duration-500",
      highlighted === section && "bg-primary/[0.04] ring-2 ring-primary/45 ring-offset-4 ring-offset-card"
    );

  if (readingImage || (loading && requested === 0)) {
    return (
      <div className="flex flex-col gap-2.5" aria-busy>
        <div className="flex items-center gap-3 rounded-2xl border border-primary/15 bg-primary/[0.05] px-4 py-3 dark:bg-primary/[0.08]">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-card text-primary shadow-card">
            <SparklesIcon className="size-4 animate-pulse" />
          </span>
          <p className="text-[13.5px] font-medium text-foreground">
            {readingImage ? "Reading the image and finding its tests…" : "Finding the tests…"}
          </p>
        </div>
        <Skeleton className="h-[62px] w-full rounded-2xl" />
        <Skeleton className="h-[62px] w-full rounded-2xl" />
        <Skeleton className="h-[62px] w-full rounded-2xl" />
      </div>
    );
  }

  if (requested === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
        <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-primary/8 text-primary">
          {text.trim() ? <SearchXIcon className="size-5" /> : <ClipboardPasteIcon className="size-5" />}
        </span>
        <p className="text-[15px] font-semibold">{text.trim() ? "No tests recognised" : "Paste text or an image, then press Find tests"}</p>
        <p className="max-w-sm text-[13px] text-muted-foreground">
          We match test names, codes and common nicknames like &ldquo;sugar test&rdquo;.
        </p>
      </div>
    );
  }

  return (
    <div ref={rootRef} className="flex flex-col">
      <div className="mb-3 flex items-center justify-between gap-3 rounded-2xl border border-border bg-muted/50 px-3.5 py-2.5">
        <span className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground">
          <span className="rounded-full bg-card px-2.5 py-0.5 text-foreground tabular-nums ring-1 ring-border">
            {requested} requested
          </span>
          <span className="rounded-full bg-success/12 px-2.5 py-0.5 text-success-foreground tabular-nums">
            {availableCount} available
          </span>
          {notAvailableCount > 0 ? (
            <span className="rounded-full bg-destructive/10 px-2.5 py-0.5 text-destructive tabular-nums">
              {notAvailableCount} not available
            </span>
          ) : null}
        </span>
        {newAvailable.length > 1 ? (
          <button
            type="button"
            onClick={addAll}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12.5px] font-semibold text-primary-foreground shadow-card transition-[translate,box-shadow] duration-200 hover:-translate-y-px hover:shadow-lift"
          >
            <PlusIcon className="size-3.5" />
            Add all {newAvailable.length}
          </button>
        ) : null}
      </div>
      {/* Tests first, then profiles & packages, then what can't be quoted. */}
      {detected.length > 0 ? <SectionLabel tone="primary" label="Tests" count={detected.length} /> : null}
      {[...available, ...unavailable].map((result) => (
        <TestResultCard
          key={result.testId}
          result={result}
          added={addedTestIds.has(result.testId)}
          onAdd={onAdd}
          onRemove={onRemove}
        />
      ))}
      {/* Calculated parameters asked for: each adds the tests it's derived from. */}
      {calculated.length > 0 ? (
        <div data-check-section="calculated" className={cn("mt-4 flex flex-col gap-2", sectionHighlight("calculated"))}>
          <SectionLabel tone="muted" label="Calculated parameters" count={calculated.length} />
          {calculated.map((result) => (
            <CalculatedResultCard
              key={result.testId}
              result={result}
              addedTestIds={addedTestIds}
              addedProfileIds={addedProfileIds}
              onAddMany={onAddMany}
              onAddPackage={onAddPackage}
            />
          ))}
        </div>
      ) : null}
      {/* Then profiles, and packages last. */}
      {[
        { label: "Profiles", section: "profiles" as const, named: profileGroups },
        { label: "Packages", section: "packages" as const, named: packageGroups },
      ].map(({ label, section, named }) =>
        named.length > 0 ? (
          <div key={label} data-check-section={section} className={cn("mt-4 flex flex-col gap-2", sectionHighlight(section))}>
            <SectionLabel tone="primary" label={label} count={named.length} />
            {named.map(({ token, results }) => (
              <div key={token} className="flex flex-col gap-1.5">
                <p className="px-2 text-[12px] text-muted-foreground">
                  For &ldquo;<span className="font-semibold text-foreground">{token}</span>&rdquo;
                  {results.length > 1 ? ` · ${results.length} match equally — choose one` : ""}
                </p>
                {results.map((result) => (
                  <PackageResultRow
                    key={result.profileId}
                    result={result}
                    added={addedProfileIds.has(result.profileId)}
                    onAdd={onAddPackage}
                    onRemove={onRemovePackage}
                  />
                ))}
              </div>
            ))}
          </div>
        ) : null
      )}
      {ai && (ai.loading || ai.matches.length > 0) ? (
        <AiMessageMatches
          className={sectionHighlight("ai")}
          ai={ai}
          addedTestIds={addedTestIds}
          addedProfileIds={addedProfileIds}
          onAdd={onAdd}
          onRemove={onRemove}
          onAddPackage={onAddPackage}
          onRemovePackage={onRemovePackage}
        />
      ) : null}
      <div className="mt-4">
        <NotAvailableSummary
          notFound={stillUnmatched}
          notOffered={notOffered}
          unavailable={unavailable}
          locationName={locationName}
        />
      </div>
    </div>
  );
}

// Names from the message the reader couldn't recognise, matched by meaning
// by the free in-browser AI. Each is shown with the words the customer used
// and is never added automatically: the agent confirms with + Add.
function AiMessageMatches({
  className,
  ai,
  addedTestIds,
  addedProfileIds,
  onAdd,
  onRemove,
  onAddPackage,
  onRemovePackage,
}: {
  className?: string;
  ai: MessageAiState;
  addedTestIds: Set<string>;
  addedProfileIds: Set<string>;
  onAdd: (result: SearchTestResult) => void;
  onRemove: (testId: string) => void;
  onAddPackage: (result: ProfileSearchResult) => void;
  onRemovePackage: (profileId: string) => void;
}) {
  return (
    <div
      data-check-section="ai"
      className={cn(
        "mt-4 flex flex-col gap-2 rounded-2xl border border-primary/15 bg-primary/[0.04] p-2.5 dark:bg-primary/[0.07]",
        className
      )}
    >
      <div className="flex items-center gap-2 px-1.5 pt-0.5 pb-0.5 text-[11px] font-semibold tracking-[0.08em] text-primary uppercase">
        <span className="grid size-6 place-items-center rounded-lg bg-card shadow-card">
          <SparklesIcon className={ai.loading ? "size-3.5 animate-pulse" : "size-3.5"} />
        </span>
        {ai.loading
          ? ai.preparing
            ? "Getting AI ready (first time on this computer only)…"
            : "Checking unrecognised names with AI…"
          : "AI matched"}
      </div>
      {[...ai.matches].sort((a, b) => Number(a.item.kind === "package") - Number(b.item.kind === "package")).map(({ token, confidence, item }) => (
        <div key={token} className="flex flex-col gap-1">
          <p className="px-1.5 text-[12px] text-muted-foreground">
            For &ldquo;<span className="font-semibold text-foreground">{token}</span>&rdquo;
            {confidence === "low" ? <span className="text-warning-foreground"> · possible match, please check</span> : ""}
          </p>
          {item.kind === "test" ? (
            <TestResultCard
              result={item.result}
              added={addedTestIds.has(item.result.testId)}
              onAdd={onAdd}
              onRemove={onRemove}
            />
          ) : (
            <PackageResultRow
              result={item.result}
              added={addedProfileIds.has(item.result.profileId)}
              onAdd={onAddPackage}
              onRemove={onRemovePackage}
            />
          )}
        </div>
      ))}
    </div>
  );
}
