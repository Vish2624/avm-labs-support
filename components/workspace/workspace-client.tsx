"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ServiceTypeFilterSelector } from "./search/service-type-filter";
import { TestSearch } from "./search/test-search";
import { SearchResults } from "./search/search-results";
import { useWorkspaceSearch } from "./search/use-workspace-search";
import { useSemanticMessageMatches } from "./search/use-semantic-search";
import { MessageExtractionResults, useMessageExtraction } from "./paste/message-extractor";
import { PasteForm } from "./paste/paste-form";
import { useImagePaste } from "./paste/use-image-paste";
import { preloadImageReader } from "./paste/image-reader";
import { QuotationPanel } from "./quote/quotation-panel";
import { PackageSuggestions } from "./quote/package-suggestions";
import { useQuote, useTestsInQuotedProfiles } from "./quote/quote-provider";
import { lineKey, toPackageLine, toTestLine } from "./quote/quote-lines";
import { useProfileSuggestions } from "./quote/use-profile-suggestions";
import { AiAssistantResults, AiQuestionForm, useAiAssistant } from "./assistant/ai-test-assistant";
import { ClearSearchButton, MobileViewSwitch, WorkspaceModeTabs, type WorkspaceTab } from "./workspace-mode-tabs";
import { useResizableSplit } from "./use-resizable-split";
import { usePersistedInputs } from "./use-persisted-inputs";
import { useWorkspaceShortcuts } from "./use-workspace-shortcuts";
import type { SearchCatalog } from "@/lib/search/catalog/search-catalog";
import { sumMoney } from "@/lib/pricing/money";
import { missingTestNames } from "@/lib/whatsapp/quote-table";
import { generateWhatsAppResponse } from "@/lib/whatsapp/generate-response";
import { parametersOf } from "@/lib/search/reading/included-parameters";
import type { ServiceTypeFilter } from "@/lib/constants/service-types";
import { AVAILABILITY_LABELS } from "@/lib/constants/availability";
import { cn } from "@/lib/utils";
import { writeParamToUrl, writeTabToUrl } from "@/lib/utils/url-tab";
import type { SearchTestResult } from "@/types/search";
import type { ProfileSearchResult, ProfileSuggestion } from "@/types/profile";
import type { Quotation } from "@/types/quotation";
import type { FastingInfo } from "@/types/ai-assistant";
import { calculatedIsOrderable } from "./search/calculated-result-card";

export type { WorkspaceTab };

const EMPTY_TOKENS: string[] = [];
const NO_SAMPLE_TYPES: Record<string, string> = {};
const NO_FASTING: Record<string, FastingInfo> = {};

/**
 * The Quote Builder: find tests (search, paste text/image, or the Support
 * Assistant) on the left; the quotation and WhatsApp reply on the right.
 * Each area's logic lives in its own folder (search/, paste/, quote/,
 * assistant/) — this component only wires them together.
 */
export function WorkspaceClient({
  initialTab = "search",
  initialServiceType = "all",
  initialCatalogs = {},
  homeCollectionLimits = {},
  sampleTypes = NO_SAMPLE_TYPES,
  fasting = NO_FASTING,
}: {
  initialTab?: WorkspaceTab;
  initialServiceType?: ServiceTypeFilter;
  /** Search catalogs rendered into the page, keyed by their /api/search/catalog URL. */
  initialCatalogs?: Record<string, SearchCatalog>;
  /** Each location's free home collection limit (minor units), from the website's rules. */
  homeCollectionLimits?: Record<string, number>;
  /** VSoft sample types by upper-cased test/profile code, for the WOE copy. */
  sampleTypes?: Record<string, string>;
  /** Fasting by quote line key, for the Table copy. */
  fasting?: Record<string, FastingInfo>;
}) {
  const {
    locationId,
    selectedLocation,
    lineItems,
    addLineItem,
    addLineItems,
    removeLineItem,
    applyPackage,
    clear,
    customerName,
    setCustomerName,
    missingTests,
    setMissingTests,
  } = useQuote();
  const locationName = selectedLocation?.name ?? null;

  // "All" searches both service types at once, grouped in the results —
  // it's a search-time filter only, not a property of the quote itself
  // (each line item already carries its own real ServiceType).
  const [serviceTypeFilter, setServiceTypeFilter] = useState<ServiceTypeFilter>(initialServiceType);
  useEffect(() => writeParamToUrl("type", serviceTypeFilter, "all"), [serviceTypeFilter]);
  // In the URL, so a refresh stays on this tab.
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  useEffect(() => writeTabToUrl(tab, "search"), [tab]);
  // Phones show one column at a time.
  const [mobileView, setMobileView] = useState<"search" | "quote">("search");

  const [query, setQuery] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  // A pasted message is only read when the agent asks for it (Find tests
  // button / Enter), not on every keystroke while they paste or edit.
  const [pasteText, setPasteText] = useState("");
  const [submittedPasteText, setSubmittedPasteText] = useState("");
  // The Support Assistant's own question box, separate from search and paste.
  const [aiQuestion, setAiQuestion] = useState("");

  usePersistedInputs(
    { query, pasteText, submittedPasteText },
    (saved) => {
      if (saved.query) setQuery(saved.query);
      if (saved.pasteText !== undefined) setPasteText(saved.pasteText);
      if (saved.submittedPasteText !== undefined) setSubmittedPasteText(saved.submittedPasteText);
    },
    searchInputRef
  );

  /** Opens the paste tab and reads `text` straight away. */
  function readMessage(text: string) {
    setTab("paste");
    setPasteText(text);
    setSubmittedPasteText(text);
  }

  const image = useImagePaste({
    locationId,
    serviceType: serviceTypeFilter,
    onStart: () => setTab("paste"),
    onText: (text) => {
      setPasteText(text);
      setSubmittedPasteText(text);
    },
  });
  // Warm the image reader up as soon as the paste tab opens.
  useEffect(() => {
    if (tab === "paste") preloadImageReader();
  }, [tab]);

  useWorkspaceShortcuts(searchInputRef, {
    onSearchTab: tab === "search",
    focusSearch: () => {
      setTab("search");
      searchInputRef.current?.focus();
    },
    editQuery: setQuery,
    searchFor: (text) => {
      setTab("search");
      setQuery(text);
      searchInputRef.current?.focus();
    },
    readMessage,
    readImage: image.handleImage,
  });

  const { columnsRef, leftPercent, resizing, startResize, resetSplit } = useResizableSplit();

  const search = useWorkspaceSearch({
    query,
    locationId,
    serviceTypeFilter,
    enabled: tab === "search",
    initialCatalogs,
  });

  // The search box is for typed searches only; lists, messages and images
  // go through the "Paste text or image" tab.
  const extraction = useMessageExtraction(tab === "paste" ? submittedPasteText : "", locationId, serviceTypeFilter, true);
  // Free in-browser AI for names the reader couldn't recognise — only as a
  // backup when Gemini didn't read the message.
  const messageAi = useSemanticMessageMatches(
    extraction.loading ? EMPTY_TOKENS : extraction.unmatched,
    locationId,
    serviceTypeFilter,
    extraction.readBy === "rules"
  );

  const profiles = useProfileSuggestions(lineItems, locationId);
  const inQuotedProfiles = useTestsInQuotedProfiles();
  const aiAssistant = useAiAssistant(locationId, serviceTypeFilter);

  // The search column's own "Clear all": the search box, the pasted text,
  // what was read from it and the attached image — the quote is untouched.
  const hasSearchInput = Boolean(query || search.debouncedQuery || pasteText || submittedPasteText || image.preview);
  function clearSearch() {
    setQuery("");
    setPasteText("");
    setSubmittedPasteText("");
    image.clearImage();
    if (tab === "search") searchInputRef.current?.focus();
  }

  // Adding from a pasted message makes that message part of the quote, so the
  // tests in it we couldn't offer join the Table copy's missing tests. Once
  // per message and quote: a name the agent takes off the list stays off.
  const notedMessage = useRef<string[] | null>(null);
  function noteMissingTests() {
    if (tab !== "paste" || extraction.loading) return;
    if (lineItems.length > 0 && notedMessage.current === extraction.unmatched) return;
    notedMessage.current = extraction.unmatched;
    const names = [
      ...extraction.unmatched,
      // With IST or OST picked, "not offered" may only mean it's the other type.
      ...(serviceTypeFilter === "all" ? extraction.notOffered.map((test) => test.officialName) : []),
      ...(extraction.calculated ?? []).filter((result) => !calculatedIsOrderable(result)).map((result) => result.officialName),
    ];
    if (names.length > 0) setMissingTests(missingTestNames([missingTests, ...names].join("\n")).join("\n"));
  }

  function handleAdd(result: SearchTestResult) {
    noteMissingTests();
    addLineItem(toTestLine(result));
    // Still added (the agent may be quoting ahead), but flagged right away.
    if (result.availability !== "available") {
      toast.warning(`${result.officialName} added · ${AVAILABILITY_LABELS[result.availability].toLowerCase()}`);
    }
  }

  // `note`: what's still to check after adding them ("Still to check below: 2 profiles").
  function handleAddMany(results: SearchTestResult[], note?: string) {
    if (results.length === 0) return;
    noteMissingTests();
    addLineItems(results.map(toTestLine));
    toast.success(`${results.length} test${results.length === 1 ? "" : "s"} added`, note ? { description: note } : undefined);
  }

  const removeTest = (testId: string) => removeLineItem({ kind: "test", testId });
  const addPackage = (result: ProfileSearchResult | ProfileSuggestion) => {
    noteMissingTests();
    applyPackage(toPackageLine(result));
  };
  const removePackage = (profileId: string) => removeLineItem({ kind: "package", profileId });

  // Enter in the search box adds the top result that isn't already in the
  // quote, then clears the box for the next one — so an agent can type a
  // customer's list without touching the mouse. The top result is the exact
  // match when there is one (a test before a profile — "iron" is the Iron
  // test, "lipid profile" the profile), and never a lookalike listed below
  // it; otherwise the first test not on the quote yet (in_house before
  // outsource), or else the first profile.
  function handleSearchSubmit() {
    const typed = query.trim();
    if (!typed) return;
    const { exact, tests, profiles: matchedProfiles, stillSearching } = search.resultsFor(typed);
    const isNewTest = (result: SearchTestResult) =>
      !profiles.addedTestIds.has(result.testId) && !inQuotedProfiles.has(result.testId);
    const isNewProfile = (result: ProfileSearchResult) => !profiles.addedProfileIds.has(result.profileId);
    const addTest = (result: SearchTestResult) => {
      handleAdd(result);
      search.telemetry.recordPick(result.testId);
      toast.success(`Added ${result.officialName}`);
      setQuery("");
    };
    // A test found through what it includes ("hematocrit" -> the Complete
    // Blood Count) that's on the quote already: what was asked for joins the
    // list under it, and nothing else is added for it.
    const noteIncluded = (result: SearchTestResult) => {
      const asked = parametersOf(result);
      const line = lineItems.find((item) => item.kind === "test" && item.testId === result.testId);
      const listed = line?.kind === "test" ? (line.includedParameters ?? []) : [];
      const added = asked.filter((name) => !listed.includes(name));
      if (line && added.length > 0) {
        addLineItem(toTestLine(result));
        toast.success(`${added.join(", ")} — included in ${result.officialName}`, {
          description: "Listed under it on the quote",
        });
        setQuery("");
      } else {
        toast.info(`${asked.join(", ")} — included in ${result.officialName}, already in the quote`);
      }
    };

    if (exact.tests.length + exact.profiles.length + exact.calculated.length > 0) {
      const test = exact.tests.find(isNewTest);
      if (test) return addTest(test);
      const profile = exact.profiles.find(isNewProfile);
      if (profile) {
        addPackage(profile);
        setQuery("");
        return;
      }
      const included = exact.tests.find((result) => parametersOf(result).length > 0);
      if (included) return noteIncluded(included);
      if (exact.tests.length + exact.profiles.length === 0) {
        // Only a calculated parameter: what to add for it is on its card.
        toast.info(`${exact.calculated[0].officialName} is worked out from other tests — add them from its card`);
        return;
      }
      toast.info("Already in the quote");
      return;
    }

    // The top result found through what it includes ("MCV" -> the Complete
    // Blood Count) and on the quote already: noted under it, never a
    // lookalike test or a profile added in its place.
    const top = tests[0];
    if (top && !isNewTest(top) && parametersOf(top).length > 0) return noteIncluded(top);
    const next = tests.find(isNewTest);
    if (next) return addTest(next);
    const nextProfile = matchedProfiles.find(isNewProfile);
    if (nextProfile) {
      addPackage(nextProfile);
      setQuery("");
      return;
    }
    toast.info(
      tests.length + matchedProfiles.length > 0
        ? "Already in the quote"
        : stillSearching
          ? "Still searching…"
          : `Nothing matches “${typed}”`
    );
  }

  const quotation: Quotation = useMemo(
    () => ({
      locationId,
      // Each line with its VSoft sample type, for the WOE copy.
      lineItems: lineItems.map((item) => ({ ...item, sampleType: sampleTypes[item.code.trim().toUpperCase()] ?? null })),
      customerName,
      total: sumMoney(
        lineItems.map((item) => item.price),
        selectedLocation?.currencyCode ?? lineItems[0]?.price.currency ?? "AED"
      ),
      freeHomeCollection: lineItems.some(
        (item) =>
          item.kind === "package" &&
          homeCollectionLimits[locationId] !== undefined &&
          item.price.amount >= homeCollectionLimits[locationId]
      ),
    }),
    [locationId, lineItems, customerName, selectedLocation, homeCollectionLimits, sampleTypes]
  );
  const whatsappReplies = useMemo(
    () => ({
      detailed: generateWhatsAppResponse(quotation, "detailed"),
      summary: generateWhatsAppResponse(quotation, "summary"),
      woe: generateWhatsAppResponse(quotation, "woe"),
    }),
    [quotation]
  );
  const locationLabel = selectedLocation ? `${selectedLocation.name} · prices in ${selectedLocation.currencyCode}` : null;

  return (
    <div className="flex h-full flex-col">
      <div ref={columnsRef} className="flex min-h-0 flex-1 items-stretch overflow-hidden md:gap-1 md:p-4">
        <section
          aria-label="Find tests"
          style={{ width: `${leftPercent}%` }}
          className={cn(
            "flex h-full flex-none flex-col overflow-hidden max-md:w-full! md:min-w-[380px] md:rounded-[20px] md:border md:border-border md:bg-card md:shadow-card",
            mobileView === "quote" && "max-md:hidden"
          )}
        >
          {/* Static: mode tabs, filters and the search/paste box never scroll —
              only the results below them do. */}
          <div
            className="flex shrink-0 flex-col gap-3 border-b border-border px-4 pt-4 pb-3.5 md:gap-4 md:px-6 md:pt-5 md:pb-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <WorkspaceModeTabs tab={tab} onChange={setTab} />
              <div className="flex items-center gap-2 max-md:w-full max-md:justify-between">
                <ServiceTypeFilterSelector value={serviceTypeFilter} onChange={setServiceTypeFilter} />
                {tab !== "ai" && hasSearchInput ? <ClearSearchButton onClick={clearSearch} disabled={image.reading} /> : null}
              </div>
            </div>

            {tab === "search" ? (
              <div key="search" className="avm-fade-up">
                <TestSearch
                  value={query}
                  onChange={setQuery}
                  onSubmit={handleSearchSubmit}
                  inputRef={searchInputRef}
                  onPasteMessage={readMessage}
                  onPasteImage={image.handleImage}
                />
              </div>
            ) : tab === "ai" ? (
              <div key="ai" className="avm-fade-up">
                <AiQuestionForm
                  value={aiQuestion}
                  onChange={setAiQuestion}
                  onSubmit={() => {
                    // The answer repeats the question, so the box is freed for the next one.
                    aiAssistant.ask(aiQuestion);
                    setAiQuestion("");
                  }}
                  loading={aiAssistant.loading}
                />
              </div>
            ) : (
              <PasteForm
                key="paste"
                value={pasteText}
                onChange={(text) => {
                  setPasteText(text);
                  if (!text.trim()) setSubmittedPasteText("");
                }}
                onSubmit={() => setSubmittedPasteText(pasteText.trim())}
                finding={extraction.loading}
                image={image}
              />
            )}
          </div>

          {/* Scrollable: results only. */}
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-5 md:px-5">
            {tab === "ai" ? (
              <AiAssistantResults
                loading={aiAssistant.loading}
                error={aiAssistant.error}
                response={aiAssistant.response}
                locationName={locationName}
                // The selected tests' codes, read (with prices) by the paste reader.
                onOpenInSearch={readMessage}
              />
            ) : tab === "search" ? (
              <SearchResults
                query={search.debouncedQuery}
                browsing={search.browsing}
                aiFound={search.aiFound}
                aiSearching={search.aiSearching}
                exact={search.exact}
                locationName={locationName}
                groups={search.groups}
                calculated={search.calculated}
                showGroupHeaders={serviceTypeFilter === "all" || search.browsing}
                addedTestIds={profiles.addedTestIds}
                addedProfileIds={profiles.addedProfileIds}
                onAdd={(result) => {
                  handleAdd(result);
                  search.telemetry.recordPick(result.testId);
                }}
                onAddMany={handleAddMany}
                onRemove={removeTest}
                onAddPackage={addPackage}
                onRemovePackage={removePackage}
                onSuggestion={setQuery}
                catalogEmpty={search.catalogEmpty}
              />
            ) : (
              <MessageExtractionResults
                text={submittedPasteText}
                detected={extraction.detected}
                packages={extraction.packages}
                notOffered={extraction.notOffered}
                calculated={extraction.calculated}
                unmatched={extraction.unmatched}
                locationName={locationName}
                loading={extraction.loading}
                addedTestIds={profiles.addedTestIds}
                onAdd={handleAdd}
                onRemove={removeTest}
                onAddMany={handleAddMany}
                addedProfileIds={profiles.addedProfileIds}
                onAddPackage={addPackage}
                onRemovePackage={removePackage}
                ai={messageAi}
                readingImage={image.reading}
              />
            )}
          </div>

          <PackageSuggestions
            suggestions={profiles.suggestions}
            loading={profiles.loading}
            hasSelection={lineItems.length > 0}
            lineItems={lineItems}
            locationName={locationName}
            onUse={addPackage}
          />
        </section>

        {/* Drag to resize the two columns; double-click resets the split. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize columns"
          title="Drag to resize · double-click to reset"
          onPointerDown={(event) => {
            event.preventDefault();
            startResize();
          }}
          onDoubleClick={resetSplit}
          className="group relative w-3 shrink-0 cursor-col-resize touch-none max-md:hidden"
        >
          <div
            className={cn(
              "absolute inset-y-0 left-0 w-3",
              "after:absolute after:top-1/2 after:left-1/2 after:h-10 after:w-1 after:-translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:bg-border after:transition-[background,height] after:duration-200",
              "group-hover:after:h-16 group-hover:after:bg-primary/50",
              resizing && "after:h-16 after:bg-primary"
            )}
          />
        </div>

        <aside
          aria-label="Quotation"
          className={cn(
            "h-full flex-1 overflow-hidden bg-card transition-colors duration-300 md:min-w-[340px] md:rounded-[20px] md:border md:border-border md:shadow-card",
            mobileView === "search" && "max-md:hidden"
          )}
        >
          <QuotationPanel
            quotation={quotation}
            whatsappReplies={whatsappReplies}
            locationLabel={locationLabel}
            customerName={customerName}
            onCustomerNameChange={setCustomerName}
            fasting={fasting}
            missingTests={missingTests}
            onMissingTestsChange={setMissingTests}
            onRemove={(item) => removeLineItem(lineKey(item))}
            onClear={clear}
          />
        </aside>
      </div>

      <MobileViewSwitch view={mobileView} onChange={setMobileView} quoteCount={lineItems.length} />
    </div>
  );
}
