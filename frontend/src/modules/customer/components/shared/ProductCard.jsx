import React from "react";
import { useNavigate } from "react-router-dom";
import { Heart, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { useWishlist } from "../../context/WishlistContext";
import { useCart } from "../../context/CartContext";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "@/core/utils/imageUtils";
import { motion, AnimatePresence } from "framer-motion";
import { useProductDetail } from "../../context/ProductDetailContext";
import ParticleBurst from "./ParticleBurst";
import { useAuth } from "@core/context/AuthContext";
import { useToast } from "@shared/components/ui/Toast";
import { useDeliveryEligibility } from "../../hooks/useDeliveryEligibility";
import { getProductPriceInfo } from "@/core/utils/productUrl";
import { cardVariantLabel, cardVariantSummary, shortList } from "@shared/utils/variantMatrix";

const formatPrice = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value);

const formatReviewCount = (count, id) => {
  const num = Number(count);
  if (Number.isFinite(num) && num > 0) {
    return num.toLocaleString("en-IN");
  }
  // Deterministic realistic review count based on product ID
  let hash = 0;
  const str = String(id || "product");
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  const fallbackNum = Math.abs(hash % 45000) + 1200;
  return fallbackNum.toLocaleString("en-IN");
};

/**
 * Flipkart-style Product Card
 * - Grey image container (#F0F0F0, aspect-ratio 0.88, 12px rounded)
 * - Bottom-left rating badge: Rating Star (ReviewCount)
 * - Brand + Product Title (#707070 / #333333)
 * - Selling Price + Original MRP Price
 * - Blue Bank Offer text
 *
 * layout="row": one product per row - the picture on the left, the details on the right (Flipkart list style).
 * Used for the Products page and the search results; the default grid card is unchanged.
 */
const ProductCard = ({ product, className, priority = false, layout = "grid" }) => {
  const isRow = layout === "row";
  const { isAuthenticated } = useAuth();
  const { toggleWishlist: toggleWishlistGlobal, isInWishlist } = useWishlist();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const { openProduct } = useProductDetail();
  const [showHeartPopup, setShowHeartPopup] = React.useState(false);
  const { badge: deliveryBadge } = useDeliveryEligibility(product);

  const productId = product?.id || product?._id;
  const isWishlisted = isInWishlist(productId);

  const totalStock = React.useMemo(() => {
    if (Array.isArray(product?.variants) && product.variants.length > 0) {
      return product.variants.reduce((acc, v) => acc + (typeof v.stock === 'number' ? v.stock : 0), 0);
    }
    return Math.max(0, Number(product?.stock ?? 0));
  }, [product]);

  const isSoldOut = totalStock <= 0;
  const isRefurbished = product?.conditionType === "refurbished";
  const isLowStock = totalStock > 0 && totalStock <= 2;

  const { currentPrice, originalPrice, hasDiscount, discountPercent } = getProductPriceInfo(product);
  // one variant name under the title (the variant the price below belongs to)
  const variantText = cardVariantLabel(product);
  // the list rows tell everything the product comes in: all variants and all colours
  const summary = React.useMemo(() => (isRow ? cardVariantSummary(product) : { variants: [], colors: [] }), [isRow, product]);

  const ratingVal =
    Number(product?.rating) > 0 ? Number(product.rating).toFixed(1) : "4.1";
  const reviewCount = formatReviewCount(
    product?.ratingsCount || product?.reviewsCount || product?.ratingCount,
    productId
  );

  const rawImg =
    product?.mainImage ||
    product?.variants?.[0]?.images?.[0] ||
    product?.image ||
    "";

  // the title often starts with the brand already ("Samsung Galaxy S24"): do not show the brand twice
  const rawBrandName = product?.brand ? String(product.brand).trim() : "";
  const brandName =
    rawBrandName && String(product?.name || "").trim().toLowerCase().startsWith(rawBrandName.toLowerCase()) ? "" : rawBrandName;

  const handleProductClick = React.useCallback(
    (e) => {
      if (product) {
        e?.preventDefault?.();
        e?.stopPropagation?.();
        openProduct(product);
      }
    },
    [openProduct, product]
  );

  const toggleWishlist = React.useCallback(
    (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (!isAuthenticated) {
        navigate("/login", { state: { from: window.location.pathname } });
        return;
      }

      if (!isWishlisted) {
        setShowHeartPopup(true);
        setTimeout(() => setShowHeartPopup(false), 1000);
      }

      toggleWishlistGlobal(product);
    },
    [isAuthenticated, navigate, isWishlisted, toggleWishlistGlobal, product]
  );

  return (
    <div
      onClick={handleProductClick}
      data-testid={isRow ? "product-row" : undefined}
      className={cn(
        "group relative bg-white cursor-pointer select-none transition-all duration-200 active:scale-[0.99]",
        isRow ? "flex flex-row items-start gap-3 py-3 border-b border-slate-100" : "flex flex-col justify-start",
        className
      )}
      style={{
        contentVisibility: "auto",
        containIntrinsicSize: isRow ? "auto 150px" : "auto 300px",
      }}
    >
      {/* ── 1. PRODUCT IMAGE CONTAINER (#F0F0F0, aspect-ratio: 0.88, rounded: 12px) ── */}
      <div
        className={cn(
          "product-image-wrapper relative rounded-[12px] bg-[#F0F0F0] flex items-center justify-center overflow-hidden",
          isRow ? "w-[128px] shrink-0" : "w-full"
        )}
        style={{ aspectRatio: isRow ? "0.9" : "0.88" }}
      >
        {/* Out of Zone Delivery Badge (Top-Left) */}
        {deliveryBadge && deliveryBadge.type === "unserviceable" ? (
          <div
            className="absolute top-2 left-2 z-20 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shadow-xs flex items-center gap-1 bg-red-500 text-white shadow-red-600/20"
          >
            <span>{deliveryBadge.label || "❌ Out of Zone"}</span>
          </div>
        ) : isSoldOut ? (
          <div className="absolute top-2 left-2 z-20 px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shadow-xs flex items-center gap-1 bg-slate-700/90 text-white shadow-slate-800/20">
            <span>Sold Out</span>
          </div>
        ) : isLowStock ? (
          <div className="absolute top-2 left-2 z-20 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shadow-xs flex items-center gap-1 bg-amber-500 text-white shadow-amber-600/20">
            <span>Only {totalStock} left</span>
          </div>
        ) : null}

        {/* Sold Out Darkened Tint */}
        {isSoldOut && (
          <div className="absolute inset-0 bg-white/40 pointer-events-none z-10" />
        )}

        {/* Wishlist Heart Button */}
        <button
          type="button"
          onClick={toggleWishlist}
          className="absolute top-2 right-2 z-20 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white/90 backdrop-blur-xs flex items-center justify-center shadow-xs hover:bg-white active:scale-90 transition-all border-0"
          title="Wishlist"
        >
          <ParticleBurst isActive={showHeartPopup} />
          <motion.div
            whileTap={{ scale: 0.8 }}
            animate={isWishlisted ? { scale: [1, 1.3, 1] } : {}}
            transition={{ type: "spring", stiffness: 400, damping: 10 }}
            className="relative z-10"
          >
            <Heart
              size={15}
              className={cn(
                isWishlisted ? "text-red-500 fill-red-500" : "text-slate-500"
              )}
            />
          </motion.div>
        </button>

        <AnimatePresence>
          {showHeartPopup && (
            <motion.div
              initial={{ scale: 0.5, opacity: 1, y: 0 }}
              animate={{ scale: 2.2, opacity: 0, y: -45 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.8, ease: "easeOut" }}
              className="absolute top-2 right-2 z-50 pointer-events-none text-red-500"
            >
              <Heart size={18} fill="currentColor" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Product Image (Centered, object-fit: contain, padding: 8px) */}
        {rawImg ? (
          <img
            src={applyCloudinaryTransform(rawImg, IMAGE_PRESETS.PRODUCT_THUMB)}
            alt={product?.name || "Product"}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.classList.add("opacity-40");
            }}
            className={cn("w-full h-full object-contain p-2 transition-transform duration-300 group-hover:scale-105", isRefurbished && "pb-8")}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-300">
            <span className="text-xs">No image</span>
          </div>
        )}

        {isRefurbished ? (
          /* Refurbished: no rating. A black label, full width, at the bottom of the picture (the picture is lifted so nothing is cut) */
          <div
            data-testid="refurbished-tag"
            className="absolute inset-x-0 bottom-0 z-10 bg-black py-1.5 text-center text-[10px] sm:text-[11px] font-black uppercase leading-none tracking-wider text-white select-none"
          >
            Refurbished
          </div>
        ) : isRow ? null : (
          /* Floating Rating Badge at Bottom-Left */
          <div className="absolute bottom-2 left-2 z-10 bg-white rounded-[8px] px-2 py-1 flex items-center gap-1 shadow-xs select-none">
            <span className="text-[11px] sm:text-[12px] font-semibold text-[#333333] leading-none">
              {ratingVal}
            </span>
            <Star size={10} className="fill-[#008F5A] text-[#008F5A]" />
            <span className="text-[10px] sm:text-[11px] font-normal text-[#707070] leading-none">
              ({reviewCount})
            </span>
          </div>
        )}
      </div>

      {/* the details: under the picture (grid) or on the right of it (row) */}
      <div className={isRow ? "flex-1 min-w-0" : "contents"}>
      {/* ── 2. PRODUCT TITLE: one line (grid) or two lines (row), then "..." ── */}
      <h3
        data-testid="card-title"
        title={`${brandName ? brandName + " " : ""}${product?.name || ""}`}
        className={cn(
          "px-0.5 text-[14px] sm:text-[15px] font-normal sm:font-medium text-[#707070] leading-snug tracking-tight",
          isRow ? "mt-0.5 line-clamp-2 whitespace-normal break-words" : "mt-2.5 truncate"
        )}
      >
        {brandName && (
          <span className="font-bold text-[#333333] mr-1">{brandName}</span>
        )}
        {product?.name}
      </h3>

      {/* one variant name (e.g. 128 GB + 6 GB) */}
      {isRow && summary.variants.length > 0 ? (
        <p data-testid="card-variants" className="mt-0.5 px-0.5 text-[12px] text-[#707070] leading-tight line-clamp-2">
          <span className="font-semibold text-[#333333]">Variants: </span>
          {shortList(summary.variants, 4)}
        </p>
      ) : (
        variantText && (
          <p data-testid="card-variant" className="mt-0.5 px-0.5 text-[12px] text-[#707070] truncate leading-tight">
            {variantText}
          </p>
        )
      )}
      {isRow && summary.colors.length > 0 && (
        <p data-testid="card-colors" className="mt-0.5 px-0.5 text-[12px] text-[#707070] leading-tight line-clamp-2">
          <span className="font-semibold text-[#333333]">{summary.colors.length > 1 ? "Colors" : "Color"}: </span>
          {shortList(summary.colors, 5)}
        </p>
      )}

      {/* rating + number of reviews (row layout: next to the details, not on the picture) */}
      {isRow && !isRefurbished && (
        <div data-testid="row-rating" className="mt-1.5 px-0.5 inline-flex items-center gap-1 rounded-[6px] bg-[#F5F5F5] px-1.5 py-0.5 select-none">
          <span className="text-[11px] font-semibold text-[#333333] leading-none">{ratingVal}</span>
          <Star size={10} className="fill-[#008F5A] text-[#008F5A]" />
          <span className="text-[10px] font-normal text-[#707070] leading-none">({reviewCount})</span>
        </div>
      )}

      {/* ── 3. PRICE: green discount first, then the cut MRP, then the price ── */}
      <div className="mt-1.5 px-0.5 flex items-baseline gap-1.5 flex-wrap leading-none">
        {hasDiscount && discountPercent > 0 && (
          <span data-testid="card-discount" className="text-[13px] font-bold text-[#008F5A]">
            ↓{discountPercent}%
          </span>
        )}
        {hasDiscount && (
          <span data-testid="card-mrp" className="text-[12px] text-[#777777] line-through font-normal">
            {formatPrice(originalPrice).replace("₹", "")}
          </span>
        )}
        <span data-testid="card-price" className="text-[15px] sm:text-[16px] font-bold text-[#333333]">
          {formatPrice(currentPrice)}
        </span>
      </div>

      {/* Stock Urgency / Sold Out Text */}
      {isLowStock && (
        <p className="mt-1 px-0.5 text-[11px] font-bold text-amber-600 leading-tight">
          Hurry, only {totalStock} left in stock!
        </p>
      )}
      {isSoldOut && (
        <p className="mt-1 px-0.5 text-[11px] font-bold text-rose-600 leading-tight">
          Sold Out
        </p>
      )}
      </div>
    </div>
  );
};

export default React.memo(ProductCard);
