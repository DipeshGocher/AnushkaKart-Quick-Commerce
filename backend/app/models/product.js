import mongoose from "mongoose";

const productSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true,
        },
        slug: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
        },
        // SKU is unique INSIDE one seller (index below), not in the whole shop: two sellers may use the same code.
        sku: {
            type: String,
            trim: true,
        },
        description: {
            type: String,
            trim: true,
        },
        price: {
            type: Number,
            required: true,
            min: 0,
        },
        salePrice: {
            type: Number,
            default: 0,
            min: 0,
        },
        stock: {
            type: Number,
            required: true,
            default: 0,
        },
        lowStockAlert: {
            type: Number,
            default: 5,
        },
        brand: {
            type: String,
            trim: true,
        },
        // The Brand master (admin creates it). "brand" above keeps a copy of its name for search and old screens.
        brandId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Brand",
            default: null,
        },
        weight: {
            type: String,
            trim: true,
        },
        length: {
            type: Number,
            min: 0.1,
        },
        breadth: {
            type: Number,
            min: 0.1,
        },
        height: {
            type: Number,
            min: 0.1,
        },
        shelfLife: {
            type: String,
            trim: true,
        },
        countryOfOrigin: {
            type: String,
            trim: true,
        },
        fssaiLicense: {
            type: String,
            trim: true,
        },
        tags: [{
            type: String,
            trim: true,
        }],
        highlights: [{
            icon: { type: String, trim: true },
            label: { type: String, trim: true },
        }],
        specifications: [{
            key: { type: String, trim: true },
            value: { type: String, trim: true },
        }],
        dynamicAttributes: [{
            attributeId: {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Attribute",
            },
            name: { type: String, trim: true },
            value: { type: String, trim: true },
        }],
        shelfLife: {
            type: String,
            trim: true,
            default: "",
        },
        countryOfOrigin: {
            type: String,
            trim: true,
            default: "",
        },
        fssaiLicense: {
            type: String,
            trim: true,
            default: "",
        },
        mainImage: {
            type: String, // Cloudinary URL
        },
        galleryImages: [{
            type: String, // Array of Cloudinary URLs
        }],
        headerId: {
            type: mongoose.Schema?.Types?.ObjectId || String,
            ref: "Category",
            required: true,
        },
        categoryId: {
            type: mongoose.Schema?.Types?.ObjectId || String,
            ref: "Category",
            required: true,
        },
        subcategoryId: {
            type: mongoose.Schema?.Types?.ObjectId || String,
            ref: "Category",
            required: false,
            default: null,
        },
        sellerId: {
            type: mongoose.Schema?.Types?.ObjectId || String,
            ref: "Seller",
            required: true,
        },
        isMonthlyKit: {
            type: Boolean,
            default: false,
        },
        deliveryMode: {
            type: String,
            enum: ["quick_only", "both", "inherit"],
            default: "inherit",
        },
        isReturnable: {
            type: Boolean,
            default: true,
        },
        returnWindowDays: {
            type: Number,
            default: 7,
            min: 0,
        },
        returnPolicyNote: {
            type: String,
            trim: true,
            default: "",
        },
        status: {
            type: String,
            enum: ["active", "inactive"],
            default: "active",
        },
        isDeleted: {
            type: Boolean,
            default: false,
            index: true,
        },
        // saved but not yet on sale: customers are told "new product" when it first goes on sale
        announcePending: {
            type: Boolean,
            default: false,
        },
        // the admin hid this product from customers (status is "inactive" meanwhile); only the admin can show it again
        hiddenByAdmin: {
            type: Boolean,
            default: false,
        },
        hiddenByAdminAt: {
            type: Date,
            default: null,
        },
        approvalStatus: {
            type: String,
            enum: ["pending", "approved", "rejected"],
            default: "approved",
        },
        approvalRequestedAt: {
            type: Date,
            default: null,
        },
        approvalReviewedAt: {
            type: Date,
            default: null,
        },
        approvalReviewedBy: {
            type: mongoose.Schema?.Types?.ObjectId || String,
            ref: "Admin",
            default: null,
        },
        approvalNote: {
            type: String,
            trim: true,
            default: "",
        },
        lastSubmittedByRole: {
            type: String,
            enum: ["seller", "admin"],
            default: null,
        },
        includedItems: [{
            name: { type: String, trim: true },
            quantity: { type: String, trim: true }
        }],
        // Option axes like Size / Color (see utils/variantMatrix.js). Empty = classic flat variants.
        // Set by bulk upload: why the product is still a draft ("photo", "parcel"). Empty = complete.
        draftReasons: [{ type: String, enum: ["photo", "parcel"] }],
        variantOptions: [
            {
                _id: false,
                name: { type: String, trim: true },
                values: [{ type: String, trim: true }],
                hasImages: { type: Boolean, default: false },
            }
        ],
        variants: [
            {
                name: String,
                // Which value of each option this variant is, e.g. { Size: "L", Color: "Red" }
                options: { type: mongoose.Schema.Types.Mixed, default: undefined },
                price: Number,
                salePrice: Number,
                stock: Number,
                sku: String,
                images: [{ type: String }], // Array of Cloudinary URLs for variant specific images
            }
        ],
        isFeatured: {
            type: Boolean,
            default: false,
        },
        isTopDeal: {
            type: Boolean,
            default: false,
        },
        conditionType: {
            type: String,
            enum: ["new", "refurbished"],
            default: "new",
        },
        refurbishedDetails: {
            grade: {
                type: String,
                enum: [
                    "Grade A (Superb)",
                    "Grade B (Good)",
                    "Grade C (Fair)",
                    "Like New (Superb)",
                    "Excellent (Grade A)",
                    "Good (Grade B)",
                    "Fair (Grade C)",
                    ""
                ],
                default: undefined,
            },
            batteryHealth: {
                type: Number,
                default: undefined,
            },
            warrantyMonths: {
                type: Number,
                default: undefined,
            },
            imeiNumber: {
                type: String,
                trim: true,
                default: undefined,
            },
        trustBadges: [
            {
                icon: { type: String, trim: true },
                title: { type: String, trim: true },
            }
        ],
            qcPassed: {
                type: Boolean,
                default: undefined,
            },
            boxItems: [{
                type: String,
                trim: true,
            }],
            refurbishedImages: [{
                type: String,
            }],
        }
    },
    { timestamps: true }
);

// A seller cannot use one SKU on two products (products without a SKU are ignored by this index).
productSchema.index(
    { sellerId: 1, sku: 1 },
    { unique: true, name: "uniq_seller_sku", partialFilterExpression: { sku: { $type: "string" } } },
);

// ─── MongoDB Indexes — performance-critical for homepage + search ────────────
// Rule: compound indexes listed in ESR (Equality → Sort → Range) order.

// Home/search listing queries
productSchema.index({ status: 1, approvalStatus: 1, createdAt: -1, _id: -1 }); // default listing
productSchema.index({ status: 1, isFeatured: 1, createdAt: -1 });               // featured section
productSchema.index({ status: 1, conditionType: 1, createdAt: -1 });            // new vs refurbished

// Category-scoped listing (most frequent customer queries)
productSchema.index({ headerId: 1, status: 1, approvalStatus: 1, createdAt: -1 });
productSchema.index({ categoryId: 1, status: 1, approvalStatus: 1, createdAt: -1 });
productSchema.index({ subcategoryId: 1, status: 1, approvalStatus: 1, createdAt: -1 });
productSchema.index({ categoryId: 1, subcategoryId: 1, status: 1, approvalStatus: 1 });

// Top deals + Bestseller sections
productSchema.index({ headerId: 1, status: 1, approvalStatus: 1, isTopDeal: 1 });
productSchema.index({ headerId: 1, status: 1, approvalStatus: 1, isBestseller: 1 });
productSchema.index({ status: 1, approvalStatus: 1, isTopDeal: 1 });
productSchema.index({ status: 1, approvalStatus: 1, isBestseller: 1 });

// Seller dashboard queries
productSchema.index({ sellerId: 1, status: 1, approvalStatus: 1, createdAt: -1 });
productSchema.index({ sellerId: 1, createdAt: -1, _id: -1 });

// Admin approval queue
productSchema.index({ approvalStatus: 1, lastSubmittedByRole: 1, approvalRequestedAt: -1 });

// Full-text search (fallback for slower regex queries on name/tags)
productSchema.index({ name: "text", tags: "text", brand: "text" });
productSchema.index({ brandId: 1, status: 1, approvalStatus: 1, createdAt: -1 }, { sparse: true }); // Brand Store page

// Sparse indexes to only index products where the field exists
productSchema.index({ subcategoryId: 1, status: 1 }, { sparse: true });

export default mongoose.model("Product", productSchema);
