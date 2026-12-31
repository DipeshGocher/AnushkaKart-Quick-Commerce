import handleResponse from "../../utils/helper.js";
import getPagination from "../../utils/pagination.js";
import {
  getAdminWalletOverview,
  getDeliveryWithdrawalsData,
  getSellerTransactionsData,
  getSellerWithdrawalsData,
  updateWithdrawalStatusById,
} from "../../services/admin/walletAdminService.js";
import { getErrorStatus } from "../../utils/httpError.js";
import { emitNotificationEvent } from "../../modules/notifications/notification.emitter.js";
import { NOTIFICATION_EVENTS } from "../../modules/notifications/notification.constants.js";

export const getAdminWalletData = async (req, res) => {
  try {
    console.log('[WalletService] Fetching admin wallet data for ID:', req.user?.id);
    const { page, limit } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 100,
    });

    const data = await getAdminWalletOverview({ page, limit });
    console.log('[WalletService] Successfully fetched wallet data');
    return handleResponse(res, 200, "Admin wallet data fetched", data);
  } catch (error) {
    console.error('[WalletService] FATAL ERROR:', error);
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};


export const getSellerWithdrawals = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 200,
    });

    const data = await getSellerWithdrawalsData({
      page,
      limit,
      skip,
      status: req.query.status,
    });
    return handleResponse(res, 200, "Seller withdrawals fetched", data);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const getSellerTransactions = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 200,
    });

    const data = await getSellerTransactionsData({
      page,
      limit,
      skip,
      status: req.query.status,
      type: req.query.type,
      search: req.query.search,
    });
    return handleResponse(res, 200, "Seller transactions fetched", data);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const getDeliveryWithdrawals = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 200,
    });

    const data = await getDeliveryWithdrawalsData({
      page,
      limit,
      skip,
      status: req.query.status,
    });
    return handleResponse(res, 200, "Delivery withdrawals fetched", data);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const updateWithdrawalStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, reason } = req.body;
    const transaction = await updateWithdrawalStatusById({ id, status, reason });

    if (!transaction) {
      return handleResponse(res, 404, "Transaction not found");
    }

    // the seller / rider is told on their phone that it was paid or refused
    if (status === "Settled" || status === "Failed") {
      const userModel = transaction.userModel || "Seller";
      emitNotificationEvent(status === "Settled" ? NOTIFICATION_EVENTS.PARTNER_WITHDRAWAL_PAID : NOTIFICATION_EVENTS.PARTNER_WITHDRAWAL_REJECTED, {
        partnerId: transaction.user?._id || transaction.user,
        userModel,
        messageId: String(transaction._id),
        data: {
          amount: Math.abs(transaction.amount || 0),
          reason: reason || "",
          link: userModel === "Delivery" ? "/delivery/profile/withdrawals" : "/seller/withdrawals",
        },
      });
    }

    return handleResponse(res, 200, `Withdrawal ${status} successfully`);
  } catch (error) {
    const statusCode = error.statusCode || (error.message === "Invalid status" ? 400 : 500);
    return handleResponse(res, statusCode, error.message);
  }
};


