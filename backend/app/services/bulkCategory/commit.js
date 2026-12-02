/**
 * Saves a plan from plan.js. The database call is passed in (createCategory), so this file is tested
 * without a database. One category failing never stops the others: only the rows that needed it fail.
 */

export const DEFAULT_HEADER_COLOR = "linear-gradient(180deg, #0A24AC 0%, #3023C0 45%, #681FD6 100%)";

/** What a new category is created with: the same values the admin "Add category" forms start with. */
export function payloadFor(node, parentId) {
  const base = {
    name: node.name,
    slug: node.slug,
    type: node.type,
    parentId: parentId || null,
    status: "active",
    catalogType: node.catalogType || "grocery",
    deliveryMode: "both",
    sortOrder: node.sortOrder || 0,
  };
  if (node.type === "header") {
    base.headerColor = DEFAULT_HEADER_COLOR;
    base.headerFontColor = "#FFFFFF";
    base.headerIconColor = "#FFFFFF";
  }
  return base;
}

const isSlugClash = (e) => e?.code === 11000 && /slug/i.test(`${e?.message || ""} ${JSON.stringify(e?.keyPattern || {})}`);

/**
 * plan from planCategories, { createCategory(payload) -> doc with _id }
 * -> { nodeResults: Map(node.id -> {status, message, _id}), rowStatus: Map(rowNumber -> {status, message}), created }
 */
export async function commitPlan(plan, { createCategory }) {
  const nodeResults = new Map();
  const createdIds = new Map(); // node.id -> _id

  for (const node of plan.nodes) {
    const parent = node.parent;
    let parentId = null;
    if (parent) {
      if (parent.existing) parentId = parent.existing._id;
      else if (createdIds.has(parent.id)) parentId = createdIds.get(parent.id);
      else {
        nodeResults.set(node.id, { status: "failed", message: `"${parent.name}" could not be saved, so "${node.name}" was skipped.` });
        continue;
      }
    }
    let doc = null;
    let lastError = null;
    for (let attempt = 0; attempt < 6 && !doc; attempt += 1) {
      if (attempt > 0) node.slug = `${node.baseSlug || node.slug}-${Math.random().toString(36).slice(2, 6)}`;
      try {
        // eslint-disable-next-line no-await-in-loop
        doc = await createCategory(payloadFor(node, parentId));
      } catch (e) {
        lastError = e;
        if (!isSlugClash(e)) break; // another reason: retrying will not help
      }
    }
    if (doc) {
      createdIds.set(node.id, doc._id);
      nodeResults.set(node.id, { status: "created", _id: doc._id });
    } else {
      nodeResults.set(node.id, { status: "failed", message: `"${node.name}" could not be saved${lastError?.message ? `: ${lastError.message}` : "."}` });
    }
  }

  const rowStatus = new Map();
  for (const r of plan.rows) {
    if (r.status === "error" || r.status === "exists") continue;
    const failed = r.nodes.map((n) => nodeResults.get(n.id)).find((x) => x && x.status === "failed");
    if (failed) rowStatus.set(r.rowNumber, { status: "error", message: failed.message });
    else if (r.status === "new") rowStatus.set(r.rowNumber, { status: "created", message: r.message.replace(/^Will create/, "Created") });
  }
  const created = [...nodeResults.values()].filter((x) => x.status === "created").length;
  const failedCount = [...nodeResults.values()].filter((x) => x.status === "failed").length;
  return { nodeResults, rowStatus, created, failed: failedCount };
}
