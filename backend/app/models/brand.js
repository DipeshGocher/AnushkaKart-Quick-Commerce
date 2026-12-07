import mongoose from "mongoose";

/**
 * Brand master (admin creates it once). Every product of the brand uses it, and the customer gets one
 * Brand Store page (/brand/<slug>) with all the brand's products.
 *
 *  - headerIds: the header categories (e.g. Mobiles) where a seller may pick this brand
 *  - slug:      the Brand Store URL part, /brand/<slug>
 */
const brandSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    // lower-case name: the same brand can not be created twice ("Motorola" / "motorola")
    nameKey: { type: String, required: true, unique: true, index: true },
    slug: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
    logo: { type: String, trim: true, default: "" },
    storeName: { type: String, trim: true, maxlength: 80, default: "" },
    banner: { type: String, trim: true, default: "" },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    headerIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Category" }],
    status: { type: String, enum: ["active", "inactive"], default: "active" },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

brandSchema.index({ headerIds: 1, status: 1, sortOrder: 1, name: 1 });

export const brandNameKey = (name) => String(name || "").trim().replace(/\s+/g, " ").toLowerCase();

export default mongoose.model("Brand", brandSchema);
