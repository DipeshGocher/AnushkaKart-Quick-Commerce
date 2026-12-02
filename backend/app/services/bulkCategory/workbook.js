/**
 * The only file of the category upload that talks to the Excel library (exceljs): draws the template
 * and reads the "Categories" sheet back into rows of cell values.
 */
import { TITLES, MAX_ROWS } from "./plan.js";

export const SHEET_CATEGORIES = "Categories";
export const SHEET_README = "Read Me First";

async function loadExcelJS() {
  try {
    const mod = await import("exceljs");
    return mod.default || mod;
  } catch {
    const err = new Error("Excel support is not installed on the server (package exceljs).");
    err.statusCode = 503;
    throw err;
  }
}

const FILL = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const RED = "FFC62828";
const BLUE = "FF1565C0";
const GREY = "FFEFEFEF";

export const EXAMPLE_ROWS = [
  ["Example: Mobile", "Apple", "iPhone 16"],
  ["Example: Mobile", "Samsung", ""],
];

const README = [
  { kind: "title", text: "Category Bulk Upload" },
  { kind: "gap" },
  { kind: "h", text: "How to use (3 easy steps)" },
  { kind: "p", text: "1.  Go to the Categories sheet and fill one row for each category.  Delete nothing, just write below the grey Example rows (they are ignored)." },
  { kind: "p", text: "2.  Save the file and upload it on the Categories page. We check it first and show what will be created. Nothing is saved yet." },
  { kind: "p", text: "3.  Press Save. Rows with a mistake are skipped (and explained), all other rows are saved." },
  { kind: "gap" },
  { kind: "h", text: "The 3 columns" },
  { kind: "p", text: "Header Category *  (must)  - the top level, for example Mobile or Grocery." },
  { kind: "p", text: "Main Category  (optional)  - inside a Header, for example Apple. Leave it empty if you only want the Header." },
  { kind: "p", text: "Sub Category  (optional)  - inside a Main Category, for example iPhone 16. Needs the Main Category in the same row. Products can be added to a Main Category or to a Sub Category." },
  { kind: "gap" },
  { kind: "h", text: "Examples" },
  { kind: "p", text: "Mobile  |  Apple  |  iPhone 16        -> Header Mobile, Main Apple, Sub iPhone 16" },
  { kind: "p", text: "Mobile  |  Samsung  |  (empty)        -> Header Mobile, Main Samsung (no Sub)" },
  { kind: "p", text: "Grocery  |  (empty)  |  (empty)       -> only the Header Grocery" },
  { kind: "gap" },
  { kind: "h", text: "Good to know" },
  { kind: "bullet", text: "Write the same Header on many rows. It is created only once, and the Main/Sub categories go inside it." },
  { kind: "bullet", text: "Something that already exists is not created again (capital or small letters do not matter). So uploading the same file twice is safe." },
  { kind: "bullet", text: "Names can have at most 60 letters, and need some English letters or numbers." },
  { kind: "bullet", text: `Up to ${MAX_ROWS} rows in one file.` },
  { kind: "bullet", text: "Image, icon, commission and delivery details are NOT in this file. Add them later with Edit on the category (commission and fees start at 0)." },
];

function drawReadme(ws) {
  ws.getColumn(1).width = 130;
  let r = 1;
  for (const line of README) {
    if (line.kind === "gap") { r += 1; continue; }
    const cell = ws.getCell(r, 1);
    cell.value = line.kind === "bullet" ? `•  ${line.text}` : line.text;
    cell.alignment = { wrapText: true, vertical: "top" };
    if (line.kind === "title") { cell.font = { bold: true, size: 18, color: { argb: "FF0D47A1" } }; ws.getRow(r).height = 30; }
    else if (line.kind === "h") { cell.font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } }; cell.fill = FILL(BLUE); }
    else { cell.font = { size: 11 }; ws.getRow(r).height = Math.max(18, Math.ceil(line.text.length / 125) * 17 + 3); }
    r += 1;
  }
}

function drawCategories(ws) {
  const cols = [
    { title: TITLES.header, required: true, hint: "Top level, for example Mobile. Must be filled on every row." },
    { title: TITLES.main, required: false, hint: "Optional. Inside the Header, for example Apple." },
    { title: TITLES.sub, required: false, hint: "Optional. Inside the Main Category, for example iPhone 16. Needs the Main Category." },
  ];
  ws.columns = cols.map(() => ({ width: 32, style: { numFmt: "@" } }));
  cols.forEach((c, i) => {
    const cell = ws.getRow(1).getCell(i + 1);
    cell.value = c.title;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = FILL(c.required ? RED : BLUE);
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.note = c.hint;
  });
  ws.getRow(1).height = 30;
  EXAMPLE_ROWS.forEach((ex, idx) => {
    ex.forEach((v, i) => {
      const cell = ws.getRow(idx + 2).getCell(i + 1);
      if (v) cell.value = v;
      cell.fill = FILL(GREY);
      cell.font = { italic: true, color: { argb: "FF757575" } };
    });
  });
  ws.views = [{ state: "frozen", ySplit: 1 }];
}

/** -> Buffer of the .xlsx template */
export async function buildTemplateBuffer() {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Anushka Connect";
  wb.created = new Date();
  const readme = wb.addWorksheet(SHEET_README, { properties: { tabColor: { argb: "FF2E7D32" } } });
  const cats = wb.addWorksheet(SHEET_CATEGORIES, { properties: { tabColor: { argb: RED } } });
  drawReadme(readme);
  drawCategories(cats);
  wb.views = [{ activeTab: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const ROW_LIMIT = 2000;
const COL_LIMIT = 10;

/** Buffer of an .xlsx file -> rows of cell values of the Categories sheet (index 0 = column A). */
export async function readCategoriesMatrix(buffer) {
  const ExcelJS = await loadExcelJS();
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(buffer);
  } catch {
    const err = new Error("This file could not be read. Please upload the .xlsx template (not a .csv or .xls).");
    err.statusCode = 400;
    throw err;
  }
  const ws =
    wb.worksheets.find((w) => String(w.name).trim().toLowerCase() === SHEET_CATEGORIES.toLowerCase()) || wb.worksheets[0];
  if (!ws) {
    const err = new Error("The file has no sheets.");
    err.statusCode = 400;
    throw err;
  }
  const rowCount = Math.min(ws.rowCount || 0, ROW_LIMIT);
  const colCount = Math.min(ws.columnCount || 0, COL_LIMIT);
  const matrix = [];
  for (let r = 1; r <= rowCount; r += 1) {
    const row = ws.getRow(r);
    const arr = [];
    for (let c = 1; c <= colCount; c += 1) arr.push(row.getCell(c).value);
    matrix.push(arr);
  }
  return matrix;
}
