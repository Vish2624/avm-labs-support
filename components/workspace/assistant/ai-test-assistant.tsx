"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { CopyIcon, ExternalLinkIcon, InfoIcon, SearchIcon, SparklesIcon, TriangleAlertIcon } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatTat, hasTat } from "@/lib/utils/format-tat";
import { formatCurrency } from "@/lib/utils/format-currency";
import { AvailabilityPill } from "../availability-pill";
import type { ServiceTypeFilter } from "@/lib/constants/service-types";
import { isPackage } from "@/lib/search/matching/is-package-name";
import { SAMPLE_SOURCE_NOTE, sampleLabel, sampleShortLabel } from "@/lib/ai-assistant/sample-guide";
import type { AiAnswer, AiAssistantResponse, AiSuggestion, FastingInfo, TestQuestionSubject } from "@/types/ai-assistant";


const BULLET = /^\s*[•\-*]\s+/;
const NOTE = /^note:/i;
/** A price as the app writes it, e.g. "5.620 BHD", "183.00 AED". */
const PRICE = /(\d[\d,]*\.\d+ (?:BHD|AED|SAR))/;

/**
 * Splits "Name – detail" on the en dash the replies use; null when there's
 * none. A plain hyphen isn't a separator — names like "HDL Cholesterol - Direct" contain one.
 */
function splitItem(text: string): [string, string] | null {
  const match = text.match(/^(.+?)\s+–\s+(.+)$/);
  return match ? [match[1], match[2]] : null;
}

/**
 * The reply as a WhatsApp message: test names in *bold* and the medical
 * note in _italics_ (WhatsApp's own markup), otherwise exactly the text shown.
 */
function toWhatsAppText(reply: string): string {
  return reply
    .split("\n")
    .map((line) => {
      if (NOTE.test(line.trim())) return `_${line.trim()}_`;
      if (!BULLET.test(line)) return line;
      const body = line.replace(BULLET, "");
      const parts = splitItem(body);
      return parts ? `• *${parts[0]}* – ${parts[1]}` : `• ${body}`;
    })
    .join("\n");
}

/** A detail with any price in it highlighted. */
function Detail({ text }: { text: string }) {
  return (
    <>
      {text.split(PRICE).map((part, index) =>
        PRICE.test(part) ? (
          <span key={index} className="font-semibold whitespace-nowrap text-primary tabular-nums">
            {part}
          </span>
        ) : (
          <span key={index}>{part}</span>
        )
      )}
    </>
  );
}

/**
 * The assistant's reply laid out for reading: the greeting/heading lines in
 * bold, "• Name – detail" lines as a list (name bold, detail muted, prices
 * highlighted), and the medical note as a small callout at the end.
 */
function FormattedReply({ text }: { text: string }) {
  // Group consecutive bullet lines into one list; keep paragraphs apart.
  const blocks: ({ kind: "text"; line: string } | { kind: "list"; items: string[] } | { kind: "note"; line: string })[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (NOTE.test(line)) blocks.push({ kind: "note", line });
    else if (BULLET.test(raw)) {
      const item = raw.replace(BULLET, "").trim();
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list") last.items.push(item);
      else blocks.push({ kind: "list", items: [item] });
    } else blocks.push({ kind: "text", line });
  }

  return (
    <div className="flex flex-col gap-3 text-[15px] leading-relaxed text-foreground">
      {blocks.map((block, index) => {
        if (block.kind === "note") {
          return (
            <p key={index} className="flex gap-2 rounded-xl bg-muted/70 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
              <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
              {block.line}
            </p>
          );
        }
        if (block.kind === "list") {
          return (
            <ul key={index} className="flex flex-col gap-2">
              {block.items.map((item, itemIndex) => {
                const parts = splitItem(item);
                return (
                  <li key={itemIndex} className="flex gap-2.5">
                    <span aria-hidden className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-primary/70" />
                    <span>
                      {parts ? (
                        <>
                          <span className="font-semibold">{parts[0]}</span>
                          <span className="text-muted-foreground"> — </span>
                          <span className="text-muted-foreground">
                            <Detail text={parts[1]} />
                          </span>
                        </>
                      ) : (
                        <Detail text={item} />
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          );
        }
        // The first line ("Hi! …") and any heading ending in ":" read bold.
        const heading = index === 0 || block.line.endsWith(":");
        return (
          <p key={index} className={heading ? "font-semibold" : undefined}>
            <Detail text={block.line} />
          </p>
        );
      })}
    </div>
  );
}

export function aiSuggestionKey(item: AiSuggestion): string {
  return item.kind === "test" ? `test:${item.testId}` : `package:${item.profileId}`;
}

/**
 * Asks /api/ai-assistant only when the agent submits (the "Ask Assistant" button),
 * never per keystroke — each question may call Gemini + Google Search.
 * Kept apart from the search box and pasted-message reader entirely.
 */
export function useAiAssistant(locationId: string, serviceType: ServiceTypeFilter) {
  const [state, setState] = useState<{
    loading: boolean;
    error: string | null;
    response: AiAssistantResponse | null;
    /** The location + filter the response was priced for. */
    key: string | null;
    /** The last question asked, re-asked when the location/filter changes. */
    question: string | null;
  }>({ loading: false, error: null, response: null, key: null, question: null });
  const key = JSON.stringify([locationId, serviceType]);
  // Only the latest request may update the answer — a slow reply for the
  // previous location must never overwrite the new one.
  const requestIdRef = useRef(0);

  const ask = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed || !locationId) return;
      const requestId = ++requestIdRef.current;
      setState((prev) => ({ ...prev, loading: true, error: null, question: trimmed }));
      try {
        const response = await fetch("/api/ai-assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: trimmed, locationId, serviceType }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? `Request failed (${response.status})`);
        }
        const answer = (await response.json()) as AiAssistantResponse;
        if (requestId !== requestIdRef.current) return;
        setState({ loading: false, error: null, response: answer, key, question: trimmed });
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        const message = error instanceof Error ? error.message : "Something went wrong";
        setState({ loading: false, error: message, response: null, key: null, question: trimmed });
      }
    },
    [locationId, serviceType, key]
  );

  // Prices are per location/service type: after switching either, the last
  // question is asked again for the new one.
  const staleQuestion = state.response && state.key !== key && !state.loading ? state.question : null;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one request per location switch, not a render loop
    if (staleQuestion) ask(staleQuestion);
  }, [staleQuestion, ask]);

  return { loading: state.loading, error: state.error, response: state.key === key ? state.response : null, ask };
}

export function AiQuestionForm({
  value,
  onChange,
  onSubmit,
  loading,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  loading: boolean;
}) {
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-3 avm-fade-up"
    >
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          // Enter asks; Shift+Enter is a new line (not mid IME composition).
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (value.trim() && !loading) onSubmit();
          }
        }}
        placeholder="Ask about the customer's need, e.g. “I want to lose weight, which tests should I check before taking any medicine?”"
        aria-label="Question for the Support Assistant"
        autoFocus
        className="min-h-28 w-full resize-y rounded-2xl border border-input bg-card px-4 py-3.5 text-[14.5px] leading-relaxed shadow-card outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-muted-foreground/75 focus:border-primary focus:ring-4 focus:ring-primary/12"
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs leading-relaxed text-muted-foreground">
          Suggests tests from our own test list — you choose what goes on the quote.
          <span className="max-md:hidden"> Enter to ask · Shift+Enter for a new line.</span>
        </span>
        <button
          type="submit"
          disabled={!value.trim() || loading}
          className="flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 text-[13.5px] font-semibold text-primary-foreground shadow-card transition-[background,translate,scale,box-shadow] duration-200 hover:-translate-y-px hover:shadow-lift active:scale-[0.97] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        >
          <SparklesIcon className={cn("size-4", loading && "animate-pulse")} />
          {loading ? "Thinking…" : "Ask Assistant"}
        </button>
      </div>
    </form>
  );
}

function MedicalNotice({ text }: { text: string }) {
  return (
    <div className="flex gap-3 rounded-2xl border border-warning/35 bg-warning/10 px-4 py-3.5 text-[12.5px] leading-relaxed">
      <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning-foreground" />
      <p>
        <span className="font-semibold">Medical information notice: </span>
        {text}
      </p>
    </div>
  );
}


const FASTING_PILL: Record<FastingInfo["required"], { label: string; className: string }> = {
  yes: { label: "Fasting required", className: "bg-warning/25 text-warning-foreground" },
  recommended: { label: "Fasting preferred", className: "bg-warning/15 text-warning-foreground" },
  no: { label: "No fasting", className: "bg-success/15 text-success-foreground" },
};

function FastingPill({ fasting }: { fasting: FastingInfo }) {
  const pill = FASTING_PILL[fasting.required];
  return (
    <span title={fasting.note} className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap", pill.className)}>
      {pill.label}
    </span>
  );
}

/** The sample(s) to collect: "EDTA", or "EDTA + Serum + Urine" for a package; the tests in each on hover. */
function SamplePill({ item }: { item: AiSuggestion }) {
  if (item.samples.length === 0) return null;
  const title = item.samples
    .map((sample) => (item.kind === "package" ? `${sampleLabel(sample)}: ${sample.tests.join(", ")}` : sampleLabel(sample)))
    .join("\n");
  return (
    <span title={title} className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold tracking-wide whitespace-nowrap text-foreground/80">
      {item.samples.map(sampleShortLabel).join(" + ")}
    </span>
  );
}

const VERDICT_HEADLINE: Record<TestQuestionSubject, Partial<Record<NonNullable<AiAnswer["verdict"]>, string>>> = {
  fasting: {
    yes: "Yes — fasting is needed",
    no: "No — fasting is not needed",
    preferred: "Fasting is preferred, not strictly required",
    depends: "Depends on the test",
  },
  availability: { yes: "Yes — available", no: "Not available", depends: "Depends" },
  sample: {},
  components: {},
  price: {},
  tat: {},
  details: {},
  general: {},
  profile_match: { yes: "A profile has all these tests", no: "No single profile has all these tests" },
};

/** The direct reply to a question about named tests: a Yes/No headline plus the per-test lines. */
function AnswerCard({ answer }: { answer: AiAnswer }) {
  const headline = answer.verdict ? VERDICT_HEADLINE[answer.subject][answer.verdict] : null;
  return (
    <div className="rounded-2xl border border-border bg-card px-5 py-4 shadow-card avm-fade-up">
      {headline ? (
        <p
          className={cn(
            "text-[17px] font-semibold",
            answer.verdict === "no" && answer.subject === "fasting" && "text-success-foreground",
            answer.verdict === "yes" && answer.subject === "fasting" && "text-warning-foreground",
            answer.verdict === "yes" && answer.subject === "availability" && "text-success-foreground"
          )}
        >
          {headline}
        </p>
      ) : null}
      <p className={cn("text-[14px] leading-relaxed whitespace-pre-line", headline && "mt-2")}>{answer.text}</p>
      {answer.subject === "fasting" ? (
        <p className="mt-3 border-t border-border pt-2.5 text-[12px] text-muted-foreground">
          General guidance — always follow the doctor&apos;s or the lab&apos;s specific instructions.
        </p>
      ) : null}
    </div>
  );
}

// One suggestion: name, code, price here, why it's relevant, TAT,
// availability and fasting. The whole row toggles its checkbox.
function SuggestionRow({
  item,
  checked,
  onCheckedChange,
}: {
  item: AiSuggestion;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const unavailable = item.availability === "unavailable";
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border border-transparent px-3 py-3 transition-colors hover:bg-muted/60 avm-row-in",
        checked && "border-primary/15 bg-primary/[0.05] hover:bg-primary/[0.07]",
        // Not offered here: flagged in red so it isn't quoted by mistake.
        unavailable && "border border-destructive/30 bg-destructive/[0.06] hover:bg-destructive/10"
      )}
    >
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onCheckedChange(Boolean(value))}
        aria-label={`Select ${item.name}`}
        className="mt-1"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("text-[15px] font-semibold", unavailable && "text-destructive")}>{item.name}</span>
          <span className="rounded-md bg-muted px-1.5 py-px font-mono text-[11.5px] text-muted-foreground">{item.code}</span>
          {item.kind === "package" ? (
            <span
              title={item.tests.map((test) => test.officialName).join(", ")}
              className="rounded-md bg-primary/8 px-1.5 py-px text-[10.5px] font-semibold tracking-wide text-primary"
            >
              {isPackage(item) ? "PACKAGE" : "PROFILE"} · {item.tests.length} tests
            </span>
          ) : null}
          <span
            className={cn(
              "ml-auto text-[14px] font-semibold whitespace-nowrap tabular-nums",
              unavailable ? "text-destructive line-through" : "text-primary"
            )}
          >
            {formatCurrency(item.price)}
          </span>
        </div>
        <span className="text-[13px] leading-relaxed text-foreground/80">{item.reason}</span>
        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
          {hasTat(item.tatText) ? <span className="whitespace-nowrap">Ready in {formatTat(item.tatText)}</span> : null}
          <AvailabilityPill status={item.availability} />
          <SamplePill item={item} />
          {item.fasting ? <FastingPill fasting={item.fasting} /> : null}
        </div>
      </div>
    </label>
  );
}

export function AiAssistantResults({
  loading,
  error,
  response,
  locationName,
  onOpenInSearch,
}: {
  loading: boolean;
  error: string | null;
  response: AiAssistantResponse | null;
  locationName: string | null;
  /** Switches to Test search with this query (the selected tests' codes, comma-separated). */
  onOpenInSearch: (query: string) => void;
}) {
  // Selection is keyed by the response it belongs to, so a new answer starts
  // from its own defaults (highly relevant + available ticked).
  const [selection, setSelection] = useState<{ response: AiAssistantResponse | null; keys: Set<string> }>({
    response: null,
    keys: new Set(),
  });

  const defaultKeys = useMemo(
    () =>
      new Set(
        (response?.results ?? [])
          .filter((item) => item.relevanceLevel === "high" && item.availability === "available")
          .map(aiSuggestionKey)
      ),
    [response]
  );
  const selectedKeys = selection.response === response ? selection.keys : defaultKeys;

  if (loading) {
    return (
      <div className="flex flex-col gap-3 px-1 pt-2" aria-busy>
        <div className="flex items-center gap-3 rounded-2xl border border-primary/15 bg-primary/[0.05] px-4 py-3 dark:bg-primary/[0.08]">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-card text-primary shadow-card">
            <SparklesIcon className="size-4 animate-pulse" />
          </span>
          <span className="text-[13.5px] font-medium">Understanding the question…</span>
        </div>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-2xl" />
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <p className="mx-1 mt-2 flex items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0" />
        <span>Couldn&apos;t get suggestions: {error}</span>
      </p>
    );
  }
  if (!response) {
    return (
      <div className="flex flex-col items-center gap-2 px-8 pt-14 text-center">
        <span className="mb-1 grid size-12 place-items-center rounded-2xl bg-primary/8 text-primary">
          <SparklesIcon className="size-5" />
        </span>
        <p className="text-[15px] font-semibold">Support Assistant</p>
        <div className="mt-2 flex max-w-[460px] flex-wrap justify-center gap-2">
          {["Tests for hair fall", "Diabetes checkup", "PCOS tests", "Does thyroid test need fasting?", "Price of HbA1c"].map(
            (example) => (
              <span
                key={example}
                className="rounded-full border border-border bg-card px-3 py-1 text-[12.5px] font-medium text-muted-foreground shadow-card"
              >
                {example}
              </span>
            )
          )}
        </div>
      </div>
    );
  }

  // Tests first, then profiles, then packages (the sort keeps relevance order within each).
  const order = (item: AiSuggestion) => (item.kind === "test" ? 0 : isPackage(item) ? 2 : 1);
  const results = [...response.results].sort((a, b) => order(a) - order(b));
  const high = results.filter((item) => item.relevanceLevel === "high");
  const maybe = results.filter((item) => item.relevanceLevel === "medium");
  const selectedItems = results.filter((item) => selectedKeys.has(aiSuggestionKey(item)));

  function setChecked(item: AiSuggestion, checked: boolean) {
    const next = new Set(selectedKeys);
    if (checked) next.add(aiSuggestionKey(item));
    else next.delete(aiSuggestionKey(item));
    setSelection({ response, keys: next });
  }

  function selectAll(select: boolean) {
    setSelection({ response, keys: new Set(select ? results.map(aiSuggestionKey) : []) });
  }

  // The selected tests go to Test search as a code list ("FERR, TSH, LIPID"),
  // which reads each one — with its price — ready to add to the quotation.
  function openInSearch() {
    if (selectedItems.length === 0) return;
    onOpenInSearch(selectedItems.map((item) => item.code).join(", "));
  }

  const allSelected = results.length > 0 && selectedItems.length === results.length;
  const actions = (
    <div className="flex flex-wrap items-center gap-2 px-1 pt-1">
      <button
        type="button"
        onClick={openInSearch}
        disabled={selectedItems.length === 0}
        className="flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-[13.5px] font-semibold text-primary-foreground shadow-card transition-[background,translate,scale,box-shadow] duration-200 hover:-translate-y-px hover:shadow-lift active:scale-[0.97] disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
      >
        <SearchIcon className="size-4" />
        Open selected in Test search ({selectedItems.length})
      </button>
      <button
        type="button"
        onClick={() => selectAll(!allSelected)}
        className="h-10 rounded-xl border border-border bg-card px-4 text-[13.5px] font-semibold shadow-card transition-[background,translate,scale] duration-200 hover:-translate-y-px hover:bg-muted active:scale-[0.97]"
      >
        {allSelected ? "Clear selection" : "Select all"}
      </button>
    </div>
  );

  const reply = response.reply;

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Couldn't copy");
    }
  }

  const renderGroup = (title: string, items: AiSuggestion[]) =>
    items.length === 0 ? null : (
      <div className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-2 shadow-card">
        <span className="flex items-center gap-2 px-2 pt-1.5 pb-1 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
          <span aria-hidden className="size-1.5 rounded-full bg-primary" />
          {title}
          <span className="rounded-full bg-primary/8 px-1.5 py-px text-[10.5px] tracking-normal text-primary tabular-nums">
            {items.length}
          </span>
        </span>
        {items.map((item) => (
          <SuggestionRow
            key={aiSuggestionKey(item)}
            item={item}
            checked={selectedKeys.has(aiSuggestionKey(item))}
            onCheckedChange={(checked) => setChecked(item, checked)}
          />
        ))}
      </div>
    );

  if (reply) {
    // Chat-style: the question, the ready-to-send reply, then (when there
    // are any) the tests it mentions, to tick and open in Test search.
    const answer = response.answer;
    const headline = answer?.verdict ? VERDICT_HEADLINE[answer.subject][answer.verdict] : null;
    return (
      <div className="flex flex-col gap-4 px-1 pt-2">
        <div className="flex flex-col gap-2.5">
          <p className="max-w-[85%] self-end rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-[14.5px] leading-relaxed text-primary-foreground shadow-card avm-fade-up">
            {response.query}
          </p>
          <div className="group relative w-full max-w-[640px] self-start rounded-2xl rounded-bl-md border border-border bg-card px-5 py-4.5 shadow-card avm-fade-up">
            {headline && answer ? (
              <p
                className={cn(
                  "mb-3.5 inline-flex rounded-full px-3.5 py-1.5 text-[14px] font-semibold",
                  answer.subject === "fasting" && answer.verdict === "no" && "bg-success/15 text-success-foreground",
                  answer.subject === "fasting" && answer.verdict !== "no" && "bg-warning/15 text-warning-foreground",
                  answer.subject === "availability" && answer.verdict === "yes" && "bg-success/15 text-success-foreground",
                  answer.subject === "availability" && answer.verdict !== "yes" && "bg-muted text-foreground"
                )}
              >
                {headline}
              </p>
            ) : null}
            <FormattedReply text={reply} />
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
              <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <SparklesIcon className="size-3 text-primary" />
                {response.engine === "gemini" ? "Support Assistant" : "From our records"}
                {locationName ? ` · ${locationName}` : ""}
              </span>
              <button
                type="button"
                onClick={() => copyText(toWhatsAppText(reply))}
                className="flex h-8 items-center gap-1.5 rounded-full bg-primary/8 px-3 text-[12.5px] font-semibold text-primary transition-[background,scale] duration-200 hover:bg-primary/15 active:scale-95"
              >
                <CopyIcon className="size-3.5" /> Copy
              </button>
            </div>
          </div>
        </div>

        {/* The profile finder's full breakdown for the agent: every option,
            what each leaves out, and the individual prices. */}
        {answer?.subject === "profile_match" ? <AnswerCard answer={{ ...answer, verdict: null }} /> : null}

        {/* Sample/details answers: what's from our records and what's general practice (the tube). */}
        {answer?.subject === "sample" || answer?.subject === "details" ? (
          <p className="flex gap-2 rounded-xl bg-muted/60 px-3.5 py-2.5 text-[12px] leading-relaxed text-muted-foreground">
            <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
            {SAMPLE_SOURCE_NOTE}
          </p>
        ) : null}

        {results.length > 0 ? (
          <>
            {renderGroup(answer?.subject === "profile_match" ? "Profiles and tests to quote" : "Tests in our list", results)}
            {actions}
          </>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 px-1 pt-2">
      <div className="rounded-2xl border border-primary/15 bg-primary/[0.05] px-5 py-4 dark:bg-primary/[0.08] avm-fade-up">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em] text-primary uppercase">
            <span className="grid size-6 place-items-center rounded-lg bg-card shadow-card">
              <SparklesIcon className="size-3.5" />
            </span>
            AI Understanding
          </span>
          <span className="text-[11.5px] text-muted-foreground">
            {response.engine === "gemini" ? "Gemini" : "Built-in test guide"}
            {locationName ? ` · ${locationName}` : ""}
          </span>
        </div>
        <p className="mt-2.5 text-[13px] text-muted-foreground italic">“{response.query}”</p>
        {response.topic ? (
          <p className="mt-1.5 text-[15px] font-semibold">
            {response.topic}
            {response.intent ? <span className="font-normal text-muted-foreground"> — {response.intent}</span> : null}
          </p>
        ) : null}
      </div>

      {response.answer ? <AnswerCard answer={response.answer} /> : null}

      {response.kind === "test_question" ? (
        <>
          {renderGroup(response.answer?.subject === "general" ? "Related tests in our list" : "Test details", results)}
          {actions}
        </>
      ) : results.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card px-5 py-4 text-[13.5px] shadow-card">
          <p className="font-semibold">No sufficiently relevant test was found in the current test list.</p>
          <p className="mt-1 text-muted-foreground">Try describing the customer&apos;s condition, symptom, or testing purpose.</p>
        </div>
      ) : (
        <>
          {renderGroup("Highly relevant", high)}
          {renderGroup("May be relevant", maybe)}
          {actions}
        </>
      )}

      {response.unavailableNote ? (
        <p className="px-2 text-[12.5px] leading-relaxed text-muted-foreground">{response.unavailableNote}</p>
      ) : null}

      <MedicalNotice text={response.warning} />

      {response.sources.length > 0 ? (
        <div className="mb-2 flex flex-col gap-1.5 rounded-2xl border border-border bg-card px-4 py-3.5 shadow-card">
          <span className="pb-0.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
            Sources (Google Search)
          </span>
          {response.sources.map((source) => (
            <a
              key={source.uri}
              href={source.uri}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 truncate text-[12.5px] text-primary hover:underline"
            >
              <ExternalLinkIcon className="size-3 shrink-0" />
              {source.title}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}
