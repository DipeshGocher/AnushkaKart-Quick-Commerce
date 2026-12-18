import Delivery from "../../models/delivery.js";
import Order from "../../models/order.js";
import handleResponse from "../../utils/helper.js";
import getPagination from "../../utils/pagination.js";
import { clearRiderPresence } from "../../services/firebaseService.js";
import { getErrorStatus } from "../../utils/httpError.js";
import { getRiderDeletionBlockers, deletionRefusal } from "../../services/admin/riderDeletionService.js";
import { getRiderMoneyMap, getRiderIdsHoldingCash } from "../../services/admin/riderMoneyService.js";

export const getDeliveryPartners = async (req, res) => {
  try {
    const { status, verified, search, hasCash } = req.query;
    const query = {};

    if (status === "online") {
      query.isOnline = true;
    } else if (status === "available") {
      // online and allowed to work
      query.isOnline = true;
      query.isActive = { $ne: false };
    } else if (status === "offline") {
      // offline, but not blocked (a blocked rider is under "deactivated")
      query.isOnline = false;
      query.isActive = { $ne: false };
    } else if (status === "deactivated") {
      query.isActive = false;
    }

    const searchText = String(search || "").trim();
    if (searchText) {
      // typed text, never a pattern
      const escaped = searchText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = new RegExp(escaped, "i");
      query.$or = [{ name: pattern }, { phone: pattern }, { vehicleNumber: pattern }];
    }

    // only the riders who hold customer cash that they still have to hand over
    if (hasCash === "true") {
      query._id = { $in: await getRiderIdsHoldingCash() };
    }

    // "All Drivers" lists only approved partners. verified=false is the "Waiting for Review" page:
    // applications still pending (a rejected one is not waiting any more).
    if (verified === "false") {
      query.isVerified = false;
      query.applicationStatus = { $ne: "rejected" };
    } else {
      query.isVerified = true;
    }

    const { page, limit, skip } = getPagination(req, {
      defaultLimit: 25,
      maxLimit: 200,
    });

    const [deliveryPartners, total] = await Promise.all([
      Delivery.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Delivery.countDocuments(query),
    ]);

    const partnerIds = deliveryPartners.map((p) => p._id);

    // Calculate real total delivered orders per rider
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [totalDeliveriesAgg, todayDeliveriesAgg, activeOrdersAgg] = await Promise.all([
      Order.aggregate([
        { $match: { deliveryBoy: { $in: partnerIds }, status: "delivered" } },
        { $group: { _id: "$deliveryBoy", count: { $sum: 1 } } },
      ]),
      Order.aggregate([
        {
          $match: {
            deliveryBoy: { $in: partnerIds },
            status: "delivered",
            updatedAt: { $gte: startOfToday },
          },
        },
        { $group: { _id: "$deliveryBoy", count: { $sum: 1 } } },
      ]),
      Order.aggregate([
        {
          $match: {
            deliveryBoy: { $in: partnerIds },
            status: { $in: ["confirmed", "packed", "shipped", "out_for_delivery"] },
          },
        },
        { $group: { _id: "$deliveryBoy", count: { $sum: 1 } } },
      ]),
    ]);

    const totalDeliveriesMap = new Map(totalDeliveriesAgg.map((a) => [String(a._id), a.count]));
    const todayDeliveriesMap = new Map(todayDeliveriesAgg.map((a) => [String(a._id), a.count]));
    const activeOrdersMap = new Map(activeOrdersAgg.map((a) => [String(a._id), a.count]));

    const moneyMap = await getRiderMoneyMap(partnerIds);

    // The numbers at the top of the page: over ALL riders, whatever filter or search is on screen.
    const [countAll, countAvailable, countOffline, countDeactivated, cashHolders] = await Promise.all([
      Delivery.countDocuments({ isVerified: true }),
      Delivery.countDocuments({ isVerified: true, isOnline: true, isActive: { $ne: false } }),
      Delivery.countDocuments({ isVerified: true, isOnline: false, isActive: { $ne: false } }),
      Delivery.countDocuments({ isVerified: true, isActive: false }),
      getRiderIdsHoldingCash(),
    ]);

    const enrichedItems = deliveryPartners.map((p) => ({
      ...p,
      isActive: p.isActive !== false,
      money: moneyMap.get(String(p._id)),
      totalDeliveries: totalDeliveriesMap.get(String(p._id)) || 0,
      todayDeliveries: todayDeliveriesMap.get(String(p._id)) || 0,
      activeOrdersCount: activeOrdersMap.get(String(p._id)) || 0,
    }));

    return handleResponse(res, 200, "Delivery partners fetched successfully", {
      items: enrichedItems,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
      counts: {
        total: countAll,
        available: countAvailable,
        offline: countOffline,
        deactivated: countDeactivated,
        withCash: cashHolders.length,
      },
    });
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const updateDeliveryPartnerStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;

    const rider = await Delivery.findById(id);
    if (!rider) {
      return handleResponse(res, 404, "Rider not found");
    }

    rider.isActive = Boolean(isActive);
    if (!rider.isActive) {
      rider.isOnline = false;
      try {
        await clearRiderPresence(id);
      } catch (err) {}
    }

    await rider.save();

    return handleResponse(
      res,
      200,
      `Delivery partner ${rider.isActive ? "activated" : "deactivated"} successfully`,
      rider
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const deleteDeliveryPartner = async (req, res) => {
  try {
    const { id } = req.params;
    if (!(await Delivery.exists({ _id: id }))) {
      return handleResponse(res, 404, "Rider not found");
    }

    // A rider can only be removed while nothing depends on him (orders, wallet, payouts, cash).
    const blockers = await getRiderDeletionBlockers(id);
    if (!blockers.canDelete) {
      return handleResponse(res, 409, deletionRefusal(blockers), blockers);
    }

    await Delivery.findByIdAndDelete(id);
    try {
      await clearRiderPresence(id);
    } catch (err) {}

    return handleResponse(
      res,
      200,
      "Delivery partner completely removed from database"
    );
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const approveDeliveryPartner = async (req, res) => {
  try {
    const { id } = req.params;
    const rider = await Delivery.findByIdAndUpdate(
      id,
      { isVerified: true, isActive: true, applicationStatus: "approved", rejectionReason: "", reviewedAt: new Date() },
      { new: true },
    );

    if (!rider) {
      return handleResponse(res, 404, "Rider not found");
    }

    return handleResponse(res, 200, "Rider approved successfully", rider);
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};

export const rejectDeliveryPartner = async (req, res) => {
  try {
    const { id } = req.params;
    const rider = await Delivery.findById(id);
    if (!rider) {
      return handleResponse(res, 404, "Rider not found");
    }

    // Only a new application can be rejected. A partner who is already approved is blocked from the
    // Deactivate button instead (his orders, wallet and cash stay on record).
    if (rider.isVerified === true) {
      return handleResponse(res, 409, "This partner is already approved. Use Deactivate to stop him.");
    }

    // The record stays (marked rejected) so that the person sees "Admin has rejected your application" when
    // he tries to log in. Sending the form again makes it pending again.
    rider.applicationStatus = "rejected";
    rider.isVerified = false;
    rider.isOnline = false;
    rider.rejectionReason = String(req.body?.reason || "").trim().slice(0, 300);
    rider.reviewedAt = new Date();
    await rider.save();

    return handleResponse(res, 200, "Rider application rejected");
  } catch (error) {
    return handleResponse(res, getErrorStatus(error), error.message);
  }
};
