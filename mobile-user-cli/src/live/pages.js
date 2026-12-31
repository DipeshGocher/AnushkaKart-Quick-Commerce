// Reading a long list again without moving the reader: every page that is already shown is asked again.
const idOf = (item) => String(item?._id || item?.id || "");

/**
 * @param fetchPage (pageNo) => Promise<{ items, ... }>
 * @param pages how many pages are on screen
 * @returns {items, last} or null when a page could not be read (keep what is shown)
 */
export async function reloadPages(fetchPage, pages) {
  const items = [];
  const taken = new Set();
  let last = null;
  try {
    for (let pageNo = 1; pageNo <= Math.max(1, pages); pageNo += 1) {
      last = await fetchPage(pageNo);
      for (const item of last.items) {
        const id = idOf(item);
        if (id && taken.has(id)) continue;
        if (id) taken.add(id);
        items.push(item);
      }
    }
  } catch {
    return null;
  }
  return { items, last };
}

// A shuffled list keeps its order: fresh data in the old places, removed items drop out, new ones come first.
export function keepOrder(shown, fresh) {
  const freshById = new Map(fresh.map((item) => [idOf(item), item]));
  const kept = [];
  const used = new Set();
  for (const item of shown) {
    const id = idOf(item);
    if (freshById.has(id) && !used.has(id)) {
      kept.push(freshById.get(id));
      used.add(id);
    }
  }
  return [...fresh.filter((item) => !used.has(idOf(item))), ...kept];
}
