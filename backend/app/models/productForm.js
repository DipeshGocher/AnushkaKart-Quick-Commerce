import mongoose from "mongoose";

/**
 * One row of the Form Builder list: a named "Add Product" form (page 2 details + page 3 variants).
 * Header categories pick a row; the same row can serve many categories (services/product/formLibrary.js).
 */
const productFormSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    // "mobile" / "grocery": the two forms that have their own seller screen until the admin changes them
    kind: { type: String, enum: ["custom", "mobile", "grocery"], default: "custom" },
    edited: { type: Boolean, default: false },
    // a ready-made row the admin deleted stays here, so it is not created again and can be brought back
    deleted: { type: Boolean, default: false },
    fields: { type: mongoose.Schema.Types.Mixed, default: [] },
    variantOptions: { type: mongoose.Schema.Types.Mixed, default: [] },
    // (no defaults: the unique indexes below only look at rows that have the value)
    seedKey: { type: String },
    sourceHeaderId: { type: mongoose.Schema.Types.ObjectId },
  },
  { timestamps: true, minimize: false },
);

productFormSchema.index({ seedKey: 1 }, { unique: true, sparse: true });
productFormSchema.index({ sourceHeaderId: 1 }, { unique: true, sparse: true });

export default mongoose.model("ProductForm", productFormSchema);
