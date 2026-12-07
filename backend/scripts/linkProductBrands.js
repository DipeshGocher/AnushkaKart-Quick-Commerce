/**
 * Links old products (that only have a brand TEXT) to the Brand master.
 *
 * A product is linked when its brand text equals (ignoring capital letters) the name of an ACTIVE brand that the
 * admin made for the product's header category. The brand name is then written in the master's spelling.
 *
 * SAFE: dry run by default (only prints). Nothing else is changed (no price, stock, photo ...).
 *
 * USAGE:
 *   node scripts/linkProductBrands.js            -> shows what would be linked
 *   node scripts/linkProductBrands.js --apply    -> links them
 *
 * Rollback: db.products.updateMany({ brandId: { $ne: null } }, { $set: { brandId: null } })  (the brand text stays)
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import connectDB from "../app/dbConfig/dbConfig.js";
import Brand, { brandNameKey } from "../app/models/brand.js";
import Product from "../app/models/product.js";

dotenv.config();

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();
  const brands = await Brand.find({ status: "active" }).lean();
  let linked = 0;
  let spelled = 0;
  for (const b of brands) {
    const filter = {
      isDeleted: { $ne: true },
      headerId: { $in: b.headerIds },
      $or: [{ brandId: null }, { brandId: { $exists: false } }],
      brand: { $exists: true, $ne: "" },
    };
    const products = await Product.find(filter).select("_id brand").lean();
    const ids = products.filter((p) => brandNameKey(p.brand) === b.nameKey).map((p) => p._id);
    if (ids.length === 0) continue;
    const different = products.filter((p) => ids.includes(p._id) && p.brand !== b.name).length;
    console.log(`${apply ? "Linking" : "Would link"} ${ids.length} product(s) to brand "${b.name}" (${different} with a different spelling)`);
    linked += ids.length;
    spelled += different;
    if (apply) await Product.updateMany({ _id: { $in: ids } }, { $set: { brandId: b._id, brand: b.name } });
  }
  console.log(`${apply ? "Done" : "Dry run"}: ${linked} product(s), ${spelled} spelling(s) fixed.${apply ? "" : " Run with --apply to save."}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
