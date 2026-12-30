import type { QuoteTable } from "@/lib/whatsapp/quote-table";

// The quote's table drawn as a picture (WhatsApp can't show a pasted table).
// Black on white whatever the app's theme, at 2x so it stays sharp on phones.

const SCALE = 2;
const MARGIN = 16;
const PAD_X = 10;
const PAD_Y = 7;
const LINE = 20;
const FONT = '15px Calibri, "Segoe UI", Arial, sans-serif';
const BOLD = `bold ${FONT}`;
/** Longest a column's text runs before it wraps, by its heading. */
const MAX_TEXT: Record<string, number> = { "IST TESTS": 240, "OST TESTS": 240, "MISSING TESTS": 200 };
const MAX_TEXT_OTHER = 160;

function wrap(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (context.measureText(joined).width <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    // A single word wider than the column is broken, never cut off.
    line = "";
    for (const letter of word) {
      if (line && context.measureText(line + letter).width > width) {
        lines.push(line);
        line = "";
      }
      line += letter;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function quoteTableImage({ headings, rows, totals, grandTotal, notes }: QuoteTable): Promise<Blob> {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return Promise.reject(new Error("This browser can't draw the picture"));

  const body = [
    { cells: headings, bold: true },
    ...rows.map((cells) => ({ cells, bold: false })),
    { cells: totals, bold: true },
  ];
  const last = headings.length - 1;
  const widths = headings.map((heading, column) => {
    const texts = body.map(({ cells, bold }) => ({ text: cells[column] ?? "", bold }));
    if (column === last) texts.push({ text: grandTotal, bold: true });
    const widest = Math.max(
      ...texts.map(({ text, bold }) => {
        context.font = bold ? BOLD : FONT;
        return context.measureText(text).width;
      })
    );
    return Math.ceil(Math.min(widest, MAX_TEXT[heading] ?? MAX_TEXT_OTHER)) + 1 + PAD_X * 2;
  });
  const laidOut = body.map(({ cells, bold }) => {
    context.font = bold ? BOLD : FONT;
    const lines = cells.map((text, column) => wrap(context, text, widths[column] - PAD_X * 2));
    return { lines, bold, height: Math.max(1, ...lines.map((cell) => cell.length)) * LINE + PAD_Y * 2 };
  });

  const tableWidth = widths.reduce((sum, width) => sum + width, 0);
  const tableHeight = laidOut.reduce((sum, row) => sum + row.height, 0);
  context.font = FONT;
  const noteLines = notes.flatMap((note) => wrap(context, note, tableWidth));
  const width = tableWidth + MARGIN * 2;
  const height = tableHeight + MARGIN * 2 + (noteLines.length > 0 ? noteLines.length * LINE + 10 : 0);
  // Setting the size resets the context, so everything is drawn after it.
  canvas.width = width * SCALE;
  canvas.height = height * SCALE;
  context.scale(SCALE, SCALE);
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#000";
  context.textBaseline = "middle";

  const left = widths.map((_, column) => MARGIN + widths.slice(0, column).reduce((sum, value) => sum + value, 0));
  const drawText = (lines: string[], column: number, top: number, boxHeight: number, align: "left" | "center" | "right") => {
    context.textAlign = align;
    const x =
      align === "left"
        ? left[column] + PAD_X
        : align === "right"
          ? left[column] + widths[column] - PAD_X
          : left[column] + widths[column] / 2;
    const first = top + (boxHeight - lines.length * LINE) / 2 + LINE / 2;
    lines.forEach((line, index) => context.fillText(line, x, first + index * LINE));
  };
  const rule = (x1: number, y1: number, x2: number, y2: number, heavy: boolean) => {
    context.strokeStyle = heavy ? "#000" : "#c4c4c4";
    context.lineWidth = heavy ? 2 : 1;
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  };

  const right = MARGIN + tableWidth;
  const bottom = MARGIN + tableHeight;
  let top = MARGIN;
  laidOut.forEach(({ lines, bold, height: rowHeight }, index) => {
    context.font = bold ? BOLD : FONT;
    lines.forEach((cell, column) => {
      drawText(cell, column, top, rowHeight, index === 0 ? "center" : column === 0 ? "right" : "left");
    });
    top += rowHeight;
    // Light lines between tests; heavy under the headings and above the totals.
    if (index < laidOut.length - 1) {
      const heavy = index === 0 || index === laidOut.length - 2;
      rule(MARGIN, top, index === 0 ? right : left[last], top, heavy);
    }
  });
  context.font = BOLD;
  drawText(
    wrap(context, grandTotal, widths[last] - PAD_X * 2),
    last,
    MARGIN + laidOut[0].height,
    tableHeight - laidOut[0].height,
    "center"
  );
  for (const x of [...left, right]) rule(x, MARGIN, x, bottom, true);
  rule(MARGIN - 1, MARGIN, right + 1, MARGIN, true);
  rule(MARGIN - 1, bottom, right + 1, bottom, true);

  context.font = FONT;
  context.textAlign = "left";
  noteLines.forEach((line, index) => context.fillText(line, MARGIN, bottom + 10 + LINE / 2 + index * LINE));

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture couldn't be made"))), "image/png")
  );
}
