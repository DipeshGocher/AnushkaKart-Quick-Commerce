import mongoose from "mongoose";
import {
    ALL_DELIVERY_PRICING_MODES,
    ALL_HANDLING_FEE_STRATEGIES,
} from "../constants/finance.js";

const settingSchema = new mongoose.Schema(
    {
        // General
        appName: {
            type: String,
            default: "Anushka Connect",
        },
        // No made-up contact details: the owner types their own in Settings, and nothing shows until then.
        supportEmail: {
            type: String,
            default: "",
        },
        supportPhone: {
            type: String,
            default: "",
        },
        whatsappNumber: {
            type: String,
            default: "",
            trim: true,
        },
        currencySymbol: {
            type: String,
            default: "₹",
        },
        currencyCode: {
            type: String,
            default: "INR",
        },
        timezone: {
            type: String,
            default: "Asia/Kolkata",
        },

        // Branding
        logoUrl: String,
        faviconUrl: String,
        primaryColor: {
            type: String,
            default: "#FF5722",
        },
        secondaryColor: {
            type: String,
            default: "#0047AB",
        },

        // Header Delivery Badge (e.g. 30 min logo)
        deliveryBadgeText: {
            type: String,
            default: "30 min",
            trim: true,
        },
        deliveryBadgeImage: {
            type: String,
            default: "",
            trim: true,
        },
        deliveryBadgeBg: {
            type: String,
            default: "",
            trim: true,
        },
        deliveryBadgeEnabled: {
            type: Boolean,
            default: true,
        },

        // Best Selling Categories section customization
        bestSellingTitle: {
            type: String,
            default: "Best Selling Categories",
            trim: true,
        },
        bestSellingCategoryIds: [
            { type: String }
        ],

        // Top Deals section customization map by category id/slug
        categoryTopDeals: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },

        // Legal
        companyName: String,
        taxId: String,
        address: String,

        // Social
        facebook: String,
        twitter: String,
        instagram: String,
        linkedin: String,
        youtube: String,

        // Apps
        playStoreLink: String,
        appStoreLink: String,

        // SEO
        metaTitle: String,
        metaDescription: String,
        metaKeywords: String,
        keywords: [{ type: String }], // Array for structured SEO keywords

        // Footer Message
        footerMessage: {
            type: String,
            default: "Sab kuchh ek basket mein",
        },
        footerEmoji: {
            type: String,
            default: "❤️",
        },
        footerDescription: {
            type: String,
            default: "",
        },
        footerQuickLinksTitle: {
            type: String,
            default: "Quick Links",
        },
        footerQuickLinks: [
            {
                label: { type: String, trim: true },
                url: { type: String, trim: true },
            },
        ],
        footerCategoriesTitle: {
            type: String,
            default: "Categories",
        },
        footerCategoriesLinks: [
            {
                label: { type: String, trim: true },
                url: { type: String, trim: true },
            },
        ],
        footerContactTitle: {
            type: String,
            default: "Contact Us",
        },
        footerCopyright: {
            type: String,
            default: "",
        },
        footerPrivacyUrl: {
            type: String,
            default: "/privacy",
        },
        footerTermsUrl: {
            type: String,
            default: "/support",
        },
        footerBgColor: {
            type: String,
            default: "",
        },
        footerEnabled: {
            type: Boolean,
            default: true,
        },


        // Optional: multi-tenant (null = default tenant)
        tenantId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
            index: true,
        },

        // Returns / logistics configuration
        // (returnDeliveryCommission was removed)

        /**
         * Finance / delivery pricing rules (single source of truth).
         * Existing keys are kept for backward compatibility.
         */
        deliveryPricingMode: {
            type: String,
            enum: ALL_DELIVERY_PRICING_MODES,
            default: "distance_based",
        },
        pricingMode: {
            type: String,
            enum: ALL_DELIVERY_PRICING_MODES,
            default: "distance_based",
        },
        customerBaseDeliveryFee: {
            type: Number,
            default: 30,
            min: 0,
        },
        baseDeliveryCharge: {
            type: Number,
            default: 30,
            min: 0,
        },
        baseDistanceCapacityKm: {
            type: Number,
            default: 0.5,
            min: 0,
        },
        incrementalKmSurcharge: {
            type: Number,
            default: 10,
            min: 0,
        },
        fixedDeliveryFee: {
            type: Number,
            default: 30,
            min: 0,
        },
        
        // --- NEW Delivery Distance & Earning Settings ---
        customerPricingType: {
            type: String,
            enum: ["fixed", "distance"],
            default: "distance",
        },
        customerFixedCharge: {
            type: Number,
            default: 24,
            min: 0,
        },
        customerBaseDistance: {
            type: Number,
            default: 4,
            min: 0,
        },
        customerBaseCharge: {
            type: Number,
            default: 24,
            min: 0,
        },
        customerExtraPerKm: {
            type: Number,
            default: 6,
            min: 0,
        },
        
        riderEarningType: {
            type: String,
            enum: ["fixed", "distance"],
            default: "distance",
        },
        riderFixedEarning: {
            type: Number,
            default: 20,
            min: 0,
        },
        riderBaseDistance: {
            type: Number,
            default: 4,
            min: 0,
        },
        riderBaseEarning: {
            type: Number,
            default: 25,
            min: 0,
        },
        riderExtraPerKm: {
            type: Number,
            default: 5,
            min: 0,
        },
        // ------------------------------------------------
        handlingFeeStrategy: {
            type: String,
            enum: ALL_HANDLING_FEE_STRATEGIES,
            default: "highest_category_fee",
        },
        codEnabled: {
            type: Boolean,
            default: true,
        },
        onlineEnabled: {
            type: Boolean,
            default: true,
        },
        upiEnabled: {
            type: Boolean,
            default: true,
        },
        // Which payment modes a customer may use, per delivery type. Deliberately NO schema
        // defaults: an older settings document has none of these, and the resolver in
        // services/platformRulesService.js then falls back to the three legacy switches above.
        // (Shiprocket cash-on-delivery is never allowed; the resolver forces it off.)
        paymentModes: {
            local: {
                cod: { type: Boolean },
                online: { type: Boolean },
                upiQr: { type: Boolean },
            },
            shiprocket: {
                cod: { type: Boolean },
                online: { type: Boolean },
                upiQr: { type: Boolean },
            },
        },
        // How long after delivery a customer may ask for a return, per delivery type. No schema
        // defaults for the same reason: when unset, the old env variables / 4 hours / 7 days apply.
        returnWindows: {
            local: {
                value: { type: Number, min: 0 },
                unit: { type: String, enum: ["hours", "days"] },
            },
            shiprocket: {
                value: { type: Number, min: 0 },
                unit: { type: String, enum: ["hours", "days"] },
            },
        },
        // The UPI ID that receives customers' UPI QR payments. It must be the owner's own: with no UPI ID the
        // UPI QR option is not offered to customers at all.
        upiId: {
            type: String,
            default: "",
            trim: true,
        },
        upiDisplayName: {
            type: String,
            default: "",
            trim: true,
        },
        supportWhatsappNumber: {
            type: String,
            default: "",
            trim: true,
        },
        lowStockAlertsEnabled: {
            type: Boolean,
            default: true,
        },
        // COD advance: categories whose Cash on Delivery orders need part of the money paid online first
        // (utils/codAdvance.js). Empty = plain COD for everything.
        codAdvanceRules: [
            {
                _id: false,
                category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", required: true },
                type: { type: String, enum: ["fixed", "percent"], required: true },
                value: { type: Number, required: true, min: 1 },
                enabled: { type: Boolean, default: true },
            },
        ],
        // New order while the seller app is closed or the phone is locked: false = the voice plays once,
        // true = it repeats until the answer window ends. (The open app always repeats.)
        sellerOrderRingRepeat: {
            type: Boolean,
            default: false,
        },
        productApproval: {
            sellerCreateRequiresApproval: {
                type: Boolean,
                default: false,
            },
            sellerEditRequiresApproval: {
                type: Boolean,
                default: false,
            },
        },
        // Banner shown on the customer app Order Details page (16:9), set from Admin > Layout & Branding.
        orderStatusBanner: {
            isVisible: { type: Boolean, default: true },
            banners: [
                {
                    image: { type: String, default: "" },
                    link: { type: String, default: "" },
                    status: { type: String, enum: ["active", "inactive"], default: "active" },
                },
            ],
        },
        categoriesBanner: {
            presetVersion: {
                type: Number,
                default: 0,
            },
            image: {
                type: String,
                default: "",
            },
            badgeText: {
                type: String,
                default: "KIRANA STORE",
            },
            title: {
                type: String,
                default: "Everything you need, in one place",
            },
            buttonText: {
                type: String,
                default: "Shop Now",
            },
            buttonLink: {
                type: String,
                default: "/",
            },
            isVisible: {
                type: Boolean,
                default: true,
            },
            banners: [
                {
                    image: { type: String, default: "" },
                    headerCategoryId: { type: String, default: "" },
                    badgeText: { type: String, default: "KIRANA STORE" },
                    title: { type: String, default: "Everything you need, in one place" },
                    buttonText: { type: String, default: "Shop Now" },
                    buttonLink: { type: String, default: "/" },
                    // "inactive" = hidden from customers (Banner Manager Show / Hide)
                    status: { type: String, enum: ["active", "inactive"], default: "active" },
                }
            ]
        },
    },
    {
        timestamps: true,
    }
);

settingSchema.pre("save", function syncFinanceAliases(next) {
    if (!this.pricingMode && this.deliveryPricingMode) {
        this.pricingMode = this.deliveryPricingMode;
    }
    if (!this.deliveryPricingMode && this.pricingMode) {
        this.deliveryPricingMode = this.pricingMode;
    }

    if (this.baseDeliveryCharge == null) {
        this.baseDeliveryCharge = this.customerBaseDeliveryFee ?? 30;
    }
    if (this.customerBaseDeliveryFee == null) {
        this.customerBaseDeliveryFee = this.baseDeliveryCharge ?? 30;
    }

    if (this.fixedDeliveryFee == null) {
        this.fixedDeliveryFee = this.baseDeliveryCharge ?? this.customerBaseDeliveryFee ?? 30;
    }

    next();
});

export default mongoose.model("Setting", settingSchema);
