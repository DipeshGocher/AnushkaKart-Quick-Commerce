/**
 * Customer product search: how words are matched and which match comes first.
 */

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isPlainWord = (w) => /^[a-z0-9]+$/i.test(w);
const GAP = "[\\s\\-+.]*";

/** "ai+ Nova 2" -> "ai nova 2". Letters, their marks (Hindi matras) and digits are kept. */
export const normalizeText = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

/**
 * Pattern for one typed word (with its synonyms).
 * - 1-2 letters ("ai", "tv", "5g"): only at the start of a word, so "ai" does not match "Chair".
 * - spaced: 4+ letters also match across gaps, so "iphone" finds "i Phone" and "ainova" finds "Ai+ Nova".
 */
export function wordPattern(word, synonyms = [], { spaced = false } = {}) {
  const options = [word, ...synonyms].map((item) => {
    if (spaced && item.length >= 4 && isPlainWord(item)) return item.split("").join(GAP);
    const safe = escapeRegex(item);
    return item.length <= 2 && isPlainWord(item) ? `\\b${safe}` : safe;
  });
  return options.length > 1 ? `(${options.join("|")})` : options[0];
}

/** A category name must start with the typed text ("ai" must not pull in every "Hair Care" product). */
export const categoryPattern = (term) => (/^[a-z0-9]/i.test(term) ? `\\b${escapeRegex(term)}` : escapeRegex(term));

function scoreFor(product, query) {
  const q = normalizeText(query);
  if (!q) return 0;
  const name = normalizeText(product.name);
  const brand = normalizeText(product.brand);
  const nameWords = name.split(" ");
  const brandWords = brand.split(" ");
  const tagWords = normalizeText([].concat(product.tags || []).join(" ")).split(" ");
  const compact = (s) => s.replace(/ /g, "");

  let score = 0;
  if (name === q) score += 1000;
  else if (name.startsWith(`${q} `)) score += 600;
  else if (` ${name}`.includes(` ${q}`)) score += 400;
  else if (q.length >= 4 && compact(name).includes(compact(q))) score += 300;
  if (brand && compact(brand) === compact(q)) score += 500;

  for (const word of q.split(" ")) {
    if (nameWords.includes(word)) score += 100;
    else if (nameWords.some((n) => n.startsWith(word))) score += 60;
    else if (word.length >= 3 && compact(name).includes(word)) score += 20;
    if (brandWords.includes(word)) score += 80;
    else if (brand && brandWords.some((b) => b.startsWith(word))) score += 50;
    if (tagWords.includes(word)) score += 30;
  }
  return score;
}

/** Best match first; equal matches stay newest first. `queries` = the typed text and its translation. */
export function rankProducts(products, queries) {
  const time = (p) => new Date(p.createdAt || 0).getTime();
  return products
    .map((p) => ({ p, score: Math.max(0, ...queries.map((q) => scoreFor(p, q))) }))
    .sort((a, b) => b.score - a.score || time(b.p) - time(a.p))
    .map((x) => x.p);
}
