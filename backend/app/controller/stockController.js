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
import { enqueueProductIndex } from "../services/searchSyncService.js";
import { matrixSummary } from "../utils/variantMatrix.js";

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

/* ===============================
   CHANGE PRICES (actual price + selling price), per variant
   Only prices are touched here - never stock.
================================ */
const isBlank = (v) => v === undefined || v === null || String(v).trim() === "";
const roundMoney = (n) => Math.round(Number(n) * 100) / 100;

// price = actual price (MRP), salePrice = selling price. Empty selling price (or same as MRP) = no discount.
function checkPricePair(label, rawPrice, rawSale) {
    const who = label ? `${label}: ` : "";
    const price = isBlank(rawPrice) ? NaN : roundMoney(rawPrice);
    if (!(Number.isFinite(price) && price > 0)) return { error: `${who}Actual price must be more than ₹0.` };
    const sale = isBlank(rawSale) ? 0 : roundMoney(rawSale);
    if (!Number.isFinite(sale) || sale < 0) return { error: `${who}Selling price must be 0 or more.` };
    if (sale > price) {
        return { error: `${who}Selling price cannot be more than the actual price (₹${price.toLocaleString("en-IN")}).` };
    }
    return { price, salePrice: sale > 0 && sale < price ? sale : 0 };
}

export const updatePrices = async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;
        const product = await Product.findOne({ _id: id, sellerId: userId });
        if (!product) {
            return handleResponse(res, 404, "Product not found or unauthorized");
        }

        const hasVariants = Array.isArray(product.variants) && product.variants.length > 0;
        const set = {};
        const arrayFilters = [];
        let resultVariants;

        if (hasVariants) {
            const list = Array.isArray(req.body?.variants) ? req.body.variants : [];
            if (list.length === 0) {
                return handleResponse(res, 400, "Please send the price of the variants");
            }
            const plain = product.variants.map((v) => ({
                _id: v._id, sku: v.sku, name: v.name, price: v.price, salePrice: v.salePrice, stock: v.stock,
            }));
            const seen = new Set();
            for (let i = 0; i < list.length; i += 1) {
                const row = list[i] || {};
                const wantedId = String(row.variantId || row._id || "").trim();
                const wantedSku = String(row.variantSku || row.sku || "").trim();
                const target = plain.find((v) =>
                    (wantedId && String(v._id) === wantedId) || (wantedSku && String(v.sku || "").trim() === wantedSku),
                );
                if (!target) return handleResponse(res, 400, "One of the variants was not found. Please refresh and try again.");
                if (seen.has(String(target._id))) return handleResponse(res, 400, `${target.name} is sent twice`);
                seen.add(String(target._id));
                const checked = checkPricePair(target.name, row.price, row.salePrice);
                if (checked.error) return handleResponse(res, 400, checked.error);
                target.price = checked.price;
                target.salePrice = checked.salePrice;
                set[`variants.$[v${i}].price`] = checked.price;
                set[`variants.$[v${i}].salePrice`] = checked.salePrice;
                arrayFilters.push({ [`v${i}._id`]: target._id });
            }
            // the price shown on cards = cheapest variant (same rule as when the product is saved)
            if (Array.isArray(product.variantOptions) && product.variantOptions.length > 0) {
                const summary = matrixSummary(plain);
                set.price = summary.price;
                set.salePrice = summary.salePrice;
            }
            resultVariants = plain.map((v) => ({ _id: v._id, price: v.price, salePrice: v.salePrice }));
        } else {
            const checked = checkPricePair("", req.body?.price, req.body?.salePrice);
            if (checked.error) return handleResponse(res, 400, checked.error);
            set.price = checked.price;
            set.salePrice = checked.salePrice;
        }

        await Product.updateOne(
            { _id: id, sellerId: userId },
            { $set: set },
            arrayFilters.length ? { arrayFilters } : {},
        );

        // every page must show the new price at once: drop cached copies and refresh search
        try {
            await invalidate(buildKey("catalog", "product", String(id)));
            await invalidate(buildKey("catalog", "productList", "*"));
            await invalidate(buildKey("catalog", "categories", "*"));
            await enqueueProductIndex(String(id));
        } catch { /* cache / search are best-effort */ }

        const fresh = await Product.findById(id).select("price salePrice variants._id variants.price variants.salePrice").lean();
        return handleResponse(res, 200, "Price updated successfully", {
            price: fresh.price,
            salePrice: fresh.salePrice || 0,
            variants: (fresh.variants || []).map((v) => ({ _id: v._id, price: v.price, salePrice: v.salePrice || 0 })),
        });
    } catch (error) {
        return handleResponse(res, getErrorStatus(error), error.message);
    }
};
