/** Form helpers of the admin "COD advance" section (the server checks everything again). */

/** The header categories of the category tree. "All" is only the home tab: no product belongs to it. */
export function headerChoices(tree) {
  return (Array.isArray(tree) ? tree : [])
    .filter((node) => !node?.type || node.type === "header")
    .filter((node) => String(node?.slug || "").toLowerCase() !== "all" && String(node?.name || "").toLowerCase() !== "all")
    .map((node) => ({ id: String(node?._id || node?.id || ""), name: node?.name || "" }))
    .filter((node) => node.id);
}

export function codAdvanceRows(rules) {
  return (Array.isArray(rules) ? rules : []).map((r) => ({
    category: String(r.category?._id || r.category),
    type: r.type === "percent" ? "percent" : "fixed",
    value: String(r.value ?? ""),
    enabled: r.enabled !== false,
  }));
}

function valueProblem(row) {
  const value = Number(row.value);
  if (row.type === "percent") {
    return value >= 1 && value <= 100 ? "" : "Type a percent from 1 to 100.";
  }
  return Number.isInteger(value) && value >= 1 && value <= 100000 ? "" : "Type a whole amount in rupees (1 or more).";
}

/** Only switched-on categories must have a correct amount. */
export function codAdvanceProblem(rows) {
  for (const row of rows || []) {
    const problem = row.enabled ? valueProblem(row) : "";
    if (problem) return problem;
  }
  return "";
}

/** A switched-off category keeps its amount for next time, when that amount is a usable one. */
export function codAdvancePayload(rows) {
  return {
    rules: (rows || [])
      .filter((r) => r.enabled || !valueProblem(r))
      .map((r) => ({
        category: r.category,
        type: r.type,
        value: Number(r.value),
        enabled: Boolean(r.enabled),
      })),
  };
}
