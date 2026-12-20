import "server-only";
import ExcelJS from "exceljs";
import { ExcelParseError } from "./parse-excel";
import {
  mapMasterHeaders,
  type MasterCellValue,
  type MasterColumn,
  type MasterSheetRow,
} from "@/lib/imports/support-tests/master-sheet";

export interface SupportMasterSheet {
  sheetName: string;
  /** Every row below the header that has anything in it (still possibly blank in the columns read). */
  rows: MasterSheetRow[];
}

/**
 * Reads the support team's master Excel (Admin > Support tests > Import from Excel): the sheet named "Master",
 * else the first sheet; headers in row 1, matched by lib/imports/support-tests/master-sheet.ts. Hidden columns and
 * rows are read like any other. Structure only — the rules for each row are parseMasterRows()'s.
 */
export async function readSupportMasterSheet(buffer: Buffer): Promise<SupportMasterSheet> {
  const workbook = new ExcelJS.Workbook();
  try {
    // exceljs's bundled @types/node disagrees with this project's on Buffer's exact shape — a declaration
    // mismatch, not a real type error (same as lib/excel/parse-excel.ts).
    await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  } catch (error) {
    throw new ExcelParseError(
      `This file couldn't be read as an Excel workbook (.xlsx): ${(error as Error).message}. ` +
        "Save it as .xlsx and try again."
    );
  }

  const worksheet =
    workbook.worksheets.find((sheet) => sheet.name.trim().toLowerCase() === "master") ?? workbook.worksheets[0];
  if (!worksheet) throw new ExcelParseError("The workbook has no sheets.");

  const headers: string[] = [];
  worksheet.getRow(1).eachCell((cell, colNumber) => {
    headers[colNumber - 1] = String(cellValue(cell.value) ?? "");
  });
  const { columns, missing } = mapMasterHeaders(headers);
  if (missing.length > 0) {
    throw new ExcelParseError(
      `The "${worksheet.name}" sheet is missing ${missing.length === 1 ? "this column" : "these columns"}: ` +
        `${missing.join(", ")}. Row 1 must hold the column headers.`
    );
  }

  const found = Object.entries(columns) as [MasterColumn, number][];
  const rows: MasterSheetRow[] = [];
  // eachRow skips rows with nothing in them at all; parseMasterRows() skips rows blank in the columns it reads.
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const cells: MasterSheetRow["cells"] = {};
    for (const [column, index] of found) cells[column] = cellValue(row.getCell(index + 1).value);
    rows.push({ row: rowNumber, cells });
  });

  return { sheetName: worksheet.name, rows };
}

/**
 * A cell as the parser takes it: numbers stay numbers (numeric text stays text — the parser reads it), rich text
 * and hyperlinks become their text, a formula its last calculated result, an error (#N/A) or empty cell null.
 */
function cellValue(value: ExcelJS.CellValue): MasterCellValue {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if ("richText" in value) return value.richText.map((part) => part.text).join("");
  // A hyperlink's text can itself be rich text.
  if ("hyperlink" in value) return cellValue(value.text as ExcelJS.CellValue);
  if ("formula" in value || "sharedFormula" in value) return cellValue(value.result ?? null);
  return null;
}
