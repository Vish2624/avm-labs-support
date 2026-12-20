import "server-only";
import { IMAGE_MODELS, READER_MODELS, geminiGenerate } from "@/lib/ai/gemini";
import { browseProfiles, browseTests } from "../catalog/browse-catalog";
import { isPackage } from "../matching/is-package-name";
import { listActiveAliases } from "@/lib/database/aliases";
import { dropNotAMatch } from "./not-a-match";

/** Other names listed per test in the readers' catalog — enough for the common ones, without bloating the prompt. */
const MAX_LISTED_ALIASES = 4;
import type { ServiceType } from "@/lib/constants/service-types";

/** Marks a requested item that isn't in the catalog list, as the customer wrote it. */
const NOT_LISTED = "?";

const INSTRUCTIONS = `You help a diagnostic lab's support agent. Below is a customer's message (or a prescription's text) and the lab's list of tests and profiles at this branch, one per line as "CODE | name".

Find every lab test or profile the customer is asking for, and reply with one line per item:
- If it is in the list, write its CODE exactly as listed. Match by meaning, not only spelling: abbreviations, common names, typos and other languages all count ("sugar test" = fasting blood sugar, "RFT" = kidney function tests, "vit d" = vitamin D, "thyroid" = the thyroid profile if listed).
- Prefer a profile when the customer names a profile or panel ("lipid profile", "kidney function"); otherwise the single test.
- A parameter measured as part of a listed test counts as that test: MCV, MCH, hematocrit (PCV), hemoglobin, platelet count or the white cell counts are in the complete blood count; urine pH, specific gravity or pus cells are in the urine analysis. Write that test's CODE.
- If it is NOT in the list, write "${NOT_LISTED}" followed by the name as the customer wrote it (e.g. "${NOT_LISTED}Vitamin K").
- Split combined items ("vit D and B12" = two lines). Never repeat an item.
Ignore everything that is not a test request: greetings, names, dates, prices, questions about timing or home collection, symptoms, medicines.
Reply with the lines only — no numbering, bullets or explanations. If nothing is asked for, reply with nothing.`;

/**
 * Turns a free-text customer message into what extractTests() needs:
 * `codes` — catalog codes for everything Gemini recognised among the tests
 * and packages actually priced here — and `notListed`, the names (as
 * written) of what it asked for that isn't. Those go straight to "not
 * available" rather than through the fuzzy matcher, which would otherwise
 * turn "vitamin K" into Potassium (K). Gemini only ever picks from real
 * catalog codes; prices, TAT and availability are joined from the database
 * afterwards, never taken from the model. Null when Gemini isn't
 * configured or didn't answer — the caller then reads the message with the
 * rule-based reader alone.
 */
export async function aiListRequestedTests(
  message: string,
  locationId: string,
  serviceTypes: readonly ServiceType[]
): Promise<{ codes: string; notListed: string[] } | null> {
  const catalogLines = await catalogListing(locationId, serviceTypes, false);
  if (catalogLines.length === 0) return null;

  const reply = await geminiGenerate(
    [{ text: `${INSTRUCTIONS}\n\nLAB LIST:\n${catalogLines.join("\n")}\n\nCUSTOMER MESSAGE:\n${message}` }],
    READER_MODELS,
    "reader",
    { hedgeAfterMs: HEDGE_AFTER_MS, deadlineMs: READER_DEADLINE_MS }
  );
  return reply === null ? null : codesAndNotListed(reply);
}

/** An agent is waiting on the paste tab: race another key if Gemini hasn't answered by then. */
const HEDGE_AFTER_MS = 3500;
/** No answer by then (every model busy): the rule-based reader reads the message instead. */
const READER_DEADLINE_MS = 20_000;

const IMAGE_INSTRUCTIONS = `You help a diagnostic lab's support agent. The image is a doctor's prescription, a lab request form, or a screenshot of a customer's message — printed, typed or handwritten. When there are several images, they are consecutive parts of one tall image, top to bottom, overlapping a little: treat them as one and never list an item twice because it appears in two parts. Below is the lab's list of tests and profiles at this branch, one per line as "CODE | name".

Go through the WHOLE image, top to bottom, and list EVERY lab test or profile it asks for. Do not skip any: a list of 20 tests gives 20 items. On a form with tick boxes, list only the ticked or circled ones.
For each item give:
- "read": the item as written in the image (fix obvious handwriting slips).
- "code": its CODE from the list, copied exactly, if it is there. Match by meaning, not only spelling: abbreviations and common names count ("CBC"/"CBP"/"Hb" = the complete blood count or hemogram, "RFT"/"KFT" = kidney function tests, "vit d" = vitamin D, "S. creatinine" = serum creatinine, "FBS"/"fasting sugar" = fasting glucose). Prefer a profile when the image names a profile or panel ("lipid profile", "kidney function"); otherwise the single test. A parameter measured as part of a listed test gets that test's code (MCV, PCV/hematocrit or platelet count: the complete blood count; urine pH or pus cells: the urine analysis). Use "" when it is not in the list — never pick a different test just because the name looks similar ("Vitamin K" is not Potassium).
Split combined items ("Vit D + B12" = two items). Never repeat an item. If a word is hard to read, still include your best reading rather than leaving it out.
Ignore everything that is not a test request: patient and doctor names, dates, ages, addresses, phone numbers, clinic details, stamps, signatures, symptoms, diagnoses, medicines, greetings and questions.
Reply in JSON only: {"items":[{"read":"...","code":"..."}]}. If nothing is asked for: {"items":[]}.`;

/** Image reads are slower than text (and use the stronger models): race another key/model after this long. */
const IMAGE_HEDGE_AFTER_MS = 7000;
/**
 * No answer by then (every model busy): the in-browser reader takes over.
 * Reads normally take 3-8 s; within the route's 60 s maxDuration.
 */
const IMAGE_DEADLINE_MS = 45_000;

/**
 * aiListRequestedTests() for a prescription/message image, in one Gemini
 * request: the image is read and matched to catalog codes together, rather
 * than read into names first and matched in a second request. A tall
 * screenshot arrives as several overlapping slices (image-reader.ts), sent
 * together. Each item comes back with what was written as well as its code
 * — listing them one by one keeps the model from skipping lines, and an
 * item not in the list is reported as written. `read` is every item as
 * written, so the parameters asked for can be listed under their test ("MCV"
 * under the Complete Blood Count). Null when Gemini isn't configured or
 * didn't answer.
 */
export async function aiReadImageTests(
  images: readonly { mimeType: string; base64: string }[],
  locationId: string,
  serviceTypes: readonly ServiceType[]
): Promise<{ codes: string; notListed: string[]; read: string[] } | null> {
  const catalogLines = await catalogListing(locationId, serviceTypes, false);
  if (catalogLines.length === 0) return null;

  const reply = await geminiGenerate(
    [
      ...images.map((image) => ({ inline_data: { mime_type: image.mimeType, data: image.base64 } })),
      { text: `${IMAGE_INSTRUCTIONS}\n\nLAB LIST:\n${catalogLines.join("\n")}` },
    ],
    IMAGE_MODELS,
    "image",
    { hedgeAfterMs: IMAGE_HEDGE_AFTER_MS, parallel: 2, json: true, highResImages: true, deadlineMs: IMAGE_DEADLINE_MS }
  );
  if (reply === null) return null;
  const items = imageItems(reply);
  // Not the JSON asked for: read it as the plain one-per-line reply.
  if (items === null) return { ...codesAndNotListed(reply), read: [] };
  // Codes as listed, looked up whatever case the model wrote them in.
  const known = new Map(
    catalogLines.map((line) => {
      const code = line.slice(0, line.indexOf(" | "));
      return [code.toUpperCase(), code] as const;
    })
  );
  const codes: string[] = [];
  const notListed: string[] = [];
  for (const { read, code } of items) {
    const listed = known.get(code.toUpperCase());
    if (listed) codes.push(listed);
    // Not in the list (or a code that isn't real): reported as read, and
    // extractFromAiList still checks it for an exact code/name/alias.
    else if (read || code) notListed.push(read || code);
  }
  return {
    codes: [...new Set(codes)].join("\n"),
    notListed: [...new Set(notListed)],
    read: [...new Set(items.map(({ read }) => read).filter(Boolean))],
  };
}

/** The items in an image reader's JSON reply, or null if it isn't that JSON. */
function imageItems(reply: string): { read: string; code: string }[] | null {
  const json = reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1);
  try {
    const parsed = JSON.parse(json) as { items?: unknown };
    if (!Array.isArray(parsed.items)) return null;
    return parsed.items.map((item: { read?: unknown; code?: unknown }) => ({
      read: typeof item?.read === "string" ? item.read.trim() : "",
      // Just the code, if the model copied the whole "CODE | name" line.
      code: typeof item?.code === "string" ? item.code.split("|")[0].trim() : "",
    }));
  } catch {
    return null;
  }
}

/** Splits a reader reply into catalog codes and the "?"-marked items that aren't listed. */
function codesAndNotListed(reply: string): { codes: string; notListed: string[] } {
  const lines = replyLines(reply);
  const notListed = lines
    .filter((line) => line.startsWith(NOT_LISTED))
    .map((line) => line.slice(NOT_LISTED.length).trim())
    .filter(Boolean);
  const codes = lines.filter((line) => !line.startsWith(NOT_LISTED)).join("\n");
  return { codes, notListed: [...new Set(notListed)] };
}

/** Most items the search-box AI suggests for one query. */
const MAX_SEARCH_PICKS = 6;

const SEARCH_INSTRUCTIONS = `You help a diagnostic lab's support agent search the lab's list of tests and packages (below, one per line as "CODE | name"). The agent typed a search.
Reply with the CODES of the items that best match what they are looking for, best first, one per line, at most ${MAX_SEARCH_PICKS}:
- If they name a test or package in any way — abbreviation, other name, typo, other language ("sugar test", "vit d", "RFT", "thyriod") — give that item (and a closely related package if there is one).
- If they describe a symptom, condition or purpose ("hair fall", "tiredness", "pregnancy", "diabetes checkup"), give the tests or packages commonly done for it.
Only use codes from the list, copied exactly. If nothing fits, reply with nothing. Reply with the codes only — no numbering, bullets or explanations.`;

/**
 * The search box's AI fallback, used when the rule-based search has no
 * strong hit: catalog codes (only from what is priced here) that match
 * what the agent typed, by meaning — for extractTests() to price. Null
 * when Gemini isn't configured or didn't answer.
 */
export async function aiSearchCatalog(
  query: string,
  locationId: string,
  serviceTypes: readonly ServiceType[],
  /** The Support Assistant may suggest packages; the search box never does. */
  includePackages: boolean
): Promise<string | null> {
  const catalogLines = await catalogListing(locationId, serviceTypes, includePackages);
  if (catalogLines.length === 0) return null;

  const reply = await geminiGenerate(
    [{ text: `${SEARCH_INSTRUCTIONS}\n\nLAB LIST:\n${catalogLines.join("\n")}\n\nSEARCH:\n${query}` }],
    READER_MODELS,
    "search",
    { hedgeAfterMs: HEDGE_AFTER_MS }
  );
  if (reply === null) return null;
  // Items the lab keeps apart from what the search names (not-a-match.ts) are dropped.
  return dropNotAMatch(
    query,
    replyLines(reply).filter((line) => !line.startsWith(NOT_LISTED))
  )
    .slice(0, MAX_SEARCH_PICKS)
    .join("\n");
}

/** Gemini's reply as trimmed lines, stray list markers removed — codes can start with a digit ("17OH"). */
function replyLines(reply: string): string[] {
  return reply
    .split(/\r?\n/)
    .map((line) => line.replace(/^(?:[-*•]\s*|\d+[.)]\s+)/, "").trim())
    .filter(Boolean);
}

/**
 * "CODE | name" for every test and profile priced here (the catalog cache
 * makes this cheap) — and packages too only with `includePackages` (the
 * Support Assistant); the paste reader never offers packages.
 */
async function catalogListing(
  locationId: string,
  serviceTypes: readonly ServiceType[],
  includePackages: boolean
): Promise<string[]> {
  // Other names agents and customers use ("CBC" for the Hemogram), so the
  // model doesn't mark a common name as not listed.
  const aliasesByTest = new Map<string, string[]>();
  for (const alias of await listActiveAliases()) {
    const list = aliasesByTest.get(alias.testId) ?? [];
    if (list.length < MAX_LISTED_ALIASES) aliasesByTest.set(alias.testId, [...list, alias.alias]);
  }
  const alsoKnownAs = (testId: string) => {
    const names = aliasesByTest.get(testId);
    return names?.length ? ` — also: ${names.join(", ")}` : "";
  };
  const catalogs = await Promise.all(
    serviceTypes.map(async (serviceType) => {
      const [tests, profiles] = await Promise.all([
        browseTests(locationId, serviceType),
        browseProfiles(locationId, serviceType),
      ]);
      return [
        ...tests.map(
          (test) => `${test.code} | ${test.officialName}${test.shortName ? ` (${test.shortName})` : ""}${alsoKnownAs(test.testId)}`
        ),
        ...profiles
          .filter((profile) => includePackages || !isPackage(profile))
          .map((profile) => `${profile.code} | ${profile.name} (${isPackage(profile) ? "package" : "profile"})`),
      ];
    })
  );
  return [...new Set(catalogs.flat())];
}
