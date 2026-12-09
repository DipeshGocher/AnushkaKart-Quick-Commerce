import Product from "../models/product.js";
import StockHistory from "../models/stockHistory.js";
import handleResponse from "../utils/helper.js";
import { emitNotificationEvent } from "../modules/notifications/notification.emitter.js";
import { NOTIFICATION_EVENTS } from "../modules/notifications/notification.constants.js";
import {
    createLowStockAlertCandidate,
    isLowStockAlertsEnabled,
} from "../services/lowStockAlertService.js";
import { getErrorStatus } from "../utils/httpError.js";
import { buildKey, invalidate } from "../services/cacheService.js";

/* ===============================
   ADJUST STOCK MANUALLY
================================ */
export const adjustStock = async (req, res) => {
    try {
        const { productId, type, quantity, note, variantId, variantSku } = req.body;
        const userId = req.user.id;
        const role = String(req.user?.role || "").toLowerCase();

        const baseQuery = { _id: productId, sellerId: userId };
        const product = await Product.findOne(baseQuery);
        if (!product) {
            return handleResponse(res, 404, "Product not found or unauthorized");
        }

        const rawQty = Number(quantity);
        const qtyChange = Math.abs(rawQty);
        if (isNaN(qtyChange) || qtyChange <= 0) {
            return handleResponse(res, 400, "Please enter a valid positive quantity");
        }

        const isAddition = type === 'Restock' || type === 'Addition';
        const delta = isAddition ? qtyChange : -qtyChange;
        const previousStock = Number(product.stock || 0);

        // A product with variants keeps its stock PER VARIANT (the master stock is the sum of them),
        // so the seller must say which variant is being changed.
        const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
        let variant = null;
        if (hasVariants) {
            const wantedId = String(variantId || "").trim();
            const wantedSku = String(variantSku || "").trim();
            variant = product.variants.find((v) =>
                (wantedId && String(v._id) === wantedId) || (wantedSku && String(v.sku || "").trim() === wantedSku),
            );
            if (!variant) {
                return handleResponse(res, 400, "Please choose which variant to change the stock of");
            }
        }

        const currentStock = variant ? Number(variant.stock || 0) : previousStock;
        if (!isAddition && qtyChange > currentStock) {
            return handleResponse(
                res,
                400,
                `Cannot remove more stock than currently available (${currentStock} units${variant ? ` of ${variant.name}` : ""})`,
            );
        }

        let updatedProduct;
        if (variant) {
            // one atomic write: the variant changes and the master stock is re-added up from the variants
            updatedProduct = await Product.findOneAndUpdate(
                {
                    ...baseQuery,
                    variants: {
                        $elemMatch: { _id: variant._id, ...(isAddition ? {} : { stock: { $gte: qtyChange } }) },
                    },
                },
                [
                    // change the chosen variant, then set the master stock = sum of ALL variants.
                    // (Old Adjust Stock only moved the master, so some products have a master that
                    // does not match their variants; this heals it and can never go below zero.)
                    {
                        $set: {
                            variants: {
                                $map: {
                                    input: "$variants",
                                    as: "v",
                                    in: {
                                        $cond: [
                                            { $eq: ["$$v._id", variant._id] },
                                            { $mergeObjects: ["$$v", { stock: { $add: [{ $ifNull: ["$$v.stock", 0] }, delta] } }] },
                                            "$$v",
                                        ],
                                    },
                                },
                            },
                        },
                    },
                    { $set: { stock: { $sum: "$variants.stock" } } },
                ],
                { new: true },
            );
            if (!updatedProduct) {
                return handleResponse(res, 409, "Stock changed in the meantime. Please refresh and try again.");
            }
        } else {
            const finalStock = previousStock + delta;
            if (finalStock < 0) {
                return handleResponse(res, 400, `Cannot remove more stock than currently available (${previousStock} units)`);
            }
            product.stock = finalStock;
            await product.save();
            updatedProduct = product;
        }
        const finalStock = Number(updatedProduct.stock || 0);
        const newVariantStock = variant
            ? Number(updatedProduct.variants.find((v) => String(v._id) === String(variant._id))?.stock || 0)
            : finalStock;

        // the product page / seller list are cached: drop them so the new stock shows at once
        try {
            await invalidate(buildKey("catalog", "product", String(productId)));
            await invalidate(buildKey("catalog", "productList", "*"));
        } catch { /* cache is best-effort */ }

        // History entry
        const variantNote = variant ? `[${variant.name}] ` : "";
        const historyEntry = new StockHistory({
            product: productId,
            seller: userId,
            type: isAddition ? 'Restock' : 'Correction',
            quantity: delta,
            note: `${variantNote}${note || `Manual ${isAddition ? 'Restock' : 'Remove'} adjustment`}`,
            ...(variant ? { variantSku: variant.sku || "", variantName: variant.name || "" } : {}),
        });
        await historyEntry.save();

        if (
            !isAddition &&
            qtyChange > 0 &&
            await isLowStockAlertsEnabled()
        ) {
            const lowStockAlert = createLowStockAlertCandidate({
                product: updatedProduct,
                previousStock,
                currentStock: finalStock,
            });
            if (lowStockAlert) {
                emitNotificationEvent(NOTIFICATION_EVENTS.LOW_STOCK_ALERT, lowStockAlert);
            }
        }

        return handleResponse(res, 200, "Stock adjusted successfully", {
            newStock: finalStock,
            newVariantStock,
            historyEntry
        });

    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};

/* ===============================
   GET STOCK HISTORY LOG
================================ */
export const getStockHistory = async (req, res) => {
    try {
        const userId = req.user.id;
        const role = req.user.role;

        const query = { seller: userId };

        const history = await StockHistory.find(query)
            .sort({ createdAt: -1 })
            .populate("product", "name sku mainImage");

        return handleResponse(res, 200, "Stock history fetched", history.map(item => ({
            id: item._id,
            productName: item.product?.name || "Deleted Product",
            sku: item.product?.sku || "N/A",
            type: item.type,
            quantity: item.quantity > 0 ? `+${item.quantity}` : `${item.quantity}`,
            date: item.createdAt.toISOString().split('T')[0],
            time: item.createdAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            note: item.note,
            variant: item.variantName || ""
        })));

    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};
