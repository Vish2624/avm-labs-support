import { test } from "node:test";
import assert from "node:assert/strict";
import { replyLines } from "@/lib/search/reading/reply-lines";

test("Gemini's reply lines lose any formatting around the codes", () => {
  assert.deepEqual(replyLines("HEMOGRAM - 6 PART (DIFF)\nVITDC\nHBA</code>"), ["HEMOGRAM - 6 PART (DIFF)", "VITDC", "HBA"]);
  assert.deepEqual(replyLines("```\n`TSH`\n**VITDC**\n<code>HBA</code>\n```"), ["TSH", "VITDC", "HBA"]);
  assert.deepEqual(replyLines("- TSH\n• T3\n1. T4\n2) FT4\n\n?Vitamin K"), ["TSH", "T3", "T4", "FT4", "?Vitamin K"]);
});
