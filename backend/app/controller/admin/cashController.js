import handleResponse from "../../utils/helper.js";
import getPagination from "../../utils/pagination.js";
import {
  getCashSettlementHistoryData,
  getDeliveryCashBalancesData,
  getRiderCashDetailsData,
  rejectRiderCashHandover,
  settleRiderCashEntry,
} from "../../services/admin/cashService.js";
import { getErrorStatus } from "../../utils/httpError.js";

export const getDeliveryCashBalances = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 200,
    });

    const data = await getDeliveryCashBalancesData({ page, limit, skip });
    return handleResponse(res, 200, "Cash balances fetched", data);
  } catch (error) {
    console.error("Aggregation Error:", error);
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const settleRiderCash = async (req, res) => {
  try {
    const { riderId, amount, method, notes } = req.body;
    const settlement = await settleRiderCashEntry({
      riderId,
      amount,
      method,
      notes,
      actorId: req.user?.id,
    });

    if (!settlement) {
      return handleResponse(res, 404, "Rider not found");
    }

    return handleResponse(res, 201, "Cash settled successfully", settlement);
  } catch (error) {
    const statusCode = error.statusCode || (error.message === "Missing riderId or invalid amount" ? 400 : 500);
    return handleResponse(res, statusCode, error.message);
  }
};

export const rejectRiderCash = async (req, res) => {
  try {
    const { riderId, reason } = req.body || {};
    const slip = await rejectRiderCashHandover({ riderId, reason, actorId: req.user?.id });
    return handleResponse(res, 200, "Cash handover rejected", slip);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const getRiderCashDetails = async (req, res) => {
  try {
    const { id: riderId } = req.params;
    const formatted = await getRiderCashDetailsData(riderId);
    return handleResponse(res, 200, "Rider cash details fetched", formatted);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const getCashSettlementHistory = async (req, res) => {
  try {
    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 200,
    });

    const data = await getCashSettlementHistoryData({ page, limit, skip });
    return handleResponse(res, 200, "Settlement history fetched", data);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};
