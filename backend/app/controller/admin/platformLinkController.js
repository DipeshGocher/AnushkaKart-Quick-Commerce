import PlatformLink from "../../models/platformLink.js";
import handleResponse from "../../utils/helper.js";
import { getErrorStatus } from "../../utils/httpError.js";

const MAX_LINKS = 50;

function requireMainAdmin(req, res) {
  if (req.adminAccess?.isSuper === true) return true;
  handleResponse(res, 403, "Only the main admin can manage the platform links.");
  return false;
}

/** Cleans what the admin typed. Returns { label, url } or { error }. A link without http/https gets https:// in front. */
export function cleanPlatformLink(body) {
  const label = String(body?.label ?? "").trim().replace(/\s+/g, " ");
  let url = String(body?.url ?? "").trim();
  if (!label) return { error: "Enter a name for the link." };
  if (label.length > 60) return { error: "The name can be at most 60 letters." };
  if (!url) return { error: "Enter the link address." };
  if (/\s/.test(url)) return { error: "The link address cannot have spaces." };
  if (!/^[a-z][a-z0-9+.-]*:/i.test(url)) url = `https://${url}`;
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { error: "This does not look like a link address." };
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return { error: "The link must start with http:// or https://" };
  if (!parsed.hostname || !parsed.hostname.includes(".") && parsed.hostname !== "localhost") return { error: "This does not look like a link address." };
  if (url.length > 500) return { error: "The link address is too long." };
  return { label, url };
}

export const listPlatformLinks = async (req, res) => {
  try {
    if (!requireMainAdmin(req, res)) return;
    const items = await PlatformLink.find({}).sort({ sortOrder: 1, createdAt: 1 }).lean();
    return handleResponse(res, 200, "Links fetched", items);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const createPlatformLink = async (req, res) => {
  try {
    if (!requireMainAdmin(req, res)) return;
    const clean = cleanPlatformLink(req.body);
    if (clean.error) return handleResponse(res, 400, clean.error);
    const count = await PlatformLink.countDocuments({});
    if (count >= MAX_LINKS) return handleResponse(res, 400, `You can save at most ${MAX_LINKS} links.`);
    const dup = await PlatformLink.findOne({ url: clean.url }).lean();
    if (dup) return handleResponse(res, 400, `This link is already saved as "${dup.label}".`);
    const item = await PlatformLink.create({ ...clean, sortOrder: count });
    return handleResponse(res, 201, "Link added", item);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const updatePlatformLink = async (req, res) => {
  try {
    if (!requireMainAdmin(req, res)) return;
    const clean = cleanPlatformLink(req.body);
    if (clean.error) return handleResponse(res, 400, clean.error);
    const dup = await PlatformLink.findOne({ url: clean.url, _id: { $ne: req.params.id } }).lean();
    if (dup) return handleResponse(res, 400, `This link is already saved as "${dup.label}".`);
    const item = await PlatformLink.findByIdAndUpdate(req.params.id, { $set: clean }, { new: true });
    if (!item) return handleResponse(res, 404, "Link not found");
    return handleResponse(res, 200, "Link saved", item);
  } catch (error) {
    if (error?.name === "CastError") return handleResponse(res, 404, "Link not found");
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const deletePlatformLink = async (req, res) => {
  try {
    if (!requireMainAdmin(req, res)) return;
    const item = await PlatformLink.findByIdAndDelete(req.params.id);
    if (!item) return handleResponse(res, 404, "Link not found");
    return handleResponse(res, 200, "Link removed", item);
  } catch (error) {
    if (error?.name === "CastError") return handleResponse(res, 404, "Link not found");
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};
