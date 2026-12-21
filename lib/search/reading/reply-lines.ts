/**
 * Gemini's reply as trimmed lines: no blank lines, list markers or
 * formatting. A code can start with a digit ("17OH"), so only "1. " / "1) "
 * numbering is taken off. Pure.
 */
export function replyLines(reply: string): string[] {
  return reply
    .split(/\r?\n/)
    .map((line) =>
      line
        // Formatting the model sometimes wraps a code in ("HBA</code>",
        // "`TSH`", "**VITDC**", a ``` fence): left in, "HBA code" would be
        // read as two items and "code" matched to an unrelated test.
        .replace(/<\/?[a-z][a-z0-9-]*\s*\/?>/gi, " ")
        .replace(/^`{3}\w*$/, "")
        .replace(/[`*]+/g, "")
        .replace(/^(?:[-•]\s*|\d+[.)]\s+)/, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
}
