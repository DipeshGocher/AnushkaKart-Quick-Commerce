import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import * as Clipboard from "../native/clipboard";
import {
  Banknote,
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  Inbox,
  MapPin,
  Package,
  Phone,
  Printer,
  Truck,
  Archive,
} from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import Page from "../components/Page";
import { DateField, Pagination, SearchBox, Tabs, todayIso } from "../components/extras";
import { Button, Dialog, SelectField, Sheet, VariantBadge } from "../components/ui";
import { onOrderStatusUpdate } from "../realtime/orderSocket";
import { usePanel } from "../panel/PanelContext";
import { colors, fonts, radius } from "../theme";
import { subscribeLive } from "../live/live";
import { getLegacyStatusFromOrder, getStageLabel, getStatusOptions } from "../utils/orderStatus";
import { buildSellerOrderBreakdown, formatRupees } from "../utils/sellerOrderBreakdown";
import { getCourierBookingView } from "../utils/courierBooking";
import { parcelWarningText } from "../utils/parcel";
import { shareCsv } from "../utils/shareFile";
import { toast } from "../utils/toast";

const TABS = ["All", "Pending", "Confirmed", "Packed", "Out for Delivery", "Delivered", "Cancelled"];
const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "amount-desc", label: "Amount: High-Low" },
  { value: "amount-asc", label: "Amount: Low-High" },
];
const PAGE_SIZE = 20;

const statusVariant = (status) => {
  switch (String(status || "").toLowerCase()) {
    case "pending":
      return "warning";
    case "confirmed":
      return "info";
    case "packed":
      return "primary";
    case "delivered":
      return "success";
    case "cancelled":
      return "error";
    default:
      return "secondary";
  }
};
const statusChip = (status) =>
  status === "pending"
    ? { bg: "#FEF3C7", fg: "#B45309" }
    : status === "confirmed"
      ? { bg: "#EEEEFF", fg: "#4F4FDD" }
      : status === "packed"
        ? { bg: "#E0E7FF", fg: "#4338CA" }
        : { bg: "#F1F5F9", fg: "#334155" };

/** The payment line shown to the seller, from the order's real payment mode and status. */
const describePayment = (order) => {
  const mode = String(order?.paymentMode || "").toUpperCase();
  const status = String(order?.paymentStatus || "").toUpperCase();
  const legacy = String(order?.payment?.method || "").toLowerCase();
  if (mode === "COD" || (!mode && (legacy === "cash" || legacy === "cod"))) {
    return status === "CASH_COLLECTED" ? "Cash on Delivery · cash collected" : "Cash on Delivery";
  }
  if (mode === "UPI_QR") {
    if (status === "PAID") return "UPI QR · payment verified";
    if (status === "REJECTED") return "UPI QR · payment rejected";
    return "UPI QR · awaiting verification";
  }
  if (status === "PAID" || order?.payment?.status === "completed") return "Online Paid";
  if (status === "REFUNDED") return "Online · refunded";
  return "Online payment pending";
};

const fmtDate = (v) => (v ? new Date(v).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const fmtTime = (v) => (v ? new Date(v).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "");

const FulfillBadge = ({ type, long }) =>
  type === "SHIPROCKET" ? (
    <View style={[s.fb, { backgroundColor: "#F0F9FF", borderColor: "#BAE6FD" }]}>
      <Text style={[s.fbText, { color: "#0369A1" }]}>📦 {long ? "Shiprocket Courier" : "Shiprocket"}</Text>
    </View>
  ) : (
    <View style={[s.fb, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
      <Text style={[s.fbText, { color: "#047857" }]}>⚡ {long ? "Local Express" : "Express"}</Text>
    </View>
  );

export default function Orders() {
  const { orders: ordersFromContext } = usePanel();
  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({ totalOrders: 0, sellerEarning: 0, pending: 0, confirmed: 0, delivered: 0 });
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [selected, setSelected] = useState(null);
  const [quickView, setQuickView] = useState(false);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [fetchingLabel, setFetchingLabel] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusFor, setStatusFor] = useState(null); // order whose status list is open
  const [confirmPack, setConfirmPack] = useState(null); // { order, status } waiting for "Pack anyway?"
  const [updating, setUpdating] = useState(false);
  const mounted = useRef(false);
  const params = useRef({});
  params.current = { page, activeTab, startDate, endDate, sortBy };

  const fetchOrders = useCallback(async (showLoader = false, silent = false) => {
    const p = params.current;
    try {
      if (showLoader) setLoading(true);
      const query = { page: p.page, limit: PAGE_SIZE };
      if (p.activeTab && p.activeTab !== "All") query.status = p.activeTab === "Out for Delivery" ? "out_for_delivery" : p.activeTab.toLowerCase();
      if (p.startDate) query.startDate = p.startDate;
      if (p.endDate) query.endDate = p.endDate;
      if (p.sortBy) query.sort = p.sortBy;
      const response = await sellerApi.getOrders(query);
      const payload = response.data.result || {};
      const raw = Array.isArray(payload.items) ? payload.items : response.data.results || [];
      const formatted = (raw || []).map((order) => ({
        id: order.orderId,
        _id: order._id,
        customer: { name: order.customer?.name || "Unknown", phone: order.customer?.phone || "", avatar: (order.customer?.name || "U").charAt(0) },
        parcelIssues: Array.isArray(order.parcelIssues) ? order.parcelIssues : [],
        items: (order.items || []).map((item) => ({ name: item.name, variantName: item.variantName, price: item.price, qty: item.quantity, image: item.image })),
        total: order.pricing?.total || 0,
        pricing: order.pricing || {},
        status: getLegacyStatusFromOrder(order),
        fulfillmentType: order.fulfillmentType || "LOCAL",
        workflowStatus: order.workflowStatus,
        workflowVersion: order.workflowVersion,
        rawCreatedAt: order.createdAt ? new Date(order.createdAt).getTime() : 0,
        date: fmtDate(order.createdAt),
        time: fmtTime(order.createdAt),
        address: order.address ? [order.address.address, order.address.city, order.address.state, order.address.pincode].map((x) => String(x || "").trim()).filter(Boolean).join(", ") : "",
        location: order.address?.location || null,
        payment: describePayment(order),
        shiprocket: order.shiprocket || null,
        deliveryEstimate: order.deliveryEstimate || null,
        rawOrder: order,
      }));
      setOrders(formatted);
      setSummary({
        totalOrders: Number(payload.summary?.totalOrders || payload.total || formatted.length || 0),
        sellerEarning: Number(payload.summary?.sellerEarning || 0),
        pending: Number(payload.summary?.pending || 0),
        confirmed: Number(payload.summary?.confirmed || 0),
        delivered: Number(payload.summary?.delivered || 0),
      });
      setTotal(typeof payload.total === "number" ? payload.total : formatted.length);
    } catch {
      if (!silent) toast.error("Failed to fetch orders");
    } finally {
      if (showLoader) setLoading(false);
    }
  }, []);

  // first load shows the loader once; later changes (page, tab, dates, sort) refresh quietly
  useEffect(() => {
    fetchOrders(true).finally(() => {
      mounted.current = true;
    });
  }, [fetchOrders]);
  useEffect(() => {
    if (mounted.current) fetchOrders(false);
  }, [page, activeTab, startDate, endDate, sortBy, fetchOrders]);
  // a new order arrived (global list changed): refresh quietly
  const newestId = ordersFromContext?.[0]?.orderId;
  const orderCount = ordersFromContext?.length;
  useEffect(() => {
    if (mounted.current) fetchOrders(false, true);
  }, [orderCount, newestId, fetchOrders]);
  // timeouts are processed by a worker without a socket event: reconcile every 15 s, and on status socket events
  useEffect(() => {
    const t = setInterval(() => mounted.current && fetchOrders(false, true), 15000);
    const off = onOrderStatusUpdate(() => mounted.current && fetchOrders(false, true));
    const offLive = subscribeLive((topics) => mounted.current && topics.includes("activity") && fetchOrders(false, true));
    return () => {
      clearInterval(t);
      off();
      offLive();
    };
  }, [fetchOrders]);

  const filtered = useMemo(() => {
    const q = searchTerm.toLowerCase();
    const statusToMatch = activeTab === "Out for Delivery" ? "out_for_delivery" : activeTab.toLowerCase();
    return orders
      .filter((o) => {
        const matchesSearch = !q || o.id.toLowerCase().includes(q) || o.customer.name.toLowerCase().includes(q);
        const matchesTab = activeTab === "All" || o.status.toLowerCase() === statusToMatch;
        return matchesSearch && matchesTab;
      })
      .sort((a, b) => {
        if (sortBy === "newest") return (b.rawCreatedAt || 0) - (a.rawCreatedAt || 0);
        if (sortBy === "oldest") return (a.rawCreatedAt || 0) - (b.rawCreatedAt || 0);
        if (sortBy === "amount-desc") return Number(b.total || 0) - Number(a.total || 0);
        if (sortBy === "amount-asc") return Number(a.total || 0) - Number(b.total || 0);
        return 0;
      });
  }, [orders, searchTerm, activeTab, sortBy]);

  const stats = [
    { label: "Total Orders", value: summary.totalOrders, icon: Archive, fg: colors.brand600, bg: colors.brand50 },
    { label: "Pending", value: summary.pending, icon: Clock, fg: "#D97706", bg: "#FFFBEB" },
    { label: "Confirmed", value: summary.confirmed, icon: Check, fg: colors.brand600, bg: colors.brand50 },
    { label: "Delivered", value: summary.delivered, icon: Check, fg: colors.brand600, bg: colors.brand50 },
  ];

  // ---- status change (no double submit; the server decides what is allowed)
  const applyStatus = async (order, newStatus) => {
    if (updating) return;
    setUpdating(true);
    try {
      const res = await sellerApi.updateOrderStatus(order.id, { status: newStatus.toLowerCase() });
      const updated = res?.data?.result;
      const automation = updated?.fulfillmentType === "SHIPROCKET" && newStatus.toLowerCase() === "packed" ? updated?.shiprocket?.automation : null;
      if (automation?.state === "COMPLETE") toast.success("Packed. Shipment, AWB, pickup and label are ready - print the label and stick it on the parcel.");
      else if (automation?.state) toast.info(`Packed, but the courier booking is not finished (${automation.lastError || automation.state}). It retries automatically; you can also press Retry on the order.`);
      else toast.success(`Order status updated to ${newStatus}`);
      fetchOrders(false, true);
      setSelected((cur) => (cur && cur.id === order.id ? { ...cur, status: newStatus, ...(updated?.shiprocket ? { shiprocket: updated.shiprocket } : {}) } : cur));
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to update status"));
    } finally {
      setUpdating(false);
    }
  };

  const handleStatusUpdate = (order, newStatus) => {
    // courier orders: a missing weight / box size can bring a weight penalty cut from the payout
    if (order.fulfillmentType === "SHIPROCKET" && newStatus.toLowerCase() === "packed" && order.parcelIssues?.length) {
      setConfirmPack({ order, status: newStatus });
      return;
    }
    applyStatus(order, newStatus);
  };

  const exportOrders = async () => {
    if (!filtered.length) {
      toast.info("No orders to export");
      return;
    }
    const esc = (v) => {
      const str = String(v ?? "").replace(/"/g, '""');
      return /[",\n\r]/.test(str) ? `"${str}"` : str;
    };
    const headers = ["Order ID", "Customer", "Phone", "Date", "Time", "Total (₹)", "Status", "Address", "Payment"];
    const rows = filtered.map((o) => [o.id, o.customer?.name ?? "", o.customer?.phone ?? "", o.date, o.time, o.total, o.status, o.address ?? "", o.payment ?? ""]);
    const csv = [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
    try {
      await shareCsv(`orders-export-${new Date().toISOString().slice(0, 10)}.csv`, csv);
      toast.success(`Exported ${filtered.length} order(s) as CSV`);
    } catch {
      toast.error("Could not export the orders");
    }
  };

  const copyAwb = async (awb) => {
    if (!awb) return;
    await Clipboard.setStringAsync(awb);
    setCopied(true);
    toast.success("AWB Code copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  };

  const processShiprocket = async (orderId) => {
    if (processing) return;
    setProcessing(true);
    try {
      // one call re-runs every courier step that is still missing (shipment, AWB, pickup, label)
      const res = await sellerApi.fulfillShiprocketOrder(orderId);
      if (res.data?.success) {
        const result = res.data.result || {};
        const reason = result.errors?.awb || result.errors?.pickup || result.errors?.label;
        const msg = result.complete || !reason ? res.data.message || "Courier booking updated" : `Courier booking is not finished: ${reason}`;
        if (result.complete) toast.success(msg);
        else toast.info(msg);
        const shipment = result.shipment || null;
        setSelected((cur) => (cur && cur.id === orderId ? { ...cur, shiprocket: shipment || cur.shiprocket } : cur));
        fetchOrders(false, true);
      }
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to process with Shiprocket"));
    } finally {
      setProcessing(false);
    }
  };

  const downloadLabel = async (orderId) => {
    if (fetchingLabel) return;
    setFetchingLabel(true);
    try {
      const res = await sellerApi.getShiprocketLabel(orderId);
      const labelUrl = res.data?.result?.labelUrl || res.data?.result?.data?.label_url;
      if (res.data?.success && labelUrl) {
        toast.success("Opening shipping label");
        Linking.openURL(labelUrl).catch(() => toast.error("Could not open the label"));
      } else {
        toast.error("Label URL not available yet");
      }
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to generate label"));
    } finally {
      setFetchingLabel(false);
    }
  };

  const clearFilters = () => {
    setActiveTab("All");
    setSearchTerm("");
  };

  const totalPages = Math.ceil((total || filtered.length) / PAGE_SIZE) || 1;

  return (
    <Page
      title="Order Management"
      subtitle="Process and track your customer orders with ease."
      right={
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable onPress={exportOrders} style={s.headBtn} accessibilityLabel="Export all">
            <Printer size={16} color={colors.slate600} />
          </Pressable>
          <Pressable onPress={() => setQuickView(true)} style={[s.headBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]} accessibilityLabel="Quick view">
            <Eye size={16} color={colors.white} />
          </Pressable>
        </View>
      }
    >
      {loading ? (
        <View style={s.loadBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={s.loadText}>Fetching Active Orders...</Text>
        </View>
      ) : (
        <>
          <View style={s.statGrid}>
            {stats.map((st) => (
              <View key={st.label} style={s.statCard}>
                <View style={[s.statIcon, { backgroundColor: st.bg }]}>
                  <st.icon size={20} color={st.fg} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.statLabel} numberOfLines={1}>{st.label}</Text>
                  <Text style={s.statValue}>{st.value}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={s.panel}>
            <Tabs
              tabs={TABS}
              active={activeTab}
              onChange={(t) => {
                setActiveTab(t);
                setPage(1);
              }}
            />
            <View style={s.tools}>
              <SearchBox value={searchTerm} onChangeText={setSearchTerm} placeholder="Search by Order ID or Customer Name..." />
              <SelectField
                label="Sort orders"
                value={sortBy}
                options={SORTS}
                onChange={(v) => {
                  setSortBy(v);
                  setPage(1);
                }}
              />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <DateField
                  value={startDate}
                  max={todayIso()}
                  placeholder="From date"
                  onChange={(v) => {
                    if (endDate && v > endDate) return toast.error("Start date cannot be after end date");
                    setPage(1);
                    setStartDate(v);
                  }}
                />
                <Text style={s.to}>to</Text>
                <DateField
                  value={endDate}
                  min={startDate || undefined}
                  max={todayIso()}
                  disabled={!startDate}
                  placeholder="To date"
                  onChange={(v) => {
                    if (startDate && v < startDate) return toast.error("End date cannot be before start date");
                    setPage(1);
                    setEndDate(v);
                  }}
                />
              </View>
              <Text
                onPress={() => {
                  setStartDate("");
                  setEndDate("");
                  setPage(1);
                }}
                style={s.clear}
              >
                Clear dates
              </Text>
            </View>

            <View style={{ padding: 12, gap: 12 }}>
              {filtered.length === 0 ? (
                <View style={s.empty}>
                  <View style={s.emptyIcon}>
                    <Inbox size={28} color={colors.slate300} />
                  </View>
                  <Text style={s.emptyTitle}>No orders found</Text>
                  <Text style={s.emptyText}>Adjust filters or search.</Text>
                  <Button title="CLEAR FILTERS" variant="outline" small onPress={clearFilters} style={{ marginTop: 14 }} />
                </View>
              ) : (
                filtered.map((order) => {
                  const options = getStatusOptions(order.rawOrder || order, "seller");
                  const chip = statusChip(order.status);
                  return (
                    <View key={order.id} style={s.order}>
                      <View style={{ flexDirection: "row", gap: 12 }}>
                        <Pressable style={{ flex: 1 }} onPress={() => setSelected(order)}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <Text style={s.oid}>#{order.id}</Text>
                            <FulfillBadge type={order.fulfillmentType} />
                          </View>
                          <View style={s.dateRow}>
                            <Calendar size={12} color={colors.slate600} />
                            <Text style={s.dateTxt}>{order.date} • {order.time}</Text>
                          </View>
                          <View style={s.custRow}>
                            <View style={s.avatar}>
                              <Text style={s.avatarText}>{order.customer.avatar}</Text>
                            </View>
                            <Text style={s.custName} numberOfLines={1}>{order.customer.name}</Text>
                          </View>
                          <Text style={s.amount}>₹{Number(order.total).toLocaleString("en-IN")}</Text>
                        </Pressable>
                        <View style={{ alignItems: "flex-end", gap: 8 }}>
                          <VariantBadge variant={statusVariant(order.status)} label={getStageLabel(order.rawOrder || order)} textStyle={{ fontFamily: fonts.black, textTransform: "uppercase" }} />
                          {options.length > 1 ? (
                            <Pressable onPress={() => setStatusFor(order)} style={[s.statusBtn, { backgroundColor: chip.bg }]} accessibilityRole="button">
                              <Text style={[s.statusBtnText, { color: chip.fg }]} numberOfLines={1}>{options.find((o) => o.value === order.status)?.label || order.status}</Text>
                              <ChevronDown size={12} color={chip.fg} />
                            </Pressable>
                          ) : null}
                          <Pressable onPress={() => setSelected(order)} style={{ padding: 8 }} accessibilityLabel="View details">
                            <Eye size={18} color={colors.slate600} />
                          </Pressable>
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>

          <Pagination page={page} totalPages={totalPages} total={total || filtered.length} onPageChange={setPage} loading={loading} />
        </>
      )}

      {/* status list for one order */}
      <Sheet visible={!!statusFor} onClose={() => setStatusFor(null)} title="Change order status">
        <View style={{ paddingBottom: 12 }}>
          {statusFor
            ? getStatusOptions(statusFor.rawOrder || statusFor, "seller").map((opt) => {
                const on = opt.value === statusFor.status;
                return (
                  <Pressable
                    key={opt.value}
                    style={[s.opt, on && { backgroundColor: colors.brand50 }]}
                    onPress={() => {
                      const order = statusFor;
                      setStatusFor(null);
                      if (!on) handleStatusUpdate(order, opt.value);
                    }}
                  >
                    <Text style={[s.optText, on && { color: colors.primaryDark, fontFamily: fonts.semibold }]}>{opt.label}</Text>
                    {on ? <Check size={16} color={colors.primary} /> : null}
                  </Pressable>
                );
              })
            : null}
        </View>
      </Sheet>

      <Dialog
        visible={!!confirmPack}
        title="Pack anyway?"
        message={confirmPack ? parcelWarningText(confirmPack.order.parcelIssues) : ""}
        onClose={() => setConfirmPack(null)}
        actions={
          <>
            <Button title="No" variant="soft" style={{ flex: 1 }} onPress={() => setConfirmPack(null)} />
            <Button
              title="Pack anyway"
              style={{ flex: 1 }}
              onPress={() => {
                const c = confirmPack;
                setConfirmPack(null);
                applyStatus(c.order, c.status);
              }}
            />
          </>
        }
      />

      {/* Quick view */}
      <Sheet visible={quickView} onClose={() => setQuickView(false)} title="Quick Snapshot">
        <View style={{ padding: 16, paddingTop: 0, gap: 14 }}>
          <View style={s.qHead}>
            <View style={s.qIcon}>
              <BarChart3 size={18} color={colors.white} />
            </View>
            <Text style={s.qSub}>Today's Performance</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View style={s.qCard}>
              <Text style={s.qLabel}>Your Earnings</Text>
              <Text style={s.qValue}>₹{summary.sellerEarning.toLocaleString("en-IN")}</Text>
              <Text style={s.qNote}>Delivered orders, after commission</Text>
            </View>
            <View style={s.qCard}>
              <Text style={s.qLabel}>Avg. Earning / Order</Text>
              <Text style={s.qValue}>₹{summary.delivered > 0 ? (summary.sellerEarning / summary.delivered).toFixed(0) : "0"}</Text>
            </View>
          </View>
          <Button
            title="VIEW ALL PENDING ORDERS"
            onPress={() => {
              setQuickView(false);
              setActiveTab("Pending");
              setPage(1);
            }}
          />
        </View>
      </Sheet>

      {/* Order details */}
      <Sheet visible={!!selected} onClose={() => setSelected(null)} title="Order Details">
        {selected ? (
          <ScrollView style={{ maxHeight: 640 }} contentContainerStyle={{ padding: 16, paddingTop: 4, gap: 14 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <VariantBadge variant={statusVariant(selected.status)} label={selected.status} textStyle={{ fontFamily: fonts.black, textTransform: "uppercase" }} />
              <Text style={s.hash}>#{selected.id}</Text>
              <FulfillBadge type={selected.fulfillmentType} long />
            </View>
            {selected.date ? (
              <View style={s.dateRow}>
                <Calendar size={14} color={colors.slate500} />
                <Text style={s.dateTxt}>{selected.date}</Text>
                {selected.time ? (
                  <>
                    <Text style={{ color: colors.slate300 }}>•</Text>
                    <Clock size={14} color={colors.slate500} />
                    <Text style={s.dateTxt}>{selected.time}</Text>
                  </>
                ) : null}
              </View>
            ) : null}

            <View>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <View style={s.hRow}>
                  <MapPin size={12} color={colors.primary} />
                  <Text style={s.h4}>Delivery Address</Text>
                </View>
                {selected.location && typeof selected.location.lat === "number" && typeof selected.location.lng === "number" ? (
                  <Text
                    style={s.link}
                    onPress={() => Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${selected.location.lat},${selected.location.lng}`).catch(() => {})}
                  >
                    View on map
                  </Text>
                ) : null}
              </View>
              <Text style={s.box}>{selected.address}</Text>
            </View>
            <View>
              <View style={[s.hRow, { marginBottom: 8 }]}>
                <Phone size={12} color={colors.brand500} />
                <Text style={s.h4}>Contact Info</Text>
              </View>
              <View style={s.boxWrap}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate800 }}>{selected.customer.name}</Text>
                <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600, marginTop: 2 }}>{selected.customer.phone}</Text>
              </View>
            </View>

            {(() => {
              const b = buildSellerOrderBreakdown(selected.rawOrder || selected);
              return (
                <>
                  <View style={s.paidBox}>
                    <Text style={[s.h4, { color: colors.primary, marginBottom: 12 }]}>What the customer paid</Text>
                    <Row label="Product amount" value={formatRupees(b.productAmount)} />
                    <Row label="Delivery charge" value={formatRupees(b.deliveryFee)} />
                    {b.handlingFee > 0 ? <Row label="Handling fee" value={formatRupees(b.handlingFee)} /> : null}
                    {b.codFee > 0 ? <Row label="COD charge" value={formatRupees(b.codFee)} /> : null}
                    {b.gst > 0 ? <Row label="GST" value={formatRupees(b.gst)} /> : null}
                    {b.discount > 0 ? <Row label="Discount (paid by platform)" value={`-${formatRupees(b.discount)}`} color="#059669" /> : null}
                    <View style={{ height: 1, backgroundColor: "rgba(102,102,255,0.1)", marginVertical: 8 }} />
                    <Row label="Total paid by customer" value={formatRupees(b.customerTotal)} color={colors.primary} big />
                  </View>
                  {b.showEarning ? (
                    <View style={s.earnBox}>
                      <Text style={[s.h4, { color: "#065F46", marginBottom: 12 }]}>Your earning</Text>
                      <Row label="Product amount" value={formatRupees(b.productAmount)} />
                      <Row label={`Admin commission${b.commissionPercent > 0 ? ` (${b.commissionPercent}%)` : ""}`} value={`-${formatRupees(b.commission)}`} color={colors.rose600} />
                      <View style={{ height: 1, backgroundColor: "#A7F3D0", marginVertical: 8 }} />
                      <Row label="You receive" value={formatRupees(b.sellerEarning)} color="#047857" big />
                      <Text style={s.earnNote}>
                        The delivery charge{b.handlingFee > 0 ? " and handling fee" : ""} paid by the customer go to the platform for delivery, they are not part of your earning.
                        {b.delivered && b.payoutHeld ? " Your earning is on hold until the return window closes, then it moves to your withdrawable balance." : ""}
                      </Text>
                    </View>
                  ) : null}
                </>
              );
            })()}

            <View style={s.pay}>
              <Text style={[s.h4, { marginBottom: 8 }]}>Payment Status</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Banknote size={20} color="#34D399" />
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.white }}>{selected.payment}</Text>
              </View>
            </View>

            {selected.fulfillmentType === "SHIPROCKET" ? <CourierCard order={selected} copied={copied} onCopy={copyAwb} processing={processing} onBook={() => processShiprocket(selected.id)} fetchingLabel={fetchingLabel} onLabel={() => downloadLabel(selected.id)} /> : null}

            {selected.fulfillmentType === "SHIPROCKET" && selected.parcelIssues?.length > 0 ? (
              <View style={s.warn}>
                <Text style={s.warnText}>{parcelWarningText(selected.parcelIssues)}</Text>
              </View>
            ) : null}

            <Text style={s.h4}>Items Ordered ({selected.items.length})</Text>
            {selected.items.map((item, idx) => (
              <View key={idx} style={s.item}>
                <View style={s.itemImg}>{item.image ? <Image source={{ uri: item.image }} style={{ width: "100%", height: "100%" }} contentFit="cover" /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate900 }}>{item.name}</Text>
                  {item.variantName ? <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.brand600 }}>{item.variantName}</Text> : null}
                  <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600, marginTop: 2 }}>₹{Number(item.price || 0).toFixed(2)} × {item.qty}</Text>
                </View>
                <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate900 }}>₹{(Number(item.price || 0) * item.qty).toFixed(2)}</Text>
              </View>
            ))}
            <Button title="CLOSE" variant="outline" onPress={() => setSelected(null)} />
          </ScrollView>
        ) : null}
      </Sheet>
    </Page>
  );
}

function Row({ label, value, color = colors.slate900, big }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6, gap: 8 }}>
      <Text style={{ flex: 1, fontFamily: big ? fonts.black : fonts.bold, fontSize: big ? 14 : 12, color: big ? colors.slate900 : colors.slate600 }}>{label}</Text>
      <Text style={{ fontFamily: fonts.black, fontSize: big ? 14 : 12, color }}>{value}</Text>
    </View>
  );
}

// Shiprocket courier card of the order details (web: "Shiprocket Courier Fulfillment")
function CourierCard({ order, copied, onCopy, processing, onBook, fetchingLabel, onLabel }) {
  const sr = order.shiprocket || {};
  const st = sr.currentStatus;
  const pillBg = st === "DELIVERED" ? "#D1FAE5" : st === "AWB_ASSIGNED" || st === "IN_TRANSIT" || st === "PICKUP_SCHEDULED" ? "#E0F2FE" : "#FEF3C7";
  const pillFg = st === "DELIVERED" ? "#065F46" : st === "AWB_ASSIGNED" || st === "IN_TRANSIT" || st === "PICKUP_SCHEDULED" ? "#075985" : "#92400E";
  const booking = getCourierBookingView(order);
  const tone = { success: ["#047857", "#ECFDF5", "#D1FAE5"], warning: ["#92400E", "#FFFBEB", "#FEF3C7"], info: ["#075985", "#F0F9FF", "#E0F2FE"] }[booking?.tone] || ["#334155", "#F8FAFC", "#F1F5F9"];
  return (
    <View style={s.courier}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#E0F2FE", gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
          <View style={s.courierIcon}>
            <Truck size={16} color={colors.white} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[s.h4, { color: colors.slate900 }]}>Shiprocket Courier Fulfillment</Text>
            <Text style={{ fontFamily: fonts.medium, fontSize: 10, color: colors.slate500 }}>Pan-India Doorstep Logistics</Text>
          </View>
        </View>
        <View style={{ backgroundColor: pillBg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, maxWidth: 120 }}>
          <Text style={{ fontFamily: fonts.black, fontSize: 9, color: pillFg, textTransform: "uppercase" }} numberOfLines={2}>
            {order.status === "cancelled" && !sr.shipmentId ? "NOT BOOKED (CANCELLED)" : sr.currentStatus || "PENDING SHIPMENT"}
          </Text>
        </View>
      </View>
      <View style={s.cGrid}>
        <View style={s.cCell}>
          <Text style={s.cLabel}>AWB Code</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
            <Text style={s.cMono} numberOfLines={1}>{sr.awb || "—"}</Text>
            {sr.awb ? (
              <Pressable onPress={() => onCopy(sr.awb)} hitSlop={8} accessibilityLabel="Copy AWB">
                {copied ? <Check size={14} color="#059669" /> : <Copy size={14} color="#0284C7" />}
              </Pressable>
            ) : null}
          </View>
        </View>
        <View style={s.cCell}>
          <Text style={s.cLabel}>Courier Partner</Text>
          <Text style={s.cVal} numberOfLines={1}>{sr.courierName || (sr.shipmentId ? "Pending Assignment" : "—")}</Text>
        </View>
        <View style={s.cCell}>
          <Text style={s.cLabel}>Estimate</Text>
          <Text style={s.cVal} numberOfLines={1}>{sr.etd || order.deliveryEstimate || "—"}</Text>
        </View>
        <View style={s.cCell}>
          <Text style={s.cLabel}>Shipment ID</Text>
          <Text style={s.cMono} numberOfLines={1}>{sr.shipmentId || "—"}</Text>
        </View>
      </View>
      {booking && booking.kind !== "CLOSED" ? (
        <>
          {booking.message ? (
            <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: tone[0], backgroundColor: tone[1], borderColor: tone[2], borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }}>{booking.message}</Text>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            {booking.showBookButton ? (
              <Pressable onPress={onBook} disabled={processing} style={[s.cBtn, { backgroundColor: "#0284C7", flex: 1 }, processing && { opacity: 0.5 }]}>
                {processing ? <ActivityIndicator size="small" color={colors.white} /> : <Package size={14} color={colors.white} />}
                <Text style={s.cBtnText}>{processing ? "Booking courier..." : booking.bookLabel}</Text>
              </Pressable>
            ) : null}
            {booking.showPrintLabel ? (
              <Pressable onPress={onLabel} disabled={fetchingLabel} style={[s.cBtn, { backgroundColor: colors.slate900 }, fetchingLabel && { opacity: 0.5 }]}>
                {fetchingLabel ? <ActivityIndicator size="small" color={colors.white} /> : <Printer size={14} color={colors.white} />}
                <Text style={s.cBtnText}>{fetchingLabel ? "Opening..." : "Print Label"}</Text>
              </Pressable>
            ) : null}
            {sr.awb ? (
              <Pressable
                onPress={() => Linking.openURL(sr.trackingUrl || `https://shiprocket.co/tracking/${sr.awb}`).catch(() => {})}
                style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 8, marginLeft: "auto" }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#0369A1" }}>Track</Text>
                <ExternalLink size={12} color="#0369A1" />
              </Pressable>
            ) : null}
          </View>
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  headBtn: { height: 40, width: 40, borderRadius: radius.md, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  loadBox: { minHeight: 300, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderRadius: 24, borderWidth: 1, borderColor: colors.slate100 },
  loadText: { marginTop: 16, fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  statCard: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100 },
  statIcon: { height: 40, width: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  statLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1 },
  statValue: { fontFamily: fonts.black, fontSize: 18, color: colors.slate900 },
  panel: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  tools: { padding: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  to: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 },
  clear: { alignSelf: "flex-end", fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600, padding: 4 },
  empty: { alignItems: "center", paddingVertical: 40 },
  emptyIcon: { height: 56, width: 56, borderRadius: 16, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  emptyText: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate600, marginTop: 4 },
  order: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100, borderRadius: radius.xl, padding: 16 },
  oid: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
  fb: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: 1 },
  fbText: { fontFamily: fonts.bold, fontSize: 9 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  dateTxt: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 },
  custRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  avatar: { height: 28, width: 28, borderRadius: 14, backgroundColor: colors.slate900, alignItems: "center", justifyContent: "center" },
  avatarText: { fontFamily: fonts.black, fontSize: 10, color: colors.white },
  custName: { flex: 1, fontFamily: fonts.bold, fontSize: 12, color: colors.slate800 },
  amount: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900, marginTop: 8 },
  statusBtn: { flexDirection: "row", alignItems: "center", gap: 4, minWidth: 100, maxWidth: 140, paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.md },
  statusBtnText: { flex: 1, fontFamily: fonts.black, fontSize: 10, textTransform: "uppercase" },
  opt: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 14 },
  optText: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate700 },
  qHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  qIcon: { height: 36, width: 36, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  qSub: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2 },
  qCard: { flex: 1, padding: 14, borderRadius: 16, backgroundColor: colors.brand50, borderWidth: 1, borderColor: colors.brand100 },
  qLabel: { fontFamily: fonts.bold, fontSize: 10, color: "#818CF8", textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 },
  qValue: { fontFamily: fonts.black, fontSize: 18, color: colors.brand700 },
  qNote: { fontFamily: fonts.semibold, fontSize: 10, color: colors.slate500, marginTop: 2 },
  hash: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1 },
  hRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  h4: { fontFamily: fonts.black, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2 },
  link: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  box: { fontFamily: fonts.bold, fontSize: 12, lineHeight: 18, color: colors.slate800, backgroundColor: colors.slate50, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  boxWrap: { backgroundColor: colors.slate50, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  paidBox: { backgroundColor: "rgba(102,102,255,0.05)", padding: 14, borderRadius: 24, borderWidth: 1, borderColor: "rgba(102,102,255,0.1)" },
  earnBox: { backgroundColor: "#ECFDF5", padding: 14, borderRadius: 24, borderWidth: 1, borderColor: "#A7F3D0" },
  earnNote: { fontFamily: fonts.semibold, fontSize: 10, color: colors.slate500, marginTop: 10, lineHeight: 16 },
  pay: { backgroundColor: colors.slate900, padding: 16, borderRadius: 24 },
  warn: { borderRadius: 16, borderWidth: 1, borderColor: "#FDE68A", backgroundColor: "#FFFBEB", padding: 12 },
  warnText: { fontFamily: fonts.semibold, fontSize: 12, color: "#92400E" },
  item: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100, backgroundColor: colors.white },
  itemImg: { height: 48, width: 48, borderRadius: 12, overflow: "hidden", backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate200 },
  courier: { padding: 16, borderRadius: 24, borderWidth: 1, borderColor: "#E0F2FE", backgroundColor: "#F0F9FF", gap: 14 },
  courierIcon: { height: 36, width: 36, borderRadius: 12, backgroundColor: "#0284C7", alignItems: "center", justifyContent: "center" },
  cGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cCell: { width: "48%", flexGrow: 1, backgroundColor: "rgba(255,255,255,0.8)", padding: 12, borderRadius: 16, borderWidth: 1, borderColor: "#E0F2FE" },
  cLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1 },
  cMono: { flexShrink: 1, fontFamily: fonts.black, fontSize: 12, color: colors.slate900, marginTop: 4 },
  cVal: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700, marginTop: 4 },
  cBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  cBtnText: { fontFamily: fonts.bold, fontSize: 12, color: colors.white },
});
