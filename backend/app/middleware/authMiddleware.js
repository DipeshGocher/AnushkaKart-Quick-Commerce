import jwt from "jsonwebtoken";
import handleResponse from "../utils/helper.js";
import Seller from "../models/seller.js";
import Delivery from "../models/delivery.js";
import { resolveAdminAccessFromToken } from "../services/adminAccessService.js";
import { decideAdminAccess, ACCESS_DENIED_MESSAGES } from "../config/adminAccess.js";

function extractJwtFromHeaders(req) {
  const authHeader = String(req.headers.authorization || "").trim();
  if (authHeader) {
    const parts = authHeader.split(/\s+/);
    if (parts.length >= 2 && /^bearer$/i.test(parts[0])) {
      return parts[1];
    }

    // Allow raw JWT in Authorization header for non-standard clients.
    // Still requires signature verification so it doesn't weaken auth.
    if (authHeader.split(".").length === 3) {
      return authHeader;
    }
  }

  const xAccessToken = String(req.headers["x-access-token"] || "").trim();
  if (xAccessToken && xAccessToken.split(".").length === 3) {
    return xAccessToken;
  }

  return null;
}

/* ===============================
   Sliding session: an active person must not be logged out
================================ */
// Login tokens carry only these claims. Anything else (a one-time or special token) is never renewed.
const LOGIN_TOKEN_CLAIMS = new Set(["id", "role", "rid"]);
const LOGIN_TOKEN_ROLES = new Set(["admin", "seller", "customer", "user", "delivery"]);

/**
 * When a valid login token is past half of its life, send a fresh one in the X-Refreshed-Token header.
 * The app stores it, so somebody who keeps using the panel is never logged out; only a person who stays
 * away for the whole token life (JWT_EXPIRES_IN) has to log in again.
 */
export const maybeRefreshToken = (res, decoded, now = Math.floor(Date.now() / 1000)) => {
  try {
    if (!decoded?.exp || !decoded?.iat || !decoded?.id) return null;
    if (!LOGIN_TOKEN_ROLES.has(decoded.role)) return null;
    const { iat, exp, ...claims } = decoded;
    if (Object.keys(claims).some((k) => !LOGIN_TOKEN_CLAIMS.has(k))) return null;
    const lifetime = exp - iat;
    if (lifetime <= 0 || exp - now > lifetime / 2) return null;
    const fresh = jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "30d" });
    res.setHeader("X-Refreshed-Token", fresh);
    return fresh;
  } catch {
    return null; // a failed renewal must never break the request itself
  }
};

/* ===============================
   Verify Token
================================ */
export const verifyToken = async (req, res, next) => {
  let decoded;
  try {
    const token = extractJwtFromHeaders(req);

    if (!token) {
      return handleResponse(res, 401, "Unauthorized, token missing");
    }

    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return handleResponse(res, 401, "Invalid or expired token");
  }

  req.user = decoded; // { id, role }

  // Admin panel role-based access. The main admin passes straight through; a staff admin
  // (Manager / Employee ...) may only reach the modules its role includes.
  if (decoded?.role === "admin") {
    try {
      const access = await resolveAdminAccessFromToken(decoded);
      if (!access.ok) {
        const message =
          access.reason === "missing"
            ? "Invalid or expired token"
            : "Your admin account is switched off. Please contact the main admin.";
        return handleResponse(res, access.reason === "missing" ? 401 : 403, message);
      }

      const decision = decideAdminAccess(access, req.method, req.originalUrl || req.url);
      if (!decision.allowed) {
        return handleResponse(
          res,
          403,
          ACCESS_DENIED_MESSAGES[decision.reason] || "Access denied",
        );
      }
      req.adminAccess = access;
    } catch (error) {
      return handleResponse(res, 500, "Unable to verify admin access");
    }
  }

  maybeRefreshToken(res, decoded);
  return next();
};

/* ===============================
   Optional Verify Token (for public routes that need user context)
================================ */
export const optionalVerifyToken = (req, res, next) => {
  try {
    const token = extractJwtFromHeaders(req);

    if (token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded; // { id, role }
      } catch (error) {
        // Token is invalid, but we don't block the request
        req.user = null;
      }
    }

    next();
  } catch (error) {
    // Don't block the request, just continue without user
    next();
  }
};

/* ===============================
   Role Based Access
================================ */
export const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return handleResponse(res, 403, "Access denied");
    }
    next();
  };
};

/* ===============================
   Ensure seller can access seller-only operational routes
================================ */
export const requireApprovedSeller = async (req, res, next) => {
  try {
    if (req.user?.role !== "seller") {
      return next();
    }

    const seller = await Seller.findById(req.user.id)
      .select("isVerified isActive applicationStatus rejectionReason")
      .lean();

    if (!seller) {
      return handleResponse(res, 401, "Seller account not found");
    }

    const applicationStatus =
      seller.applicationStatus || (seller.isVerified ? "approved" : "pending");
    const isApproved =
      seller.isVerified === true &&
      seller.isActive === true &&
      applicationStatus === "approved";

    if (!isApproved) {
      const message =
        applicationStatus === "rejected"
          ? "Seller application rejected. Please contact admin support."
          : "Seller account is pending admin approval.";

      return handleResponse(res, 403, message, {
        applicationStatus,
        isVerified: seller.isVerified === true,
        isActive: seller.isActive === true,
        rejectionReason: seller.rejectionReason || "",
      });
    }

    next();
  } catch (error) {
    return handleResponse(res, 500, "Unable to validate seller approval status");
  }
};

/* ===============================
   Ensure delivery partner is active (not deactivated or deleted)
================================ */
export const requireActiveDelivery = async (req, res, next) => {
  try {
    if (req.user?.role !== "delivery") {
      return next();
    }

    const rider = await Delivery.findById(req.user.id)
      .select("isActive isVerified")
      .lean();

    if (!rider) {
      return handleResponse(res, 401, "Delivery partner account not found");
    }

    if (rider.isActive === false) {
      return handleResponse(
        res,
        401,
        "Aapka account admin dwara deactivate kar diya gaya hai. Kripya admin se sampark karein."
      );
    }

    next();
  } catch (error) {
    return handleResponse(res, 500, "Unable to validate delivery partner status");
  }
};
