// Makes the master "stock" of every product that has variants equal to the SUM of its variant stocks.
// Why: the old Adjust Stock changed only the master, so master and variants drifted apart
// (orders also check the master, so a too-small master blocked orders).
//
//   node scripts/sync-variant-stock.js          -> only LISTS what would change (safe)
//   node scripts/sync-variant-stock.js --apply  -> writes the fix
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

const apply = process.argv.includes("--apply");
try {
  await mongoose.connect(process.env.MONGO_URI);
  const col = mongoose.connection.db.collection("products");
  const products = await col
    .find({ "variants.0": { $exists: true } }, { projection: { name: 1, stock: 1, variants: 1 } })
    .toArray();
  let wrong = 0;
  for (const p of products) {
    const sum = p.variants.reduce((a, v) => a + Number(v.stock || 0), 0);
    if (Number(p.stock || 0) === sum) continue;
    wrong += 1;
    console.log(`${apply ? "FIX " : "WOULD FIX "}${p.name} (${p._id}): master ${p.stock} -> ${sum}`);
    if (apply) await col.updateOne({ _id: p._id }, { $set: { stock: sum } });
  }
  console.log(`\n${products.length} products with variants checked, ${wrong} ${apply ? "fixed" : "need fixing (run with --apply)"}.`);
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}
