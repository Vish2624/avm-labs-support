/**
 * Static WhatsApp message wording. generate-response.ts fills these with
 * verified DB fields (test name, price, availability) — the templates
 * themselves never carry placeholder or invented data. No report time (TAT)
 * is ever part of a reply.
 */
export const WHATSAPP_TEMPLATES = {
  intro: (customerName: string | null) =>
    customerName
      ? `Thank you for waiting, ${customerName}.\nHere are the details you asked for:`
      : "Thank you for waiting.\nHere are the details you asked for:",
  // Each section's heading (IST, then OST), in WhatsApp bold.
  sectionHeading: (heading: string) => `*${heading}*`,
  // `availability` is omitted (pass null) when it's the unremarkable
  // "Available" default, not worth repeating to the customer. The test code is
  // internal — the customer sees the name only.
  lineItem: (index: number, name: string, price: string, availability: string | null, includes: string | null = null) => {
    const parts = [`${index}. ${name}`];
    if (includes) parts.push(`   Includes: ${includes}`);
    parts.push(`   Price: ${price}`);
    if (availability) parts.push(`   Availability: ${availability}`);
    return parts.join("\n");
  },
  // Summary reply: names only, each section's total and the grand total — and
  // for a test asked for through its parameters, which of them it includes.
  summaryLine: (index: number, name: string, availability: string | null, includes: string | null = null) => {
    const line = availability ? `${index}. ${name} (${availability})` : `${index}. ${name}`;
    return includes ? `${line}\n   Includes: ${includes}` : line;
  },
  // WOE (team only): name, code in WhatsApp bold, and the sample type when known.
  woeLine: (index: number, name: string, code: string, sampleType: string | null = null) =>
    sampleType ? `${index}. ${name} — *${code}* — ${sampleType}` : `${index}. ${name} — *${code}*`,
  // WOE: the samples to collect for the whole quote, each type once.
  woeSampleHeading: (count: number) => `*Total samples: ${count} type${count === 1 ? "" : "s"}*`,
  woeSampleLine: (name: string, count: number) => `• ${name} — ${count} item${count === 1 ? "" : "s"}`,
  woeSampleNotSet: (count: number) => `• Sample type not set — ${count} item${count === 1 ? "" : "s"}`,
  // A section's own total — only when the quote has both IST and OST.
  sectionTotal: (label: string, amount: string) => `${label} total: ${amount}`,
  // The one total of a quote with a single section.
  total: (amount: string) => `*Total: ${amount}*`,
  // IST and OST together.
  grandTotal: (amount: string) => `*Grand total: ${amount}*`,
  freeHomeCollection: "Home collection is free.",
  // Saudi branches (Riyadh, Khobar) only: VAT is mentioned, never added to the price.
  ksaVat: ["VAT 15% is applicable to non-citizens.*", "If the patient is a citizen, no VAT will be applicable."],
  breakupOffer: "Would you like the price breakup for each test? Just let us know.",
  outro: "Please let us know if you'd like to proceed with booking.",
  empty: "No tests have been added to this quotation yet.",
} as const;
