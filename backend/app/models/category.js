import mongoose from "mongoose";
import {
  ALL_COMMISSION_FIXED_RULES,
  ALL_COMMISSION_TYPES,
  ALL_HANDLING_FEE_TYPES,
} from "../constants/finance.js";

const categorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      trim: true,
    },
    slug: {
      type: String,
      required: [true, "URL slug is required"],
      unique: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      trim: true,
    },
    image: {
      type: String, // Cloudinary URL
    },
    banner: {
      type: String, // Banner URL for CMS
      trim: true,
    },
    iconId: {
      type: String, // SVG icon identifier
      trim: true,
    },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
    type: {
      type: String,
      enum: ["header", "category", "subcategory"],
      required: [true, "Category type is required"],
    },
    catalogType: {
      type: String,
      enum: ["grocery", "refurbished"],
      default: "grocery",
    },
    deliveryMode: {
      type: String,
      enum: ["quick_only", "both"],
      default: "both",
    },
    // Header categories only: which "Add Product" form the seller gets. "mobile" = the mobile form (brand, RAM / storage /
    // colour variants, key specifications, new or refurbished). "grocery" = the grocery form (pack sizes like 500 g / 1 kg,
    // each with its own MRP, selling price and stock; not returnable by default). Every other header uses the normal form.
    productFormType: {
      type: String,
      enum: ["standard", "mobile", "grocery", "custom"],
      default: "standard",
    },
    // Header categories only: the row of the Form Builder list this header uses (null = the normal form).
    productFormId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ProductForm",
      default: null,
    },
    // Header categories only: the form built by the admin in the Form Builder ("custom" form type).
    // { fields: [{ label, type: text|dropdown|yesno, options, required }], variantOptions: [{ name, values, hasImages }] }
    customForm: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    // Header categories only (e.g. Mobile): show the EMI / finance calculator on their products.
    financeEnabled: {
      type: Boolean,
      default: false,
    },
    isKitCategory: {
      type: Boolean,
      default: false,
    },
    isFeatured: {
      type: Boolean,
      default: false,
    },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
    },
    adminCommission: {
      type: Number,
      default: 0, // Percentage
    },
    adminCommissionType: {
      type: String,
      enum: ALL_COMMISSION_TYPES,
      default: "percentage",
    },
    adminCommissionValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    adminCommissionFixedRule: {
      type: String,
      enum: ALL_COMMISSION_FIXED_RULES,
      default: "per_qty",
    },
    handlingFees: {
      type: Number,
      default: 0, // Flat amount
    },
    handlingFeeType: {
      type: String,
      enum: ALL_HANDLING_FEE_TYPES,
      default: "fixed",
    },
    handlingFeeValue: {
      type: Number,
      default: 0,
      min: 0,
    },
    headerColor: {
      type: String,
      trim: true, // Hex color selected in admin panel (e.g. #ff0000)
    },
    headerFontColor: {
      type: String,
      trim: true, // Hex color for font (e.g. #ffffff)
    },
    headerIconColor: {
      type: String,
      trim: true, // Hex color for icons (e.g. #ffffff)
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    trustBadges: [
      {
        icon: {
          type: String,
          default: "return",
          trim: true,
        },
        title: {
          type: String,
          trim: true,
        },
      },
    ],
    mappedAttributes: [
      {
        attributeId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Attribute",
          required: true,
        },
        isRequired: {
          type: Boolean,
          default: false,
        },
      },
    
    ],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

function normalizeNonNegativeNumber(value) {
  const num = Number(value);
  if (isNaN(num) || !Number.isFinite(num)) return 0;
  return Math.max(num, 0);
}

function getUpdateSet(update) {
  if (!update || typeof update !== "object") return null;
  if (update.$set && typeof update.$set === "object") return update.$set;
  return update;
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

categorySchema.pre("save", function syncLegacyFinanceFields(next) {
  try {
    const adminType = this.adminCommissionType || "percentage";
    const handlingType = this.handlingFeeType || "fixed";

    const legacyAdminCommission = normalizeNonNegativeNumber(this.adminCommission);
    const newAdminCommissionValue = normalizeNonNegativeNumber(this.adminCommissionValue);
    const legacyHandlingFees = normalizeNonNegativeNumber(this.handlingFees);
    const newHandlingFeeValue = normalizeNonNegativeNumber(this.handlingFeeValue);

    const adminCommissionModified = this.isModified("adminCommission");
    const adminCommissionValueModified = this.isModified("adminCommissionValue");
    const handlingFeesModified = this.isModified("handlingFees");
    const handlingFeeValueModified = this.isModified("handlingFeeValue");

    // Keep legacy + new commission fields in sync.
    if (
      (this.isNew && legacyAdminCommission > 0 && newAdminCommissionValue === 0) ||
      (adminCommissionModified && !adminCommissionValueModified)
    ) {
      this.adminCommissionValue = legacyAdminCommission;
    }
    if (
      (this.isNew && newAdminCommissionValue > 0 && legacyAdminCommission === 0) ||
      (adminCommissionValueModified && !adminCommissionModified)
    ) {
      this.adminCommission = newAdminCommissionValue;
    }

    // Keep legacy + new handling fee fields in sync.
    if (
      (this.isNew && legacyHandlingFees > 0 && newHandlingFeeValue === 0) ||
      (handlingFeesModified && !handlingFeeValueModified)
    ) {
      this.handlingFeeValue = legacyHandlingFees;
    }
    if (
      (this.isNew && newHandlingFeeValue > 0 && legacyHandlingFees === 0) ||
      (handlingFeeValueModified && !handlingFeesModified)
    ) {
      this.handlingFees = newHandlingFeeValue;
    }

    // Enforce canonical storage semantics.
    if (adminType === "percentage") {
      const value = normalizeNonNegativeNumber(this.adminCommissionValue);
      this.adminCommissionValue = value;
      this.adminCommission = value;
    } else {
      this.adminCommissionValue = normalizeNonNegativeNumber(this.adminCommissionValue);
      // Legacy field historically represented percent only.
      this.adminCommission = 0;
    }

    if (handlingType === "none") {
      this.handlingFees = 0;
      this.handlingFeeValue = 0;
    } else if (handlingType === "fixed") {
      const value = normalizeNonNegativeNumber(this.handlingFeeValue);
      this.handlingFeeValue = value;
      this.handlingFees = value;
    } else {
      // Percentage handling fee cannot be represented with legacy flat field.
      this.handlingFeeValue = normalizeNonNegativeNumber(this.handlingFeeValue);
      this.handlingFees = 0;
    }

    next();
  } catch (error) {
    next(error);
  }
});

categorySchema.pre("findOneAndUpdate", function syncLegacyFinanceFieldsOnUpdate(next) {
  try {
    const update = this.getUpdate();
    const set = getUpdateSet(update);
    if (!set) return next();

    // If legacy fields are updated, also update new fields so pricing reads the correct values.
    if (hasOwn(set, "adminCommission") && !hasOwn(set, "adminCommissionValue")) {
      set.adminCommissionValue = set.adminCommission;
    }
    if (hasOwn(set, "adminCommissionValue") && !hasOwn(set, "adminCommission")) {
      set.adminCommission = set.adminCommissionValue;
    }

    if (hasOwn(set, "handlingFees")) {
      const val = normalizeNonNegativeNumber(set.handlingFees);
      set.handlingFees = val;
      if (!hasOwn(set, "handlingFeeValue")) {
        set.handlingFeeValue = val;
      }
    }
    if (hasOwn(set, "handlingFeeValue")) {
      const val = normalizeNonNegativeNumber(set.handlingFeeValue);
      set.handlingFeeValue = val;
      if (!hasOwn(set, "handlingFees")) {
        if (set.handlingFeeType === "none" || set.handlingFeeType === "percentage") {
          set.handlingFees = 0;
        } else {
          set.handlingFees = val;
        }
      }
    }

    // Normalize "none" semantics even for update queries (save hooks won't run).
    if (hasOwn(set, "handlingFeeType") && set.handlingFeeType === "none") {
      set.handlingFees = 0;
      set.handlingFeeValue = 0;
    }
    if (hasOwn(set, "adminCommissionType") && set.adminCommissionType !== "percentage") {
      set.adminCommission = 0;
    }

    this.setUpdate(update);
    next();
  } catch (error) {
    next(error);
  }
});

// Indexes for common queries
categorySchema.index({ catalogType: 1, type: 1, status: 1 });
categorySchema.index({ type: 1, status: 1 });
categorySchema.index({ parentId: 1, status: 1 });
categorySchema.index({ name: 1 });
categorySchema.index({ type: 1, parentId: 1, status: 1 });
categorySchema.index({ headerId: 1, type: 1, status: 1 });
categorySchema.index({ type: 1, isFeatured: 1, status: 1 });
categorySchema.index({ type: 1, status: 1, sortOrder: 1 });

// Virtual for children categories
categorySchema.virtual("children", {
  ref: "Category",
  localField: "_id",
  foreignField: "parentId",
});

export default mongoose.model("Category", categorySchema);
