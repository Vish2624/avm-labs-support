"use client";

import { useState } from "react";
import { CopyIcon, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { quoteTableHtml, quoteTableText, type QuoteTable } from "@/lib/whatsapp/quote-table";
import { quoteTableImage } from "./quote-table-image";

/** The quote's Table copy as it will look, and the box for tests we couldn't offer. */
export function QuoteTablePreview({
  table,
  missingTests,
  onMissingTestsChange,
}: {
  table: QuoteTable;
  /** One name per line. */
  missingTests: string;
  onMissingTestsChange: (text: string) => void;
}) {
  const cell = "border border-neutral-300 px-2 py-1.5 align-top";
  return (
    <>
      {/* Black on white in both themes: this is what gets pasted. */}
      <div
        role="region"
        aria-label="Quotation table"
        tabIndex={0}
        className="overflow-x-auto rounded-[10px] border border-border bg-white p-2.5 text-black"
      >
        <table className={cn(table.headings.length > 6 ? "min-w-[820px]" : "min-w-[600px]", "w-full border-collapse border-2 border-black text-[12px] leading-snug")}>
          <thead>
            <tr className="border-b-2 border-black">
              {table.headings.map((heading, column) => (
                <th key={column} scope="col" className="border-x-2 border-black px-2 py-1.5 font-bold whitespace-nowrap">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row, index) => (
              <tr key={index}>
                {row.map((text, column) => (
                  <td key={column} className={cn(cell, "border-x-2 border-x-black", column === 0 && "text-right tabular-nums")}>
                    {text}
                  </td>
                ))}
                {index === 0 ? (
                  <td rowSpan={table.rows.length + 1} className="px-2 text-center align-middle text-[14px] font-bold whitespace-nowrap">
                    {table.grandTotal}
                  </td>
                ) : null}
              </tr>
            ))}
            <tr className="border-t-2 border-black font-bold">
              {table.totals.map((text, column) => (
                <td key={column} className="border-x-2 border-black px-2 py-1.5 whitespace-nowrap">
                  {text}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
        {table.notes.map((note) => (
          <p key={note} className="mt-1.5 text-[11.5px]">
            {note}
          </p>
        ))}
      </div>
      <label className="flex flex-col gap-1.5 text-[12px] font-semibold">
        Missing tests (one per line)
        <textarea
          value={missingTests}
          onChange={(event) => onMissingTestsChange(event.target.value)}
          rows={Math.min(6, Math.max(2, missingTests.split("\n").length))}
          placeholder="Tests asked for that we don't offer"
          className="w-full resize-y rounded-xl border border-input bg-card px-3 py-2 text-[12.5px] font-normal shadow-card outline-none transition-[border-color,box-shadow] duration-200 focus:border-primary focus:ring-4 focus:ring-primary/12"
        />
      </label>
    </>
  );
}

/** Copies the table itself (Excel, Word, email) or a picture of it (WhatsApp). */
export function QuoteTableCopyButtons({ table }: { table: QuoteTable }) {
  // What was copied, so the tick goes once the quote changes.
  const [copied, setCopied] = useState<{ what: "table" | "image"; text: string } | null>(null);
  const text = quoteTableText(table);

  async function copy(what: "table" | "image") {
    try {
      const item =
        what === "table"
          ? new ClipboardItem({
              "text/html": new Blob([quoteTableHtml(table)], { type: "text/html" }),
              "text/plain": new Blob([text], { type: "text/plain" }),
            })
          : // The promise is handed over unawaited: Safari only allows the copy during the click.
            new ClipboardItem({ "image/png": quoteTableImage(table) });
      await navigator.clipboard.write([item]);
    } catch {
      toast.error(what === "table" ? "Couldn't copy the table" : "Couldn't copy the image");
      return;
    }
    setCopied({ what, text });
    toast.success(what === "table" ? "Table copied" : "Image copied");
  }

  return (
    <div className="grid grid-cols-2 gap-2.5">
      {(
        [
          { what: "table", label: "Copy table", hint: "Paste into Excel, Word or email", Icon: CopyIcon },
          { what: "image", label: "Copy image", hint: "Paste into WhatsApp", Icon: ImageIcon },
        ] as const
      ).map(({ what, label, hint, Icon }) => {
        const done = copied?.what === what && copied.text === text;
        return (
          <button
            key={what}
            type="button"
            title={hint}
            onClick={() => copy(what)}
            className={cn(
              "inline-flex h-12 items-center justify-center gap-2 rounded-xl text-[14.5px] font-semibold text-white transition-[background,transform,translate,scale,rotate,box-shadow] duration-250 hover:-translate-y-px hover:shadow-[0_12px_28px_-12px_var(--primary)] active:scale-[0.985]",
              done ? "bg-success" : "bg-primary"
            )}
          >
            {done ? (
              "✓ Copied"
            ) : (
              <>
                <Icon className="size-4" />
                {label}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}
