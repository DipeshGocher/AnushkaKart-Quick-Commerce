import express from "express";
import {
    bootstrapAdmin,
    signupAdmin,
    loginAdmin,
} from "../controller/adminAuthController.js";
import {
    getAdminProfile,
    updateAdminProfile,
    updateAdminPassword,
    getAdminStats,
    getDeliveryPartners,
    updateDeliveryPartnerStatus,
    deleteDeliveryPartner,
    approveDeliveryPartner,
    rejectDeliveryPartner,
    getAdminWalletData,
    getActiveSellers,
    getPendingSellers,
    approveSellerApplication,
    rejectSellerApplication,
    getSellerWithdrawals,
    getDeliveryWithdrawals,
    updateWithdrawalStatus,
    getSellerTransactions,
    getDeliveryCashBalances,
    getRiderCashDetails,
    settleRiderCash,
    rejectRiderCash,
    getCashSettlementHistory,
    getUsers,
    getUserById,
    updateUserStatus,
    sendUserNotification,
    getSellers,
    getSellerStoreBanners,
    updateSellerStoreBanners,
    getSellerLocations,
    getPlatformSettings,
    updatePlatformSettings
} from "../controller/adminController.js";
import {
    exportAdminFinanceStatementController,
    getAdminFinanceLedgerController,
    getAdminFinancePayoutsController,
    getAdminFinanceSummaryController,
    getDeliverySettingsController,
    processAdminFinancePayoutsController,
    updateDeliverySettingsController,
} from "../controller/adminFinanceController.js";
import {
    getSOSAlerts,
    acknowledgeSOSAlert,
    resolveSOSAlert,
} from "../controller/sosController.js";
import { verifyToken, allowRoles } from "../middleware/authMiddleware.js";
import {
    getMyAccess,
    listModules,
    listRoles,
    createRole,
    updateRole,
    deleteRole,
    listStaff,
    createStaff,
    updateStaff,
    deleteStaff,
} from "../controller/admin/staffController.js";
import {
    listPlatformLinks,
    createPlatformLink,
    updatePlatformLink,
    deletePlatformLink,
} from "../controller/admin/platformLinkController.js";
import {
    getCustomerWithdrawals,
    payCustomerWithdrawal,
    rejectCustomerWithdrawal,
} from "../controller/admin/customerWithdrawalController.js";
import {
    adminBootstrapRateLimiter,
    authRouteRateLimiter,
    createContentLengthGuard,
} from "../middleware/securityMiddlewares.js";

const router = express.Router();

const smallAdminPayload = createContentLengthGuard(
    parseInt(process.env.ADMIN_AUTH_MAX_PAYLOAD_BYTES || "20480", 10),
    "Admin auth payload too large",
);
router.post("/bootstrap", adminBootstrapRateLimiter, smallAdminPayload, bootstrapAdmin);
router.post("/signup", adminBootstrapRateLimiter, smallAdminPayload, signupAdmin);
router.post("/login", authRouteRateLimiter, smallAdminPayload, loginAdmin);

// Profile routes
router.get(
    "/profile",
    verifyToken,
    allowRoles("admin"),
    getAdminProfile
);

router.put(
    "/profile",
    verifyToken,
    allowRoles("admin"),
    updateAdminProfile
);

router.put(
    "/profile/password",
    verifyToken,
    allowRoles("admin"),
    updateAdminPassword
);

router.get(
    "/stats",
    verifyToken,
    allowRoles("admin"),
    getAdminStats
);
router.get(
    "/finance/summary",
    verifyToken,
    allowRoles("admin"),
    getAdminFinanceSummaryController,
);
router.get(
    "/finance/ledger",
    verifyToken,
    allowRoles("admin"),
    getAdminFinanceLedgerController,
);
router.get(
    "/finance/payouts",
    verifyToken,
    allowRoles("admin"),
    getAdminFinancePayoutsController,
);
router.post(
    "/finance/payouts/process",
    verifyToken,
    allowRoles("admin"),
    processAdminFinancePayoutsController,
);
router.get(
    "/finance/export-statement",
    verifyToken,
    allowRoles("admin"),
    exportAdminFinanceStatementController,
);
router.get(
    "/settings/platform",
    verifyToken,
    allowRoles("admin"),
    getPlatformSettings
);
router.get(
    "/settings/delivery",
    verifyToken,
    allowRoles("admin"),
    getDeliverySettingsController,
);
router.put(
    "/settings/delivery",
    verifyToken,
    allowRoles("admin"),
    updateDeliverySettingsController,
);
router.put(
    "/settings/platform",
    verifyToken,
    allowRoles("admin"),
    updatePlatformSettings
);
router.get("/users", verifyToken, allowRoles("admin"), getUsers);
router.get("/users/:id", verifyToken, allowRoles("admin"), getUserById);
router.patch("/users/:id/status", verifyToken, allowRoles("admin"), updateUserStatus);
router.post("/users/:id/notify", verifyToken, allowRoles("admin"), sendUserNotification);
router.get("/sellers", verifyToken, allowRoles("admin"), getSellers);
router.get("/sellers/:sellerId/banners", verifyToken, allowRoles("admin"), getSellerStoreBanners);
router.put("/sellers/:sellerId/banners", verifyToken, allowRoles("admin"), updateSellerStoreBanners);
router.get("/sellers/locations", verifyToken, allowRoles("admin"), getSellerLocations);
router.get("/sellers/active", verifyToken, allowRoles("admin"), getActiveSellers);
router.get(
    "/sellers/pending",
    verifyToken,
    allowRoles("admin"),
    getPendingSellers
);
router.patch(
    "/sellers/approve/:id",
    verifyToken,
    allowRoles("admin"),
    approveSellerApplication
);
router.delete(
    "/sellers/reject/:id",
    verifyToken,
    allowRoles("admin"),
    rejectSellerApplication
);

router.get(
    "/delivery-partners",
    verifyToken,
    allowRoles("admin"),
    getDeliveryPartners
);

router.patch(
    "/delivery-partners/approve/:id",
    verifyToken,
    allowRoles("admin"),
    approveDeliveryPartner
);

router.patch(
    "/delivery-partners/:id/status",
    verifyToken,
    allowRoles("admin"),
    updateDeliveryPartnerStatus
);

router.delete(
    "/delivery-partners/:id",
    verifyToken,
    allowRoles("admin"),
    deleteDeliveryPartner
);

router.delete(
    "/delivery-partners/reject/:id",
    verifyToken,
    allowRoles("admin"),
    rejectDeliveryPartner
);

router.get("/wallet-data", verifyToken, allowRoles("admin"), getAdminWalletData);


// Cash Collection Hub
router.get("/delivery-cash", verifyToken, allowRoles("admin"), getDeliveryCashBalances);
router.get("/rider-cash-details/:id", verifyToken, allowRoles("admin"), getRiderCashDetails);
router.post("/settle-cash", verifyToken, allowRoles("admin"), settleRiderCash);
router.post("/reject-cash-handover", verifyToken, allowRoles("admin"), rejectRiderCash);
router.get("/cash-history", verifyToken, allowRoles("admin"), getCashSettlementHistory);

// Seller Withdrawal Management
router.get("/seller-withdrawals", verifyToken, allowRoles("admin"), getSellerWithdrawals);
router.get("/delivery-withdrawals", verifyToken, allowRoles("admin"), getDeliveryWithdrawals);
router.get("/seller-transactions", verifyToken, allowRoles("admin"), getSellerTransactions);
router.put("/withdrawals/:id", verifyToken, allowRoles("admin"), updateWithdrawalStatus);

// Customer refund money (wallet) sent to the customer's bank / UPI
router.get("/customer-withdrawals", verifyToken, allowRoles("admin"), getCustomerWithdrawals);
router.put("/customer-withdrawals/:id/pay", verifyToken, allowRoles("admin"), payCustomerWithdrawal);
router.put("/customer-withdrawals/:id/reject", verifyToken, allowRoles("admin"), rejectCustomerWithdrawal);

// =======================
// SOS ALERTS
// =======================
router.get("/sos-alerts", verifyToken, allowRoles("admin"), getSOSAlerts);
router.put("/sos-alerts/:id/acknowledge", verifyToken, allowRoles("admin"), acknowledgeSOSAlert);
router.put("/sos-alerts/:id/resolve", verifyToken, allowRoles("admin"), resolveSOSAlert);

// =======================
// ROLES & STAFF (main admin only; verifyToken also refuses staff on /staff)
// =======================
router.get("/access", verifyToken, allowRoles("admin"), getMyAccess);
router.get("/staff/modules", verifyToken, allowRoles("admin"), listModules);
router.get("/staff/roles", verifyToken, allowRoles("admin"), listRoles);
router.post("/staff/roles", verifyToken, allowRoles("admin"), createRole);
router.put("/staff/roles/:id", verifyToken, allowRoles("admin"), updateRole);
router.delete("/staff/roles/:id", verifyToken, allowRoles("admin"), deleteRole);
router.get("/staff/members", verifyToken, allowRoles("admin"), listStaff);
router.post("/staff/members", verifyToken, allowRoles("admin"), createStaff);
router.put("/staff/members/:id", verifyToken, allowRoles("admin"), updateStaff);
router.delete("/staff/members/:id", verifyToken, allowRoles("admin"), deleteStaff);

// =======================
// PLATFORM LINKS (main admin only; the saved links shown on the Platforms Links page)
// =======================
router.get("/platform-links", verifyToken, allowRoles("admin"), listPlatformLinks);
router.post("/platform-links", verifyToken, allowRoles("admin"), createPlatformLink);
router.put("/platform-links/:id", verifyToken, allowRoles("admin"), updatePlatformLink);
router.delete("/platform-links/:id", verifyToken, allowRoles("admin"), deletePlatformLink);

// Protected admin route example
router.get(
    "/dashboard",
    verifyToken,
    allowRoles("admin"),
    (req, res) => {
        res.json({
            success: true,
            message: "Welcome to Admin Dashboard",
        });
    }
);

export default router;


// Disabled/placeholder routes removed
