/**
 * Puts the prepared category pictures on the categories that have NO picture yet.
 * A category that already has a picture is never touched.
 *
 *   node scripts/apply-category-images.mjs --dir <folder with the PNGs and _manifest.json>            (dry run: only a report)
 *   node scripts/apply-category-images.mjs --dir <folder> --apply                                    (upload and save)
 *   node scripts/apply-category-images.mjs --rollback <folder>/_applied-<time>.json                  (take back what --apply set)
 *
 * The database address is read from the environment variable LIVE_URI (or MONGODB_URI) and is never written anywhere.
 * Cloudinary keys come from backend/.env (CLOUDINARY_*), like the rest of the app.
 * --fake-upload: for tests only, no Cloudinary is called and a made-up address is saved.
 */
import fs from "fs";
import path from "path";
import dns from "dns";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import mongoose from "mongoose";

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : null; };

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
const URI = process.env.LIVE_URI || process.env.MONGODB_URI || "";
const hide = (s) => String(s).replace(/\/\/[^@]*@/, "//<hidden>@");
const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/&/g, "and").replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
const emptyImage = (v) => v == null || (typeof v === "string" && v.trim() === "");

async function connect() {
  if (!URI) throw new Error("No database address: set LIVE_URI");
  try {
    await mongoose.connect(URI, { serverSelectionTimeoutMS: 20000 });
  } catch (e) {
    if (/querySrv/i.test(String(e.message))) {
      // some networks refuse the SRV lookup of the default DNS: ask a public DNS
      dns.setServers(["8.8.8.8", "1.1.1.1"]);
      await mongoose.disconnect().catch(() => {});
      await mongoose.connect(URI, { serverSelectionTimeoutMS: 20000 });
    } else {
      throw e;
    }
  }
}

export function buildPlan(categories, manifest) {
  const byId = new Map(categories.map((c) => [String(c._id), c]));
  const full = new Map(); // header|main|sub -> entry
  const loose = new Map(); // main|sub (any header) -> [entries]
  const headers = new Map(); // header -> entry
  for (const m of manifest) {
    full.set([m.header, m.main, m.sub].map(norm).join("|"), m);
    if (!m.main) { headers.set(norm(m.header), m); continue; }
    const k = [m.main, m.sub].map(norm).join("|");
    loose.set(k, [...(loose.get(k) || []), m]);
  }
  const rows = [];
  for (const c of categories) {
    const p = c.parentId ? byId.get(String(c.parentId)) : null;
    const gp = p && p.parentId ? byId.get(String(p.parentId)) : null;
    let header = "", main = "", sub = "";
    if (c.type === "header") header = c.name;
    else if (c.type === "category") { header = p?.name || ""; main = c.name; }
    else { header = gp?.name || ""; main = p?.name || ""; sub = c.name; }
    const path_ = [header, main, sub].filter(Boolean).join(" > ");
    let entry = null;
    if (c.type === "header") entry = headers.get(norm(c.name)) || null;
    else {
      entry = full.get([header, main, sub].map(norm).join("|")) || null;
      if (!entry) {
        const cand = loose.get([main, sub].map(norm).join("|")) || [];
        if (cand.length === 1) entry = cand[0]; // same names under another Header name, only one possibility
      }
    }
    rows.push({ id: String(c._id), type: c.type, path: path_, status: c.status, hasImage: !emptyImage(c.image), file: entry?.file || null });
  }
  const todo = rows.filter((r) => !r.hasImage && r.file);
  return {
    rows,
    todo,
    skippedHaveImage: rows.filter((r) => r.hasImage),
    noPicture: rows.filter((r) => !r.hasImage && !r.file),
    unusedFiles: manifest.filter((m) => !rows.some((r) => r.file === m.file && !r.hasImage)).length,
  };
}

async function uploadPng(file, fake) {
  if (fake) return `https://images.example.test/categories/${path.basename(file)}`;
  const { v2: cloudinary } = await import("cloudinary");
  cloudinary.config({ cloud_name: process.env.CLOUDINARY_CLOUD_NAME, api_key: process.env.CLOUDINARY_API_KEY, api_secret: process.env.CLOUDINARY_API_SECRET });
  const buffer = fs.readFileSync(file);
  const publicId = "auto-" + path.basename(file, ".png");
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: "categories", public_id: publicId, overwrite: true, unique_filename: false, resource_type: "image" },
      (err, res) => (err ? reject(err) : resolve(res.secure_url)),
    );
    stream.end(buffer);
  });
}

async function main() {
  if (opt("rollback")) {
    const log = JSON.parse(fs.readFileSync(opt("rollback"), "utf8"));
    await connect();
    const col = mongoose.connection.collection("categories");
    let undone = 0;
    for (const a of log.applied) {
      const r = await col.updateOne({ _id: new mongoose.Types.ObjectId(a.id), image: a.url }, { $unset: { image: "" } });
      undone += r.modifiedCount;
    }
    console.log(`rolled back ${undone} of ${log.applied.length}`);
    await mongoose.disconnect();
    return;
  }

  const dir = opt("dir");
  if (!dir) throw new Error("--dir <folder> is needed");
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "_manifest.json"), "utf8"));
  await connect();
  console.log("connected to database:", mongoose.connection.name);
  const col = mongoose.connection.collection("categories");
  const categories = await col.find({}, { projection: { name: 1, type: 1, parentId: 1, image: 1, status: 1 } }).toArray();
  const plan = buildPlan(categories, manifest);

  const count = (t) => plan.rows.filter((r) => r.type === t).length;
  console.log(`categories: ${categories.length} (header ${count("header")}, main ${count("category")}, sub ${count("subcategory")})`);
  console.log(`already have a picture (will NOT be touched): ${plan.skippedHaveImage.length}`);
  console.log(`no picture and a prepared image is ready:      ${plan.todo.length}`);
  console.log(`no picture and NO prepared image:              ${plan.noPicture.length}`);
  if (plan.noPicture.length) console.log("  without image:", plan.noPicture.map((r) => r.path).join(" | "));

  fs.writeFileSync(path.join(dir, "_dry-run-report.json"), JSON.stringify({ todo: plan.todo, skipped: plan.skippedHaveImage.map((r) => r.path), noPicture: plan.noPicture.map((r) => r.path) }, null, 1));

  if (!flag("apply")) {
    console.log("\nDRY RUN: nothing was changed. Run again with --apply to save the pictures.");
    await mongoose.disconnect();
    return;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  fs.writeFileSync(path.join(dir, `_backup-before-apply-${stamp}.json`), JSON.stringify(categories.map((c) => ({ id: String(c._id), name: c.name, type: c.type, image: c.image ?? null })), null, 1));
  const applied = [];
  const failed = [];
  for (const r of plan.todo) {
    try {
      const url = await uploadPng(path.join(dir, r.file), flag("fake-upload"));
      // only if the picture is STILL empty at this moment: a picture that appeared meanwhile is never replaced
      const res = await col.updateOne(
        { _id: new mongoose.Types.ObjectId(r.id), $or: [{ image: { $exists: false } }, { image: null }, { image: "" }] },
        { $set: { image: url } },
      );
      if (res.modifiedCount === 1) applied.push({ id: r.id, path: r.path, url });
    } catch (e) {
      failed.push({ path: r.path, error: String(e.message).slice(0, 200) });
    }
  }
  fs.writeFileSync(path.join(dir, `_applied-${stamp}.json`), JSON.stringify({ applied }, null, 1));
  console.log(`\nSAVED: ${applied.length} pictures set. Failed: ${failed.length}.`);
  if (failed.length) console.log(failed);
  console.log(`undo with: node scripts/apply-category-images.mjs --rollback "${path.join(dir, `_applied-${stamp}.json`)}"`);
  await mongoose.disconnect();
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((e) => { console.error("ERROR:", hide(e.message)); process.exit(1); });
}
