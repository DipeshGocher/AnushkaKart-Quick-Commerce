import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { View, Text, Pressable, FlatList, Modal, ScrollView, ActivityIndicator, StyleSheet } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { useRouter, useFocusEffect } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowLeft, Search, SlidersHorizontal, ChevronRight, Check, Building2, Package, X, RotateCcw, ArrowRight, Star } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { getOrderStatusLabel, getLegacyStatusFromOrder } from "../utils/orderStatus";
import { headerChips, matchesHeader, ratableItems } from "../utils/orderListHelpers";
import { applyCloudinaryTransform } from "../utils/imageUtils";
import ReviewSubmissionModal from "./ReviewSubmissionModal";
import { colors, fonts } from "../theme";
import { subscribeLive } from "../live/live";
import SlideModal from "../components/SlideModal";

// Port of customer/pages/OrdersPage.jsx (phone layout): search, header-category chips, Filters sheet, Flipkart style rows,
// Rate & Review strip on delivered orders.
const TABS = [
  { id: "all", label: "All" },
  { id: "delivered", label: "Delivered" },
  { id: "returned", label: "Returned" },
  { id: "pending", label: "Pending" },
  { id: "cancelled", label: "Cancelled" },
];

const formatOrderDate = (dateString) => {
  if (!dateString) return "";
  const d = new Date(dateString);
  if (isNaN(d.getTime())) return "";
  const month = d.toLocaleDateString("en-US", { month: "short" });
  const day = String(d.getDate()).padStart(2, "0");
  return d.getFullYear() === new Date().getFullYear() ? `${month} ${day}` : `${month} ${day}, ${d.getFullYear()}`;
};

function RateStrip({ items, myReviews, onRate }) {
  if (!items.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {items.map((item) => {
        const review = myReviews[item.productId];
        const stars = review ? Number(review.rating) || 0 : 0;
        const name = item.name || item.product?.name || "";
        return (
          <View key={item.productId} style={styles.rateStrip}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rateTitle}>{review ? "Your rating" : "Rate & Review"}</Text>
              {(items.length > 1 || review?.status === "pending") && (
                <Text style={styles.rateSub} numberOfLines={1}>
                  {items.length > 1 ? name : ""}
                  {items.length > 1 && review?.status === "pending" ? " · " : ""}
                  {review?.status === "pending" ? "Pending approval" : ""}
                </Text>
              )}
            </View>
            <View style={{ flexDirection: "row", gap: 4 }}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Pressable key={n} disabled={Boolean(review)} onPress={() => onRate(item, n)} hitSlop={2} accessibilityLabel={`Rate ${n} star${n > 1 ? "s" : ""}`} style={{ padding: 2 }}>
                  <Star size={24} strokeWidth={1.6} color={n <= stars ? "#FBBF24" : colors.slate400} fill={n <= stars ? "#FBBF24" : "transparent"} />
                </Pressable>
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

export default function OrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTab, setSelectedTab] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [timeFilter, setTimeFilter] = useState("all");
  const [selectedHeader, setSelectedHeader] = useState("all");
  const [headerCategories, setHeaderCategories] = useState([]);
  const [myReviews, setMyReviews] = useState({});
  const [reviewTarget, setReviewTarget] = useState(null);

  const chips = useMemo(() => [{ id: "all", label: "All" }, ...headerChips(headerCategories)], [headerCategories]);

  useEffect(() => {
    if (selectedHeader !== "all" && !chips.some((c) => c.id === selectedHeader)) setSelectedHeader("all");
  }, [chips, selectedHeader]);

  useEffect(() => {
    let alive = true;
    customerApi
      .getCategories()
      .then((res) => alive && setHeaderCategories(res?.data?.results || res?.data?.result || []))
      .catch(() => {});
    customerApi
      .getMyReviews()
      .then((res) => {
        if (!alive) return;
        const map = {};
        (res?.data?.results || res?.data?.result || []).forEach((r) => {
          map[String(r.productId)] = r;
        });
        setMyReviews(map);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleReviewSubmitted = (productId, review) => {
    setMyReviews((prev) => ({ ...prev, [String(productId)]: { productId, rating: review?.rating, comment: review?.comment, status: "pending" } }));
  };

  const firstLoad = useRef(true);
  const fetchOrders = useCallback(async () => {
    try {
      const response = await customerApi.getMyOrdersForList();
      const payload = response?.data;
      const items = payload?.result?.items || payload?.results || [];
      setOrders(Array.isArray(items) ? items : []);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // load when the screen comes to the front (tabs keep screens mounted, so orders would go stale)
  useFocusEffect(
    useCallback(() => {
      if (firstLoad.current) firstLoad.current = false;
      fetchOrders();
      // while the screen is open: a seller or the admin changed an order
      return subscribeLive((topics) => topics.includes("activity") && fetchOrders());
    }, [fetchOrders]),
  );

  const filteredOrders = useMemo(() => {
    let list = orders;
    if (selectedHeader !== "all") list = list.filter((order) => matchesHeader(order, selectedHeader));
    if (selectedTab !== "all") {
      list = list.filter((order) => {
        const legacy = getLegacyStatusFromOrder(order);
        const rs = order?.returnStatus;
        const hasReturn = rs && rs !== "none";
        const isRefunded = rs === "refund_completed" || order.status === "refunded" || order.isRefunded;
        if (selectedTab === "delivered") return legacy === "delivered" && !hasReturn;
        if (selectedTab === "returned") return hasReturn || isRefunded || legacy === "returned";
        if (selectedTab === "pending") {
          return ["pending", "confirmed", "packed", "out_for_delivery", "created", "seller_pending", "seller_accepted", "delivery_search", "delivery_assigned", "pickup_ready"].includes(legacy) && !hasReturn;
        }
        if (selectedTab === "cancelled") return legacy === "cancelled";
        return true;
      });
    }
    if (timeFilter !== "all") {
      const currentYear = new Date().getFullYear();
      list = list.filter((order) => {
        const orderDate = new Date(order.createdAt);
        const orderYear = orderDate.getFullYear();
        if (timeFilter === "last30") {
          const t = new Date();
          t.setDate(t.getDate() - 30);
          return orderDate >= t;
        }
        if (timeFilter === "currentYear") return orderYear === currentYear;
        if (timeFilter === "prevYear") return orderYear === currentYear - 1;
        if (timeFilter === "older") return orderYear < currentYear - 1;
        return true;
      });
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((o) => (o.orderId && o.orderId.toLowerCase().includes(q)) || (o.items && o.items.some((i) => i.name && i.name.toLowerCase().includes(q))));
    }
    return list;
  }, [orders, selectedHeader, selectedTab, timeFilter, searchQuery]);

  const resetFilters = () => {
    setSelectedHeader("all");
    setSelectedTab("all");
    setSearchQuery("");
    setTimeFilter("all");
  };

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/profile"));

  const renderOrder = useCallback(
    ({ item: order }) => {
      const legacy = getLegacyStatusFromOrder(order);
      const firstItem = order.items?.[0] || {};
      const remainingCount = (order.items?.length || 1) - 1;
      const formattedDate = formatOrderDate(order.createdAt);
      const rs = order?.returnStatus;
      const isRefundCompleted = rs === "refund_completed" || order.status === "refunded" || order.isRefunded;
      const isReturned = rs && rs !== "none";
      const isOnline = order.paymentMode === "ONLINE" || order.paymentMode === "online" || order.payment?.method === "online";
      const isPaid = order.paymentStatus === "PAID" || order.paymentStatus === "completed" || order.payment?.status === "completed";
      const isCancelled = legacy === "cancelled" || order.status === "cancelled" || order.workflowStatus === "CANCELLED";
      const isAwaitingOnlinePayment = isOnline && !isPaid && !isCancelled;
      const isUpiQr = order.paymentMode === "UPI_QR" || order.payment?.method === "upi_qr";
      const isAwaitingUpiApproval = isUpiQr && !isPaid && !isCancelled && order.paymentStatus !== "REJECTED";
      const isUpiRejected = isUpiQr && !isCancelled && order.paymentStatus === "REJECTED";
      const rateItems = ratableItems(order);

      let statusTitle = `Delivered on ${formattedDate}`;
      let statusDesc = firstItem.name || "Order Item";
      if (isRefundCompleted) statusTitle = "Refund Completed";
      else if (isReturned) statusTitle = getOrderStatusLabel(order);
      else if (isCancelled) {
        statusTitle = `Cancelled on ${formattedDate}`;
        statusDesc = order.cancelReason || "Your order was cancelled as per your request";
      } else if (isAwaitingUpiApproval) {
        statusTitle = "Waiting for payment approval";
        statusDesc = "Your order will be placed once the payment is approved";
      } else if (isUpiRejected) {
        statusTitle = "Payment not verified";
        statusDesc = "Tap to enter the correct UTR";
      } else if (isAwaitingOnlinePayment) {
        statusTitle = "Payment Pending";
        statusDesc = `Complete payment of ₹${order.pricing?.total || order.total || 0} to confirm order`;
      } else if (legacy === "delivered") statusTitle = `Delivered on ${formattedDate}`;
      else if (legacy === "out_for_delivery") statusTitle = "Out for Delivery";
      else if (legacy === "confirmed" || legacy === "packed") statusTitle = `Confirmed on ${formattedDate}`;
      else statusTitle = `Placed on ${formattedDate}`;

      const amber = isAwaitingOnlinePayment || isAwaitingUpiApproval || isUpiRejected;

      return (
        <View style={styles.rowWrap}>
          <Pressable onPress={() => router.push(`/orders/${order.orderId || order._id}`)} style={({ pressed }) => [styles.row, pressed && { backgroundColor: "rgba(248,250,252,0.7)" }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View style={styles.thumb}>
                {firstItem.image ? (
                  <Image source={{ uri: applyCloudinaryTransform(firstItem.image, "f_auto,q_auto,w_200") }} style={{ width: "100%", height: "100%" }} contentFit="contain" />
                ) : (
                  <Package size={22} color={colors.slate400} />
                )}
              </View>
              <View style={{ flex: 1, minWidth: 0, paddingRight: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <Text style={[styles.statusTitle, amber && { color: "#B45309" }]}>{statusTitle}</Text>
                  {(isAwaitingOnlinePayment || isAwaitingUpiApproval) && (
                    <View style={styles.pendingBadge}>
                      <Text style={styles.pendingBadgeText}>PENDING</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.statusDesc} numberOfLines={1}>
                  {statusDesc}
                  {remainingCount > 0 && !isRefundCompleted && legacy !== "cancelled" ? ` + ${remainingCount} more` : ""}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {isAwaitingOnlinePayment && (
                  <View style={styles.payNow}>
                    <Text style={styles.payNowText}>Pay Now</Text>
                    <ArrowRight size={12} color="#fff" />
                  </View>
                )}
                <ChevronRight size={17} color={colors.slate800} strokeWidth={2.2} />
              </View>
            </View>

            {isRefundCompleted && (
              <View style={styles.refundStrip}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={styles.refundTick}>
                    <Check size={10} color="#059669" strokeWidth={3} />
                  </View>
                  <Text style={styles.refundText}>Refund of ₹{order.pricing?.total || order.refundAmount || 0}</Text>
                </View>
                <Building2 size={15} color={colors.slate600} />
              </View>
            )}
          </Pressable>
          {rateItems.length > 0 && (
            <View style={{ paddingHorizontal: 16, paddingBottom: 14 }}>
              <RateStrip items={rateItems} myReviews={myReviews} onRate={(it, rating) => setReviewTarget({ item: it, rating })} />
            </View>
          )}
        </View>
      );
    },
    [router, myReviews],
  );

  const Empty = () => (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Package size={30} color={colors.slate400} />
      </View>
      <Text style={styles.emptyTitle}>{failed ? "Could not load orders" : searchQuery ? "No matching orders found" : "No orders found"}</Text>
      <Text style={styles.emptyText}>
        {failed
          ? "Check your internet and try again."
          : searchQuery
            ? "Try searching with a different product name or order ID."
            : selectedHeader !== "all"
              ? `You do not have any ${chips.find((c) => c.id === selectedHeader)?.label || "category"} orders.`
              : selectedTab !== "all"
                ? `You do not have any ${selectedTab} orders.`
                : "Start exploring products and place your first order."}
      </Text>
      {failed ? (
        <Pressable onPress={fetchOrders} style={styles.emptyBtn}>
          <Text style={styles.emptyBtnText}>Try again</Text>
        </Pressable>
      ) : selectedTab !== "all" || selectedHeader !== "all" || timeFilter !== "all" || searchQuery ? (
        <Pressable onPress={resetFilters} style={[styles.emptyBtn, { flexDirection: "row", gap: 6 }]}>
          <RotateCcw size={13} color="#fff" />
          <Text style={styles.emptyBtnText}>Show All Orders</Text>
        </Pressable>
      ) : (
        <Pressable onPress={() => router.replace("/")} style={styles.emptyBtn}>
          <Text style={styles.emptyBtnText}>Start Shopping</Text>
        </Pressable>
      )}
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.root, { paddingTop: insets.top, alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator size="large" color={colors.slate500} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={8} accessibilityLabel="Go back" style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", marginLeft: -6 }}>
          <ArrowLeft size={22} color={colors.slate900} strokeWidth={2.2} />
        </Pressable>
        <Text style={styles.headerTitle}>My Orders</Text>
      </View>

      <View style={styles.searchRow}>
        <View style={{ flex: 1, justifyContent: "center" }}>
          <Search size={17} color={colors.slate400} style={{ position: "absolute", left: 14, zIndex: 1 }} />
          <TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Search your order..." placeholderTextColor={colors.slate400} style={styles.searchInput} returnKeyType="search" />
          {searchQuery ? (
            <Pressable onPress={() => setSearchQuery("")} hitSlop={8} style={{ position: "absolute", right: 10 }} accessibilityLabel="Clear search">
              <X size={15} color={colors.slate400} />
            </Pressable>
          ) : null}
        </View>
        <Pressable onPress={() => setFilterOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 4 }}>
          <SlidersHorizontal size={15} color={colors.slate700} strokeWidth={2} />
          <Text style={{ fontFamily: fonts.medium, fontSize: 13.5, color: colors.slate800 }}>Filters</Text>
        </Pressable>
      </View>

      <View style={styles.chipsWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
          {chips.map((tab) => {
            const on = selectedHeader === tab.id;
            return (
              <Pressable key={tab.id} onPress={() => setSelectedHeader(tab.id)} style={[styles.chip, on && { backgroundColor: "#000", borderColor: "#000" }]}>
                <Text style={[styles.chipText, on && { color: "#fff" }]}>{tab.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={filteredOrders}
        keyExtractor={(o) => String(o._id || o.orderId)}
        renderItem={renderOrder}
        ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.slate100 }} />}
        ListEmptyComponent={Empty}
        contentContainerStyle={{ paddingBottom: 96 }}
        initialNumToRender={8}
        windowSize={7}
        removeClippedSubviews
        keyboardShouldPersistTaps="handled"
      />

      {reviewTarget && (
        <ReviewSubmissionModal
          key={`${reviewTarget.item.productId}-${reviewTarget.rating}`}
          isOpen
          onClose={() => setReviewTarget(null)}
          product={reviewTarget.item}
          initialRating={reviewTarget.rating}
          onReviewSubmitted={handleReviewSubmitted}
        />
      )}

      <SlideModal dim="rgba(0,0,0,0.4)" visible={filterOpen} transparent statusBarTranslucent onRequestClose={() => setFilterOpen(false)}>
        <View style={styles.sheetBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setFilterOpen(false)} />
          <View style={[styles.sheet, { paddingBottom: insets.bottom + 20 }]}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>Filters</Text>
              <Pressable onPress={() => setFilterOpen(false)} style={styles.sheetClose} accessibilityLabel="Close">
                <X size={16} color={colors.slate600} />
              </Pressable>
            </View>

            <Text style={styles.sheetLabel}>ORDER STATUS</Text>
            <View style={styles.grid}>
              {TABS.map((tab) => (
                <Pressable key={tab.id} onPress={() => setSelectedTab(tab.id)} style={[styles.opt, selectedTab === tab.id && styles.optOn]}>
                  <Text style={[styles.optText, selectedTab === tab.id && { color: "#fff" }]}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.sheetLabel, { marginTop: 16 }]}>ORDER TIME</Text>
            <View style={styles.grid}>
              {[
                { id: "all", label: "Any Time" },
                { id: "last30", label: "Last 30 Days" },
                { id: "currentYear", label: `${new Date().getFullYear()}` },
                { id: "prevYear", label: `${new Date().getFullYear() - 1}` },
                { id: "older", label: "Older" },
              ].map((t) => (
                <Pressable key={t.id} onPress={() => setTimeFilter(t.id)} style={[styles.opt, timeFilter === t.id && styles.optOn]}>
                  <Text style={[styles.optText, timeFilter === t.id && { color: "#fff" }]}>{t.label}</Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.sheetActions}>
              <Pressable
                onPress={() => {
                  resetFilters();
                  setFilterOpen(false);
                }}
                style={[styles.actionBtn, { borderWidth: 1, borderColor: colors.slate300 }]}
              >
                <Text style={[styles.actionText, { color: colors.slate700 }]}>Clear All</Text>
              </Pressable>
              <Pressable onPress={() => setFilterOpen(false)} style={[styles.actionBtn, { backgroundColor: "#000" }]}>
                <Text style={[styles.actionText, { color: "#fff" }]}>Apply Filters</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </SlideModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
  headerTitle: { fontFamily: fonts.bold, fontSize: 18, color: colors.slate900 },
  searchRow: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: 12 },
  searchInput: { paddingLeft: 40, paddingRight: 32, paddingVertical: 8, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "rgba(226,232,240,0.9)", fontSize: 14, fontFamily: fonts.medium, color: colors.slate900 },
  chipsWrap: { borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
  chip: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 8, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate300 },
  chipText: { fontFamily: fonts.medium, fontSize: 13, color: colors.slate800 },
  rowWrap: { backgroundColor: "#fff" },
  row: { paddingHorizontal: 16, paddingVertical: 14, backgroundColor: "#fff" },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: "#F0F0F0", alignItems: "center", justifyContent: "center", overflow: "hidden", padding: 4 },
  statusTitle: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.slate900, lineHeight: 18 },
  statusDesc: { fontFamily: fonts.regular, fontSize: 12.5, color: "#707070", marginTop: 4 },
  pendingBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A" },
  pendingBadgeText: { fontFamily: fonts.bold, fontSize: 9, color: "#B45309", letterSpacing: 0.8 },
  payNow: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: "#000" },
  payNowText: { fontFamily: fonts.bold, fontSize: 11, color: "#fff" },
  refundStrip: { marginTop: 10, backgroundColor: "#F9F9F9", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  refundTick: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: "#059669", alignItems: "center", justifyContent: "center" },
  refundText: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.slate800 },
  rateStrip: { backgroundColor: "#F9F9F9", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  rateTitle: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.slate800 },
  rateSub: { fontFamily: fonts.regular, fontSize: 10.5, color: colors.slate500 },
  empty: { alignItems: "center", justifyContent: "center", paddingVertical: 80, paddingHorizontal: 16 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate900, marginBottom: 4 },
  emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, textAlign: "center", maxWidth: 280, marginBottom: 20 },
  emptyBtn: { paddingHorizontal: 24, paddingVertical: 10, borderRadius: 12, backgroundColor: "#000", flexDirection: "row", alignItems: "center", justifyContent: "center" },
  emptyBtnText: { fontFamily: fonts.bold, fontSize: 12, color: "#fff" },
  sheetBackdrop: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20 },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100, marginBottom: 16 },
  sheetTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate900 },
  sheetClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  sheetLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500, letterSpacing: 1, marginBottom: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  opt: { width: "48%", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.slate200, backgroundColor: "#fff" },
  optOn: { backgroundColor: "#000", borderColor: "#000" },
  optText: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate700 },
  sheetActions: { flexDirection: "row", gap: 12, paddingTop: 16, marginTop: 16, borderTopWidth: 1, borderTopColor: colors.slate100 },
  actionBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  actionText: { fontFamily: fonts.bold, fontSize: 12 },
});
