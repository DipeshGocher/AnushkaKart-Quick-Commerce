import mongoose from "mongoose";
import User from "../../models/customer.js";
import Order from "../../models/order.js";
import Wallet from "../../models/wallet.js";

// What a customer has really spent: orders that were not cancelled and not refunded in full. (A cancelled order
// used to be added to "Total spend" as well.) The amount is everything the customer paid for the order,
// including the part paid from the refund wallet.
const SPEND_STAGE = {
  $addFields: {
    validOrders: {
      $filter: {
        input: "$userOrders",
        as: "o",
        cond: {
          $and: [
            { $ne: ["$$o.status", "cancelled"] },
            { $ne: ["$$o.orderStatus", "cancelled"] },
            { $ne: ["$$o.returnStatus", "refund_completed"] },
          ],
        },
      },
    },
    cancelledOrderList: {
      $filter: {
        input: "$userOrders",
        as: "o",
        cond: { $or: [{ $eq: ["$$o.status", "cancelled"] }, { $eq: ["$$o.orderStatus", "cancelled"] }] },
      },
    },
  },
};
const SPEND_FIELDS = {
  totalOrders: { $size: "$userOrders" }, // every order the customer placed
  spentOrders: { $size: "$validOrders" }, // the ones that count as spend
  cancelledOrders: { $size: "$cancelledOrderList" },
  totalSpent: {
    $sum: {
      $map: {
        input: "$validOrders",
        as: "o",
        in: {
          $add: [
            { $ifNull: ["$$o.paymentBreakdown.grandTotal", { $ifNull: ["$$o.pricing.total", 0] }] },
            { $ifNull: ["$$o.paymentBreakdown.walletAmount", 0] },
          ],
        },
      },
    },
  },
};

export async function getUsersData({ page, limit, skip }) {
  const pipeline = [
    { $match: { role: "user" } },
    {
      $lookup: {
        from: "orders",
        localField: "_id",
        foreignField: "customer",
        as: "userOrders",
      },
    },
    SPEND_STAGE,
    {
      $project: {
        id: { $toString: "$_id" },
        name: { $ifNull: ["$name", "Unnamed Customer"] },
        email: 1,
        phone: 1,
        joinedDate: "$createdAt",
        status: {
          $cond: [{ $eq: ["$isActive", false] }, "inactive", "active"],
        },
        ...SPEND_FIELDS,
        lastOrderDate: { $max: "$userOrders.createdAt" },
        avatar: {
          $concat: [
            "https://api.dicebear.com/7.x/avataaars/svg?seed=",
            { $ifNull: ["$name", "Customer"] },
          ],
        },
      },
    },
    { $sort: { totalOrders: -1 } },
  ];

  const [result] = await User.aggregate([
    ...pipeline,
    {
      $facet: {
        totalCount: [{ $count: "count" }],
        items: [{ $skip: skip }, { $limit: limit }],
      },
    },
  ]);

  const total = result?.totalCount?.[0]?.count ?? 0;
  const items = result?.items ?? [];

  return {
    items,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit) || 1,
  };
}

export async function getUserByIdData(id) {
  const user = await User.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
        role: "user",
      },
    },
    {
      $lookup: {
        from: "orders",
        localField: "_id",
        foreignField: "customer",
        as: "userOrders",
      },
    },
    SPEND_STAGE,
    {
      $project: {
        id: { $toString: "$_id" },
        name: { $ifNull: ["$name", "Unnamed Customer"] },
        email: 1,
        phone: 1,
        joinedDate: "$createdAt",
        status: {
          $cond: [{ $eq: ["$isActive", false] }, "inactive", "active"],
        },
        ...SPEND_FIELDS,
        lastOrderDate: { $max: "$userOrders.createdAt" },
        avatar: {
          $concat: [
            "https://api.dicebear.com/7.x/avataaars/svg?seed=",
            { $ifNull: ["$name", "Customer"] },
          ],
        },
        addresses: { $ifNull: ["$addresses", []] },
      },
    },
  ]);

  if (!user || user.length === 0) {
    return null;
  }

  const recentOrders = await Order.find({ customer: id })
    .sort({ createdAt: -1 })
    .limit(10)
    .populate("items.product", "name mainImage");

  const selectedUser = user[0];
  const wallet = await Wallet.findOne({ ownerType: "CUSTOMER", ownerId: selectedUser._id }).lean();
  selectedUser.walletBalance = Number(wallet?.availableBalance ?? 0);
  const addresses = Array.isArray(selectedUser.addresses)
    ? selectedUser.addresses
    : [];

  return {
    ...selectedUser,
    addresses,
    recentOrders: recentOrders.map((order) => ({
      id: order.orderId,
      _id: order._id,
      itemsCount: order.items.length,
      amount: order.pricing.total,
      date: order.createdAt,
      status: order.status,
    })),
  };
}
