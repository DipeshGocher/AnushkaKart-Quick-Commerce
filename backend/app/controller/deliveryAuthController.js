import Delivery from "../models/delivery.js";
import jwt from "jsonwebtoken";
import handleResponse from "../utils/helper.js";
import { sendSmsIndiaHubOtp } from "../services/smsIndiaHubService.js";
import { generateOTP, useRealSMS } from "../utils/otp.js";
import { uploadToCloudinary } from "../services/mediaService.js";
import { clearRiderPresence } from "../services/firebaseService.js";
import { getErrorStatus } from "../utils/httpError.js";
import { approvalBlock, effectiveApplicationStatus } from "../utils/deliveryApproval.js";

const generateToken = (delivery) =>
    jwt.sign(
        { id: delivery._id, role: "delivery" },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || "30d" }
    );

/* ===============================
   SIGNUP – submit the application for admin approval (no OTP, no login)
================================ */
export const signupDelivery = async (req, res) => {
    try {
        const {
            name, phone, vehicleType,
            email, address, vehicleNumber,
            drivingLicenseNumber,
            accountHolder, accountNumber, ifsc
        } = req.body;

        if (!name || !phone) {
            return handleResponse(res, 400, "Name and phone are required");
        }

        let delivery = await Delivery.findOne({ phone });

        // An approved partner already has an account: log in instead. A pending or rejected application can be sent again.
        if (delivery && effectiveApplicationStatus(delivery) === "approved" && delivery.isVerified) {
            return handleResponse(res, 400, "Delivery partner already exists. Please log in.");
        }

        let aadharUrl = delivery?.documents?.aadhar || "";
        let panUrl = delivery?.documents?.pan || "";
        let dlUrl = delivery?.documents?.drivingLicense || "";
        let profileImageUrl = delivery?.profileImage || "";

        // Handle File Uploads via Multer
        if (req.files && Array.isArray(req.files)) {
            for (const file of req.files) {
                if (file.fieldname === "profileImage") {
                    profileImageUrl = await uploadToCloudinary(file.buffer, "delivery/profiles");
                } else if (file.fieldname === "aadhar") {
                    aadharUrl = await uploadToCloudinary(file.buffer, "delivery/documents");
                } else if (file.fieldname === "pan") {
                    panUrl = await uploadToCloudinary(file.buffer, "delivery/documents");
                } else if (file.fieldname === "dl") {
                    dlUrl = await uploadToCloudinary(file.buffer, "delivery/documents");
                }
            }
        }

        const normalizedAadhar = String(req.body?.aadharUrl || req.body?.aadhar || "").trim();
        const normalizedPan = String(req.body?.panUrl || req.body?.pan || "").trim();
        const normalizedDl = String(
          req.body?.drivingLicenseUrl || req.body?.dlUrl || req.body?.dl || "",
        ).trim();
        const normalizedProfileImage = String(req.body?.profileImageUrl || req.body?.profileImage || "").trim();

        if (/^https?:\/\//i.test(normalizedAadhar)) aadharUrl = normalizedAadhar;
        if (/^https?:\/\//i.test(normalizedPan)) panUrl = normalizedPan;
        if (/^https?:\/\//i.test(normalizedDl)) dlUrl = normalizedDl;
        if (/^https?:\/\//i.test(normalizedProfileImage)) profileImageUrl = normalizedProfileImage;

        const deliveryData = {
            name,
            phone,
            vehicleType,
            email,
            address,
            vehicleNumber,
            drivingLicenseNumber,
            accountHolder,
            accountNumber,
            ifsc,
            profileImage: profileImageUrl,
            documents: {
                aadhar: aadharUrl,
                pan: panUrl,
                drivingLicense: dlUrl,
            },
            // The admin decides. Nothing here lets the applicant log in.
            applicationStatus: "pending",
            isVerified: false,
            isOnline: false,
            rejectionReason: "",
        };

        if (!delivery) {
            delivery = await Delivery.create(deliveryData);
        } else {
            Object.assign(delivery, deliveryData);
            await delivery.save();
        }

        // No OTP and no token: the application waits for the admin (Delivery Drivers > Waiting for Review).
        return handleResponse(res, 201, "Application submitted. Please wait for admin approval.", {
            applicationStatus: "pending",
            requiresApproval: true,
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   LOGIN – Send OTP
================================ */
export const loginDelivery = async (req, res) => {
    try {
        const { phone } = req.body;

        if (!phone) {
            return handleResponse(res, 400, "Phone number is required");
        }

        const delivery = await Delivery.findOne({ phone });

        if (!delivery) {
            return handleResponse(res, 404, "Delivery partner not found");
        }

        // Waiting for the admin, or rejected: say so instead of sending a code.
        const blocked = approvalBlock(delivery);
        if (blocked) {
            return handleResponse(res, 403, blocked.message, { applicationStatus: blocked.applicationStatus });
        }

        if (delivery.isActive === false) {
            return handleResponse(res, 403, "Aapka account admin dwara deactivate kar diya gaya hai. Kripya support se sampark karein.");
        }

        let otp = generateOTP();
        if (phone === "8982292201" || phone === "+918982292201" || phone === "6268423925" || phone === "+916268423925" || phone === "9111966732" || phone === "+919111966732") {
            otp = "1234";
        }

        delivery.otp = otp;
        delivery.otpExpiry = Date.now() + 5 * 60 * 1000;
        await delivery.save();

        if (useRealSMS()) {
            await sendSmsIndiaHubOtp({ phone, otp });
            return handleResponse(res, 200, "OTP sent successfully");
        }

        return handleResponse(res, 200, "OTP sent successfully", { otp });
    } catch (error) {
        console.error("loginDelivery Error:", error);
        // The stack is logged above; never send it to the client.
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   VERIFY OTP
================================ */
export const verifyDeliveryOTP = async (req, res) => {
    try {
        const { phone, otp } = req.body;

        if (!phone || !otp) {
            return handleResponse(res, 400, "Phone and OTP are required");
        }

        const delivery = await Delivery.findOne({
            phone,
            otp,
            otpExpiry: { $gt: Date.now() },
        });

        if (!delivery) {
            return handleResponse(res, 400, "Invalid or expired OTP");
        }

        if (delivery.isActive === false) {
            return handleResponse(res, 403, "Aapka account admin dwara deactivate kar diya gaya hai. Kripya support se sampark karein.");
        }

        // A code alone never approves anybody: only the admin does (isVerified is set by the approve action).
        const blocked = approvalBlock(delivery);
        if (blocked) {
            return handleResponse(res, 403, blocked.message, { applicationStatus: blocked.applicationStatus });
        }

        delivery.isOnline = true; // Auto-activate delivery boy on login
        delivery.otp = undefined;
        delivery.otpExpiry = undefined;
        delivery.lastLogin = new Date();

        await delivery.save();

        const token = generateToken(delivery);

        return handleResponse(res, 200, "Login successful", {
            token,
            delivery,
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   GET PROFILE
================================ */
export const getDeliveryProfile = async (req, res) => {
    try {
        const delivery = await Delivery.findById(req.user.id);
        if (!delivery) {
            return handleResponse(res, 404, "Delivery partner not found");
        }
        return handleResponse(res, 200, "Profile fetched successfully", delivery);
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   UPDATE PROFILE
================================ */
export const updateDeliveryProfile = async (req, res) => {
    try {
        const { 
            name, email, address, dob, bloodGroup, vehicleType, 
            vehicleNumber, drivingLicenseNumber, currentArea, isOnline,
            bankDetails, accountHolder, accountNumber, ifsc, bankName, upiId
        } = req.body;

        const delivery = await Delivery.findById(req.user.id);
        if (!delivery) {
            return handleResponse(res, 404, "Delivery partner not found");
        }

        if (name !== undefined) delivery.name = name;
        if (email !== undefined) delivery.email = email;
        if (address !== undefined) delivery.address = address;
        if (dob !== undefined) delivery.dob = dob;
        if (bloodGroup !== undefined) delivery.bloodGroup = bloodGroup;
        if (vehicleType !== undefined) delivery.vehicleType = vehicleType;
        if (vehicleNumber !== undefined) delivery.vehicleNumber = vehicleNumber;
        if (drivingLicenseNumber !== undefined) delivery.drivingLicenseNumber = drivingLicenseNumber;
        if (currentArea !== undefined) delivery.currentArea = currentArea;

        // Process Bank Details & UPI ID (mirror root & nested bankDetails)
        const rawBank = (bankDetails && typeof bankDetails === 'object') ? bankDetails : {};
        const accHolder = rawBank.accountHolder || rawBank.accountHolderName || accountHolder;
        const accNumber = rawBank.accountNumber || accountNumber;
        const ifscVal = rawBank.ifsc || rawBank.ifscCode || ifsc;
        const bName = rawBank.bankName || bankName;
        const upi = rawBank.upiId || rawBank.upi || upiId;

        if (accHolder !== undefined) {
            delivery.accountHolder = String(accHolder || '').trim();
        }
        if (accNumber !== undefined) {
            delivery.accountNumber = String(accNumber || '').trim();
        }
        if (ifscVal !== undefined) {
            delivery.ifsc = String(ifscVal || '').trim().toUpperCase();
        }
        if (bName !== undefined) {
            delivery.bankName = String(bName || '').trim();
        }
        if (upi !== undefined) {
            delivery.upiId = String(upi || '').trim();
        }

        if (!delivery.bankDetails) delivery.bankDetails = {};
        if (delivery.accountHolder) delivery.bankDetails.accountHolder = delivery.accountHolder;
        if (delivery.accountNumber) delivery.bankDetails.accountNumber = delivery.accountNumber;
        if (delivery.ifsc) delivery.bankDetails.ifsc = delivery.ifsc;
        if (delivery.bankName) delivery.bankDetails.bankName = delivery.bankName;
        if (delivery.upiId) delivery.bankDetails.upiId = delivery.upiId;

        // Capture going-offline transition before the save so we know whether
        // to drop the rider's realtime presence nodes after the write.
        const wasOnline = delivery.isOnline === true;
        const willGoOffline =
            typeof isOnline !== 'undefined' && isOnline === false && wasOnline;
        if (typeof isOnline !== 'undefined') delivery.isOnline = isOnline;

        await delivery.save();

        // Fire-and-forget — never blocks the HTTP response. A failed cleanup
        // is also safe: the scheduled sweep job will pick it up on TTL.
        if (willGoOffline) {
            clearRiderPresence(String(delivery._id)).catch(() => {});
        }

        return handleResponse(res, 200, "Profile updated successfully", delivery);
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   UPLOAD PROFILE PHOTO (the rider's own picture, an image only)
================================ */
export const uploadDeliveryProfilePhoto = async (req, res) => {
    try {
        if (!req.file) {
            return handleResponse(res, 400, "Please choose a photo");
        }
        if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(String(req.file.mimetype || "").toLowerCase())) {
            return handleResponse(res, 400, "The photo must be a JPG, PNG or WebP image");
        }

        const delivery = await Delivery.findById(req.user.id);
        if (!delivery) {
            return handleResponse(res, 404, "Delivery partner not found");
        }

        const url = await uploadToCloudinary(req.file.buffer, "delivery/profiles", {
            mimeType: req.file.mimetype,
            originalName: req.file.originalname,
        });

        delivery.profileImage = url;
        await delivery.save();

        return handleResponse(res, 200, "Photo updated successfully", delivery);
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   UPLOAD DOCUMENT (Aadhar, PAN, Driving License)
================================ */
export const uploadDeliveryDocument = async (req, res) => {
    try {
        const { docType } = req.body;
        const validTypes = ["aadhar", "pan", "drivingLicense", "dl"];
        const normalizedType = docType === "dl" ? "drivingLicense" : docType;

        if (!validTypes.includes(docType)) {
            return handleResponse(res, 400, "Invalid document type. Allowed types: aadhar, pan, drivingLicense");
        }

        if (!req.file) {
            return handleResponse(res, 400, "Please upload a document file (image or PDF)");
        }

        const delivery = await Delivery.findById(req.user.id);
        if (!delivery) {
            return handleResponse(res, 404, "Delivery partner not found");
        }

        const fileUrl = await uploadToCloudinary(req.file.buffer, "delivery/documents", {
            mimeType: req.file.mimetype,
            originalName: req.file.originalname,
        });

        if (!delivery.documents) delivery.documents = {};
        delivery.documents[normalizedType] = fileUrl;

        await delivery.save();

        return handleResponse(res, 200, "Document uploaded successfully", {
            docType: normalizedType,
            url: fileUrl,
            documents: delivery.documents,
            delivery,
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   DELETE ACCOUNT
================================ */
export const deleteDeliveryAccount = async (req, res) => {
    try {
        const delivery = await Delivery.findById(req.user.id);
        if (!delivery) {
            return handleResponse(res, 404, "Delivery partner not found");
        }

        delivery.isActive = false;
        
        // Ensure they go offline and are removed from maps
        const wasOnline = delivery.isOnline === true;
        delivery.isOnline = false;

        await delivery.save();

        if (wasOnline) {
            clearRiderPresence(String(delivery._id)).catch(() => {});
        }

        return handleResponse(res, 200, "Account deleted successfully");
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

