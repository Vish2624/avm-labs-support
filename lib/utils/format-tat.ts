/**
 * TAT is stored as verified free text on test_prices (e.g. "Same day",
 * "24 hours", "3-5 working days") — never computed or guessed. This just
 * normalizes display of a value that may be missing.
 */
export function formatTat(tatText: string | null | undefined): string {
  const trimmed = tatText?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : "TAT not set";
}

/**
 * Whether a report time is set. A support-only test has none until an admin
 * adds one (""): wherever a report time would be shown — result cards, the
 * WhatsApp reply, the Support Assistant's answers — an unknown one is left
 * out rather than shown as "TAT not set".
 */
export function hasTat(tatText: string | null | undefined): boolean {
  return Boolean(tatText?.trim());
}
