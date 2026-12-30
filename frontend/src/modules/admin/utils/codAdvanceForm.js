/** Form helpers of the admin "COD advance" section (the server checks everything again). */

/** header > category > sub category tree into one flat list with readable names. */
export function categoryChoices(tree, parents = []) {
  return (Array.isArray(tree) ? tree : []).flatMap((node) => {
    const id = String(node?._id || node?.id || "");
    if (!id) return [];
    const path = [...parents, node.name];
    return [{ id, label: path.join(" › ") }, ...categoryChoices(node.children, path)];
  });
}

export function codAdvanceRows(rules) {
  return (Array.isArray(rules) ? rules : []).map((r) => ({
    category: String(r.category?._id || r.category),
    type: r.type === "percent" ? "percent" : "fixed",
    value: String(r.value ?? ""),
    enabled: r.enabled !== false,
  }));
}

export function codAdvanceProblem(rows) {
  for (const row of rows || []) {
    const value = Number(row.value);
    if (row.type === "percent") {
      if (!(value >= 1 && value <= 100)) return "Type a percent from 1 to 100 for every category.";
    } else if (!(Number.isInteger(value) && value >= 1 && value <= 100000)) {
      return "Type a whole amount in rupees (1 or more) for every category.";
    }
  }
  return "";
}

export function codAdvancePayload(rows) {
  return {
    rules: (rows || []).map((r) => ({
      category: r.category,
      type: r.type,
      value: Number(r.value),
      enabled: Boolean(r.enabled),
    })),
  };
}
