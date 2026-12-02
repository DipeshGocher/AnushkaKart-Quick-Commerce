/**
 * Bulk category upload (admin): turns the rows of the Excel file into a plan of categories to create.
 * Pure functions only (no database, no Excel library), so every rule is easy to test.
 *
 *   Header  >  Main Category  >  Sub Category (optional)
 *
 * A row with a wrong value is skipped and explained; every other row is still saved.
 */
import { cleanText } from "../bulkProduct/cells.js";
import { slugify } from "../../utils/slugify.js";

export const MAX_ROWS = 500;
export const NAME_MAX = 60;

export const TITLES = {
  header: "Header Category *",
  main: "Main Category",
  sub: "Sub Category",
};

/** Same name written differently ("Mobile", " mobile  ") is the same category. */
export const normName = (s) => cleanText(s, 300).toLowerCase();

/** a row of the template that only shows how to fill it: the Header cell starts with "Example:" */
export const isExampleText = (v) => /^\s*example\s*:/i.test(String(v == null ? "" : v));

function keyForTitle(title) {
  const t = String(title == null ? "" : title)
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (t.startsWith("header")) return "header";
  if (t.startsWith("main")) return "main";
  if (t.startsWith("sub")) return "sub";
  return null;
}

/**
 * matrix = rows of cell values (index 0 = column A) -> { rows: [{ rowNumber, header, main, sub }], fileErrors }
 */
export function rowsFromMatrix(matrix = []) {
  const fileErrors = [];
  let headRow = -1;
  let cols = null;
  for (let i = 0; i < Math.min(matrix.length, 10); i += 1) {
    const found = {};
    (matrix[i] || []).forEach((v, c) => {
      const k = keyForTitle(cleanText(v, 80));
      if (k && found[k] === undefined) found[k] = c;
    });
    if (found.header !== undefined) {
      headRow = i;
      cols = found;
      break;
    }
  }
  if (headRow < 0) {
    return {
      rows: [],
      fileErrors: ["Could not find the columns \"Header Category\", \"Main Category\" and \"Sub Category\". Please use the template from the Download template button."],
    };
  }

  const rows = [];
  for (let i = headRow + 1; i < matrix.length; i += 1) {
    const r = matrix[i] || [];
    const pick = (k) => (cols[k] === undefined ? "" : cleanText(r[cols[k]], 300));
    const header = pick("header");
    const main = pick("main");
    const sub = pick("sub");
    if (!header && !main && !sub) continue;
    if (isExampleText(header)) continue; // template example rows
    rows.push({ rowNumber: i + 1, header, main, sub });
  }
  if (rows.length > MAX_ROWS) {
    fileErrors.push(`This file has ${rows.length} rows. Please upload at most ${MAX_ROWS} rows at a time.`);
  }
  if (rows.length === 0) {
    fileErrors.push("No category rows found. Fill the Categories sheet (the grey Example rows are ignored).");
  }
  return { rows, fileErrors };
}

const LEVEL_NAME = { header: "Header", category: "Main Category", subcategory: "Sub Category" };

function nameProblem(label, name) {
  if (name.length > NAME_MAX) return `${label} is too long (more than ${NAME_MAX} letters).`;
  if (!slugify(name)) return `${label} "${name}" needs some English letters or numbers (the page link is made from it).`;
  return null;
}

/**
 * rows from rowsFromMatrix, existing = lean category docs { _id, name, slug, type, parentId, sortOrder, catalogType }
 * -> { nodes, rows, summary }
 *   nodes: every category on the path of a valid row, in creation order (parents first)
 *     { id, type, name, parent (node|null), existing (doc|null), slug, sortOrder, catalogType, firstRow }
 *   rows : { rowNumber, path, status: "new" | "exists" | "duplicate" | "error", message, nodes: [node] }
 */
export function planCategories(rows, existing = []) {
  const existingByKey = new Map();
  const taken = new Set();
  const maxOrder = new Map(); // "parentKey|type" -> highest sortOrder in use
  for (const d of existing) {
    const parentKey = d.parentId ? String(d.parentId) : "root";
    const k = `${parentKey}|${d.type}|${normName(d.name)}`;
    if (!existingByKey.has(k)) existingByKey.set(k, d);
    if (d.slug) taken.add(String(d.slug).toLowerCase());
    const ok = `${parentKey}|${d.type}`;
    maxOrder.set(ok, Math.max(maxOrder.get(ok) ?? 0, Number(d.sortOrder) || 0));
  }

  const nodes = [];
  const nodeByKey = new Map();
  const results = [];

  const getNode = (type, name, parent) => {
    const parentKey = parent ? (parent.existing ? String(parent.existing._id) : `new:${parent.id}`) : "root";
    const key = `${parentKey}|${type}|${normName(name)}`;
    if (nodeByKey.has(key)) return { node: nodeByKey.get(key), created: false };
    const doc = parent && !parent.existing ? null : existingByKey.get(key) || null;
    const node = {
      id: `n${nodes.length + 1}`,
      type,
      name: doc ? doc.name : name,
      parent,
      existing: doc,
      slug: doc ? doc.slug : null,
      sortOrder: doc ? doc.sortOrder || 0 : 0,
      catalogType: doc ? doc.catalogType || "grocery" : parent?.catalogType || "grocery",
      firstRow: null,
    };
    nodes.push(node);
    nodeByKey.set(key, node);
    return { node, created: true };
  };

  for (const r of rows) {
    const { rowNumber, header, main, sub } = r;
    const fail = (message) => results.push({ rowNumber, path: [header, main, sub].filter(Boolean).join(" > "), status: "error", message, nodes: [] });

    if (!header) {
      fail("Header Category is empty. Every row must start with the Header (for example Mobile).");
      continue;
    }
    if (sub && !main) {
      fail("Sub Category is filled but Main Category is empty. Write the Main Category too.");
      continue;
    }
    const problem =
      nameProblem("Header Category", header) ||
      (main ? nameProblem("Main Category", main) : null) ||
      (sub ? nameProblem("Sub Category", sub) : null);
    if (problem) {
      fail(problem);
      continue;
    }

    const chain = [];
    const h = getNode("header", header, null);
    chain.push(h);
    if (main) {
      const m = getNode("category", main, h.node);
      chain.push(m);
      if (sub) chain.push(getNode("subcategory", sub, m.node));
    }
    const pathNodes = chain.map((c) => c.node);
    for (const c of chain) if (c.created && c.node.firstRow === null) c.node.firstRow = rowNumber;

    const introduced = pathNodes.filter((n) => !n.existing && n.firstRow === rowNumber);
    const path = pathNodes.map((n) => n.name).join(" > ");
    if (introduced.length > 0) {
      results.push({
        rowNumber,
        path,
        status: "new",
        message: `Will create: ${introduced.map((n) => `${n.name} (${LEVEL_NAME[n.type]})`).join(", ")}`,
        nodes: pathNodes,
      });
    } else if (pathNodes.every((n) => n.existing)) {
      results.push({ rowNumber, path, status: "exists", message: "Already in your catalog. Nothing to add.", nodes: pathNodes });
    } else {
      const first = Math.min(...pathNodes.filter((n) => !n.existing).map((n) => n.firstRow));
      results.push({ rowNumber, path, status: "duplicate", message: `Same as row ${first}. Nothing more to add.`, nodes: pathNodes });
    }
  }

  // page link (slug) and order for every NEW category
  const baseOf = new Map();
  for (const n of nodes) {
    if (n.existing) continue;
    const base = slugify(n.name);
    baseOf.set(n.id, base);
    let slug = base;
    if (taken.has(slug) && n.parent?.slug) slug = `${base}-${n.parent.slug}`;
    for (let i = 2; taken.has(slug); i += 1) slug = `${base}-${i}`;
    taken.add(slug);
    n.slug = slug;
    n.baseSlug = base;

    const parentKey = n.parent ? (n.parent.existing ? String(n.parent.existing._id) : `new:${n.parent.id}`) : "root";
    const ok = `${parentKey}|${n.type}`;
    const next = (maxOrder.get(ok) ?? 0) + 1;
    maxOrder.set(ok, next);
    n.sortOrder = next;
  }

  const newNodes = nodes.filter((n) => !n.existing); // nodes only come from valid rows
  const count = (t) => newNodes.filter((n) => n.type === t).length;
  const summary = {
    rows: results.length,
    newHeaders: count("header"),
    newMain: count("category"),
    newSub: count("subcategory"),
    newTotal: newNodes.length,
    existing: results.filter((x) => x.status === "exists" || x.status === "duplicate").length,
    errors: results.filter((x) => x.status === "error").length,
  };
  return { nodes: newNodes, rows: results, summary };
}

/** The part of the plan the admin screen needs (no internal objects). */
export function publicPlan(plan, outcome = null) {
  return {
    summary: plan.summary,
    rows: plan.rows.map((r) => ({
      row: r.rowNumber,
      path: r.path,
      status: outcome ? outcome.rowStatus.get(r.rowNumber)?.status || r.status : r.status,
      message: outcome ? outcome.rowStatus.get(r.rowNumber)?.message || r.message : r.message,
    })),
    willCreate: plan.nodes.map((n) => ({ type: n.type, name: n.name, slug: n.slug })),
  };
}
