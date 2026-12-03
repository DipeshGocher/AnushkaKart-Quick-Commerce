import Seller from "../models/seller.js";
import jwt from "jsonwebtoken";
import handleResponse from "../utils/helper.js";
import {
    verifySellerVerificationToken,
    issueSellerResetOtp,
    consumeSellerResetSession,
    verifySellerResetOtpCode,
} from "../services/sellerVerificationService.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import { syncSellerPickupLocationToShiprocket } from "../services/shipping/shiprocketService.js";
import { getErrorStatus } from "../utils/httpError.js";
import { checkGstNumber } from "../utils/gst.js";
import { BUSINESS_PROOF_TYPES } from "../constants/sellerDocuments.js";
import Category from "../models/category.js";
import mongoose from "mongoose";

/* ===============================
   Utils
================================ */

const generateToken = (seller) =>
    jwt.sign({ id: seller._id, role: "seller" }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || "30d",
    });

// Every file a seller can send at signup. imageOnly = a photo (no PDF).
const SELLER_DOCUMENT_FIELDS = {
    sellerPhoto: "Seller photo",
    businessProof: "Business proof",
    panCard: "PAN Card photo",
    aadhaarFront: "Aadhaar Card photo (front)",
    aadhaarBack: "Aadhaar Card photo (back)",
    shopPhoto: "Shop photo",
    gstCertificate: "GST Certificate",
};
const IMAGE_ONLY_DOCUMENT_FIELDS = ["sellerPhoto", "shopPhoto"];
// GST Certificate is the only optional one.
const REQUIRED_SELLER_DOCUMENT_FIELDS = Object.keys(SELLER_DOCUMENT_FIELDS).filter((f) => f !== "gstCertificate");
const UPLOADABLE_SELLER_DOCUMENT_FIELDS = Object.keys(SELLER_DOCUMENT_FIELDS);

const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const DOCUMENT_TYPES = [...IMAGE_TYPES, "application/pdf"];

/** Signup form: the files are held in memory, at most 5 MB each. Problems are sent as a clear 400 message. */
export const signupUploadMiddleware = (upload) => (req, res, next) =>
    upload.any()(req, res, (err) => {
        if (!err) return next();
        const tooBig = err.code === "LIMIT_FILE_SIZE";
        return handleResponse(
            res,
            400,
            tooBig ? "Each file must be smaller than 5 MB." : "The files could not be uploaded. Please try again.",
        );
    });

const parseDocumentsPayload = (documents) => {
    if (!documents) {
        return {};
    }

    if (typeof documents === "string") {
        try {
            return JSON.parse(documents);
        } catch {
            return {};
        }
    }

    if (typeof documents === "object") {
        return documents;
    }

    return {};
};

const isValidUploadedDocumentReference = (value) => {
    const normalized = String(value || "").trim();
    return /^https?:\/\//i.test(normalized);
};

const resolveSellerDocuments = (body = {}, parsedDocuments = {}) => {
    const resolved = { ...(parsedDocuments || {}) };

    const directFields = {
        businessProof: body.businessProofUrl || body.businessProof,
        gstCertificate: body.gstCertificateUrl || body.gstCertificate,
        sellerPhoto: body.sellerPhotoUrl || body.sellerPhoto,
        panCard: body.panCardUrl || body.panCard,
        aadhaarFront: body.aadhaarFrontUrl || body.aadhaarFront,
        aadhaarBack: body.aadhaarBackUrl || body.aadhaarBack,
        shopPhoto: body.shopPhotoUrl || body.shopPhoto,
    };

    for (const [field, candidate] of Object.entries(directFields)) {
        const normalized = String(candidate || "").trim();
        if (normalized && /^https?:\/\//i.test(normalized)) {
            resolved[field] = normalized;
        }
    }

    return resolved;
};

const getMissingRequiredSellerDocuments = (documents = {}) =>
    REQUIRED_SELLER_DOCUMENT_FIELDS.filter(
        (fieldName) => !isValidUploadedDocumentReference(documents[fieldName]),
    );

/* ===============================
   WHAT THE SELLER WILL SELL (Header categories)
================================ */

// Headers a new seller can choose from: active, normal (not the "All" tab, not refurbished).
const SELLABLE_HEADER_QUERY = {
    type: "header",
    status: "active",
    slug: { $ne: "all" },
    catalogType: { $ne: "refurbished" },
};

/** GET /seller/signup-categories (public): the list shown at signup, only id and name. */
export const getSignupCategories = async (req, res) => {
    try {
        const headers = await Category.find(SELLABLE_HEADER_QUERY).select("_id name").sort({ sortOrder: 1, name: 1 }).lean();
        return handleResponse(res, 200, "Categories fetched", {
            categories: headers.map((h) => ({ id: String(h._id), name: h.name })),
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/** The ids sent by the form: a JSON list, "id1,id2" or a real list -> unique list of text ids. */
const parseHeaderIds = (raw) => {
    let list = raw;
    if (typeof raw === "string") {
        const text = raw.trim();
        if (text.startsWith("[")) {
            try { list = JSON.parse(text); } catch { list = []; }
        } else {
            list = text ? text.split(",") : [];
        }
    }
    if (!Array.isArray(list)) return [];
    return [...new Set(list.map((v) => String(v || "").trim()).filter(Boolean))];
};

/* ===============================
   SELLER SIGNUP
================================ */
export const signupSeller = async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            password,
            shopName,
            category,
            description,
            address,
            locality,
            pincode,
            city,
            state,
            documents,
            lat,
            lng,
            radius
        } = req.body || {};

        // 1. Handle file uploads if they exist in req.files (multipart form)
        const documentFiles = req.files || [];
        const uploadedDocs = {};

        // Each file must be a photo or PDF (the shop photo: a photo only).
        for (const file of documentFiles) {
            const fieldName = file.fieldname;
            if (!UPLOADABLE_SELLER_DOCUMENT_FIELDS.includes(fieldName)) continue;
            const allowed = IMAGE_ONLY_DOCUMENT_FIELDS.includes(fieldName) ? IMAGE_TYPES : DOCUMENT_TYPES;
            if (!allowed.includes(String(file.mimetype || "").toLowerCase())) {
                return handleResponse(
                    res,
                    400,
                    `${SELLER_DOCUMENT_FIELDS[fieldName]}: please upload ${IMAGE_ONLY_DOCUMENT_FIELDS.includes(fieldName) ? "a photo (JPG, PNG or WEBP)" : "a photo or a PDF"}.`,
                );
            }
            if ((file.size || file.buffer?.length || 0) > MAX_DOCUMENT_BYTES) {
                return handleResponse(res, 400, `${SELLER_DOCUMENT_FIELDS[fieldName]}: the file must be smaller than 5 MB.`);
            }
        }

        if (Array.isArray(documentFiles) && documentFiles.length > 0) {
            for (const file of documentFiles) {
                try {
                    const fieldName = file.fieldname;
                    if (fieldName && UPLOADABLE_SELLER_DOCUMENT_FIELDS.includes(fieldName)) {
                        const url = await uploadToCloudinary(file.buffer, "docs", {
                            mimeType: file.mimetype,
                        });
                        uploadedDocs[fieldName] = url;
                    }
                } catch (err) {
                    console.error("Failed to upload document to Cloudinary", err);
                }
            }
        }

        // Merge uploaded document URLs into body for resolveSellerDocuments
        const augmentedBody = {
            ...req.body,
            ...uploadedDocs
        };

        const parsedLat = lat !== undefined ? Number(lat) : undefined;
        const parsedLng = lng !== undefined ? Number(lng) : undefined;
        const parsedRadius = radius !== undefined ? Number(radius) : undefined;

        if (!name || !email || !phone || !password || !shopName) {
            return handleResponse(res, 400, "All fields are required");
        }

        // Business proof: the seller picks which proof it is (dropdown) and uploads the file.
        const proofType = String(req.body?.businessProofType || "").trim();
        if (!proofType) {
            return handleResponse(res, 400, "Business proof type is mandatory. Please select it.");
        }
        if (!BUSINESS_PROOF_TYPES[proofType]) {
            return handleResponse(res, 400, "Please select a valid business proof type.");
        }

        // What will the seller sell: at least one Header category from the list.
        const headerIds = parseHeaderIds(req.body?.sellingHeaders);
        if (headerIds.length === 0) {
            return handleResponse(res, 400, "Please select what you will sell. Choose at least one category.");
        }
        if (headerIds.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
            return handleResponse(res, 400, "Please select what you will sell from the list.");
        }
        const chosenHeaders = await Category.find({ ...SELLABLE_HEADER_QUERY, _id: { $in: headerIds } }).select("_id name").lean();
        if (chosenHeaders.length !== headerIds.length) {
            return handleResponse(res, 400, "Please select what you will sell from the list.");
        }
        // in the order the seller chose them
        const pickedCategories = headerIds.map((id) => {
            const h = chosenHeaders.find((x) => String(x._id) === id);
            return { headerId: h._id, name: h.name };
        });

        // GST number is mandatory; it is checked (shape + check character) and can be used by one seller only.
        const gst = checkGstNumber(req.body?.gstNumber);
        if (!gst.ok) {
            return handleResponse(res, 400, gst.message);
        }

        // The shop must be pinned on the map (latitude and longitude).
        const hasNumber = (v) => v !== undefined && v !== null && String(v).trim() !== "" && Number.isFinite(Number(v));
        if (!hasNumber(lat) || !hasNumber(lng)) {
            return handleResponse(res, 400, "Shop location on the map is mandatory. Please pin your shop.");
        }

        const normAddress = String(address || "").trim();
        const normCity = String(city || "").trim();
        const normState = String(state || "").trim();
        const normPincode = String(pincode || "").trim();

        if (!normAddress || normAddress.length < 5) {
            return handleResponse(res, 400, "Complete pickup address is required (minimum 5 characters)");
        }
        if (!normCity || normCity.length < 2) {
            return handleResponse(res, 400, "Valid city is required");
        }
        if (!normState || normState.length < 2) {
            return handleResponse(res, 400, "Valid state is required");
        }
        if (!/^[1-9][0-9]{5}$/.test(normPincode)) {
            return handleResponse(res, 400, "A valid 6-digit Indian postal pincode is required");
        }

        // Seller signup has no OTP: email and phone are plain fields (stored as not verified) and the admin
        // approves the application. They must at least look right.
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
            return handleResponse(res, 400, "A valid email address is required");
        }
        if (!/^\d{10}$/.test(String(phone).trim())) {
            return handleResponse(res, 400, "A valid 10-digit contact number is required");
        }

        // Validate coordinates and radius if provided
        if (lat !== undefined && (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) {
            return handleResponse(res, 400, "Invalid latitude");
        }
        if (lng !== undefined && (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)) {
            return handleResponse(res, 400, "Invalid longitude");
        }
        if (radius !== undefined && (!Number.isFinite(parsedRadius) || parsedRadius < 1 || parsedRadius > 100)) {
            return handleResponse(res, 400, "Radius must be between 1 and 100 km");
        }

        let seller = await Seller.findOne({ $or: [{ email }, { phone }] });

        if (seller) {
            return handleResponse(res, 400, "Seller with this email or phone already exists");
        }
        if (await Seller.exists({ gstNumber: gst.value })) {
            return handleResponse(res, 400, "A seller with this GST number is already registered.");
        }

        const parsedDocuments = parseDocumentsPayload(documents);
        const sellerDocuments = resolveSellerDocuments(augmentedBody, parsedDocuments);
        const missingRequiredDocuments = getMissingRequiredSellerDocuments(
            sellerDocuments || {}
        );

        if (missingRequiredDocuments.length > 0) {
            const readableMissing = missingRequiredDocuments
                .map((field) => SELLER_DOCUMENT_FIELDS[field] || field)
                .join(", ");
            return handleResponse(
                res,
                400,
                `These documents are mandatory, please upload them: ${readableMissing}`
            );
        }

        const sellerData = {
            name,
            email,
            phone,
            password,
            shopName,
            category: pickedCategories.map((c) => c.name).join(", "),
            description,
            address,
            locality,
            pincode,
            city,
            state,
            gstNumber: gst.value,
            sellingCategories: pickedCategories,
            businessProofType: proofType,
            documents: sellerDocuments,
            applicationStatus: "pending",
            isVerified: false,
            emailVerified: false,
            phoneVerified: false,
            isActive: false,
        };

        if (parsedLat !== undefined && parsedLng !== undefined) {
            sellerData.location = {
                type: "Point",
                coordinates: [parsedLng, parsedLat],
            };
        }

        if (parsedRadius !== undefined) {
            sellerData.serviceRadius = parsedRadius;
        }

        seller = await Seller.create(sellerData);

        // Register pickup address with Shiprocket automatically
        try {
            await syncSellerPickupLocationToShiprocket(seller);
            await seller.save();
        } catch (syncErr) {
            console.warn("[Shiprocket Sync] Registration pickup sync warning:", syncErr.message);
        }

        return handleResponse(res, 201, "Seller registered successfully", {
            seller,
            applicationStatus: "pending",
            requiresApproval: true,
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

// Seller signup has NO OTP (no SMS, no email): the application is approved by the admin. The two old
// verification endpoints stay mounted but refuse every request, so nothing can send a message through them.
const SIGNUP_OTP_NOT_USED = "OTP is not used for seller signup. Fill in the form and submit it for admin approval.";

export const sendSellerSignupOtp = async (req, res) => handleResponse(res, 400, SIGNUP_OTP_NOT_USED);

export const verifySellerSignupOtp = async (req, res) => handleResponse(res, 400, SIGNUP_OTP_NOT_USED);

/* ===============================
   SELLER LOGIN
================================ */
export const loginSeller = async (req, res) => {
    try {
        const { email, phone, emailOrPhone, password } = req.body;
        const identifier = emailOrPhone || email || phone;

        if (!identifier || !password) {
            return handleResponse(res, 400, "Email/Phone and password are required");
        }

        // Include password for comparison
        const query = identifier.includes("@") 
            ? { email: identifier.toLowerCase() } 
            : { phone: identifier.replace(/\D/g, "") };

        const seller = await Seller.findOne(query).select("+password");

        if (!seller) {
            return handleResponse(res, 404, "Seller not found");
        }

        const isMatch = await seller.comparePassword(password);

        if (!isMatch) {
            return handleResponse(res, 401, "Invalid credentials");
        }

        const applicationStatus =
            seller.applicationStatus || (seller.isVerified ? "approved" : "pending");
        const isApproved =
            seller.isVerified === true &&
            seller.isActive === true &&
            applicationStatus === "approved";

        if (!isApproved) {
            const approvalMessage =
                applicationStatus === "rejected"
                    ? "Your seller application was rejected. Please contact support."
                    : "Your seller account is pending admin approval.";

            return handleResponse(res, 403, approvalMessage, {
                applicationStatus,
                isVerified: seller.isVerified === true,
                isActive: seller.isActive === true,
                rejectionReason: seller.rejectionReason || "",
            });
        }

        seller.lastLogin = new Date();
        await seller.save();

        const token = generateToken(seller);

        return handleResponse(res, 200, "Login successful", {
            token,
            seller,
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};


/* ===============================
   SELLER FORGOT PASSWORD
================================ */

export const sendSellerResetOtp = async (req, res) => {
    try {
        const { channel, rawValue } = req.body;
        if (!channel || !rawValue) {
            return handleResponse(res, 400, "Channel and target value are required");
        }

        const ipAddress = req.ip || req.connection.remoteAddress;
        const result = await issueSellerResetOtp({ channel, rawValue, ipAddress });
        
        return handleResponse(res, 200, "Reset OTP sent successfully", result);
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

export const verifySellerResetOtp = async (req, res) => {
    try {
        const { channel, rawValue, otp } = req.body;
        if (!channel || !rawValue || !otp) {
            return handleResponse(res, 400, "Channel, target, and OTP are required");
        }

        const ipAddress = req.ip || req.connection.remoteAddress;
        const result = await verifySellerResetOtpCode({ channel, rawValue, otp, ipAddress });
        
        return handleResponse(res, 200, "OTP verified successfully", result);
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

export const resetSellerPassword = async (req, res) => {
    try {
        const { channel, rawValue, token } = req.body || {};
        const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

        if (newPassword.length < 8) {
            return handleResponse(res, 400, "Password must be at least 8 characters long");
        }
        if (newPassword.length > 128) {
            return handleResponse(res, 400, "Password is too long (max 128 characters)");
        }

        // The token proves this exact number/email passed the OTP check (and nothing else)
        const verified = verifySellerVerificationToken({ channel, rawValue, token, purpose: "seller_reset" });

        const seller = await Seller.findOne(
            verified.channel === "email" ? { email: verified.target } : { phone: verified.target },
        );
        if (!seller) {
            return handleResponse(res, 404, "Seller not found");
        }

        // One OTP check = one password change
        const closed = await consumeSellerResetSession({ channel: verified.channel, target: verified.target });
        if (!closed) {
            return handleResponse(res, 400, "This reset was already used or has expired. Please start again.");
        }

        // Update password (pre-save hook will hash it)
        seller.password = newPassword;
        await seller.save();

        return handleResponse(res, 200, "Password reset successfully");
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   SELLER CHECK EXISTS
================================ */
export const checkSellerExists = async (req, res) => {
    try {
        const { email, phone } = req.body;
        const query = [];
        if (email) query.push({ email: email.toLowerCase() });
        if (phone) query.push({ phone: phone.replace(/\D/g, "") });

        if (query.length === 0) {
            return handleResponse(res, 400, "Email or phone is required");
        }

        const seller = await Seller.findOne({ $or: query }).select("_id").lean();
        
        return handleResponse(res, 200, "Check completed", { exists: !!seller });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};
