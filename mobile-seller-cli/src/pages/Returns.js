import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { Calendar, Eye, Inbox, RefreshCw, Truck } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import Page from "../components/Page";
import ProofImagePicker from "../components/ProofImagePicker";
import ReturnMoneyCard from "../components/ReturnMoneyCard";
import { Tabs } from "../components/extras";
import { Button, Dialog, Sheet, VariantBadge } from "../components/ui";
import { onReturnDropOtp } from "../realtime/orderSocket";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { QC_NOTE_MIN_LENGTH, getDisputeInfo, getQcCountdown, getQcDeciderLabel } from "../utils/returnQc";
import { toast } from "../utils/toast";

const TABS = ["All", "Requested", "Approved", "Pickup Assigned", "In Transit", "Returned", "QC Passed", "QC Failed", "Completed", "Rejected"];

const mapReturnStatusLabel = (status) => {
  switch (status) {
    case "return_requested":
      return "Requested";
    case "return_approved":
      return "Approved";
    case "return_rejected":
      return "Rejected";
    case "return_pickup_assigned":
      return "Pickup Assigned";
    case "return_in_transit":
    case "return_drop_pending":
      return "In Transit";
    case "returned":
      return "Returned";
    case "qc_passed":
      return "QC Passed";
    case "qc_failed":
      return "QC Failed";
    case "refund_completed":
      return "Completed";
    default:
      return status || "Unknown";
  }
};

const getStatusVariant = (status) => {
  switch (status) {
    case "return_requested":
      return "warning";
    case "return_approved":
      return "info";
    case "return_rejected":
    case "qc_failed":
      return "error";
    case "qc_passed":
    case "refund_completed":
    case "returned":
      return "success";
    default:
      return "secondary";
  }
};

const TONES = {
  danger: { bg: "#FFF1F2", fg: "#BE123C", bd: "#FFE4E6" },
  warning: { bg: "#FFFBEB", fg: "#B45309", bd: "#FEF3C7" },
  success: { bg: "#ECFDF5", fg: "#047857", bd: "#D1FAE5" },
  neutral: { bg: "#F8FAFC", fg: "#475569", bd: "#F1F5F9" },
  info: { bg: "#F8FAFC", fg: "#475569", bd: "#F1F5F9" },
};

const money = (v) => `₹${v}`;

export default function Returns() {
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("All");
  const [selected, setSelected] = useState(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [submittingReject, setSubmittingReject] = useState(false);
  const [qcFailOpen, setQcFailOpen] = useState(false);
  const [qcPassAsk, setQcPassAsk] = useState(null);
  const [qcFailNote, setQcFailNote] = useState("");
  const [qcFailImages, setQcFailImages] = useState([]);
  const [submittingQcFail, setSubmittingQcFail] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [approving, setApproving] = useState(false);
  const [activeOtps, setActiveOtps] = useState({}); // { orderId: { otp, expiresAt } }
  const busy = useRef(false);

  const fetchReturns = async (showLoader = true, quiet = false) => {
    try {
      if (showLoader) setLoading(true);
      const res = await sellerApi.getReturns();
      const payload = res.data.result || {};
      setReturns((Array.isArray(payload.items) ? payload.items : res.data.results || []) || []);
    } catch {
      if (!quiet) toast.error("Failed to fetch return requests");
    } finally {
      setLoading(false);
    }
  };

  useLiveRefresh(() => fetchReturns(false, true), { topics: ["activity"] });

  useEffect(() => {
    fetchReturns();
    // return drop OTPs (the rider has arrived at the store)
    const off = onReturnDropOtp((payload) => {
      const { orderId, otp, expiresAt } = payload || {};
      if (!orderId) return;
      setActiveOtps((prev) => ({ ...prev, [orderId]: { otp, expiresAt } }));
      toast.info(`Rider arrived for Return #${orderId}. OTP: ${otp}`);
    });
    return off;
  }, []);

  const filtered = useMemo(() => (activeTab === "All" ? returns : returns.filter((r) => mapReturnStatusLabel(r.returnStatus) === activeTab)), [returns, activeTab]);

  // one action at a time; a failed write is never retried by itself
  const guard = async (fn) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await fn();
    } finally {
      busy.current = false;
    }
  };

  const handleApprove = (orderId) =>
    guard(async () => {
      setApproving(true);
      try {
        await sellerApi.approveReturn(orderId, {});
        toast.success("Return approved");
        await fetchReturns(false);
        setSelected((cur) => (cur && cur.orderId === orderId ? { ...cur, returnStatus: "return_approved" } : cur));
      } catch (error) {
        toast.error(apiErrorMessage(error, "Failed to approve return"));
      } finally {
        setApproving(false);
      }
    });

  const handleReject = () =>
    guard(async () => {
      if (!rejectReason.trim() || !selected) return;
      setSubmittingReject(true);
      try {
        await sellerApi.rejectReturn(selected.orderId, { reason: rejectReason });
        toast.success("Return rejected");
        setRejectOpen(false);
        setRejectReason("");
        setSelected(null);
        await fetchReturns(false);
      } catch (error) {
        toast.error(apiErrorMessage(error, "Failed to reject return"));
      } finally {
        setSubmittingReject(false);
      }
    });

  const handleAssignPickup = (orderId) =>
    guard(async () => {
      setAssigning(true);
      try {
        await sellerApi.assignReturnDelivery(orderId, {});
        toast.success("Riders notified for return pickup");
        setSelected(null);
        await fetchReturns(false);
      } catch (error) {
        toast.error(apiErrorMessage(error, "No nearby riders found or assignment failed"));
      } finally {
        setAssigning(false);
      }
    });

  const handleQcPass = (orderId, restock) =>
    guard(async () => {
      try {
        await sellerApi.updateReturnQcStatus(orderId, {
          qcStatus: "qc_passed",
          note: "QC passed by seller inspection",
          ...(restock === undefined ? {} : { restock }),
        });
        toast.success("QC Passed & customer refund processed successfully");
        setSelected(null);
        await fetchReturns(false);
      } catch (error) {
        toast.error(apiErrorMessage(error, "Failed to update QC"));
      }
    });

  const handleQcFail = () =>
    guard(async () => {
      if (!selected) return;
      if (qcFailNote.trim().length < QC_NOTE_MIN_LENGTH) return toast.error(`Please explain why QC failed (at least ${QC_NOTE_MIN_LENGTH} characters).`);
      if (qcFailImages.length === 0) return toast.error("Please attach at least 1 photo as proof.");
      setSubmittingQcFail(true);
      try {
        await sellerApi.updateReturnQcStatus(selected.orderId, { qcStatus: "qc_failed", note: qcFailNote.trim(), evidenceImages: qcFailImages });
        toast.success("QC marked as failed. The customer can dispute this for 48 hours.");
        setQcFailOpen(false);
        setQcFailNote("");
        setQcFailImages([]);
        setSelected(null);
        await fetchReturns(false);
      } catch (error) {
        toast.error(apiErrorMessage(error, "Failed to update QC"));
      } finally {
        setSubmittingQcFail(false);
      }
    });

  const handleSimulate = (orderId, status) =>
    guard(async () => {
      setSimulating(true);
      try {
        const res = await sellerApi.updateShiprocketReverseStatus(orderId, { status });
        toast.success(res.data?.message || `Shiprocket reverse status updated to ${status}`);
        await fetchReturns(false);
        if (selected?.orderId === orderId) {
          const refreshed = await sellerApi.getReturnDetails(orderId);
          const r = refreshed.data?.result;
          if (r) {
            setSelected((prev) => ({
              ...prev,
              ...r,
              shiprocket: r.shiprocket || prev?.shiprocket,
              fulfillmentType: r.fulfillmentType || prev?.fulfillmentType,
              items: r.items && r.items.length > 0 ? r.items : prev?.items,
              customer: r.customer || prev?.customer,
              seller: r.seller || prev?.seller,
            }));
          }
        }
      } catch (error) {
        toast.error(apiErrorMessage(error, "Failed to update reverse status"));
      } finally {
        setSimulating(false);
      }
    });

  const s0 = selected;
  const status = s0?.returnStatus;
  const chip = (r) => getQcCountdown(r) || getDisputeInfo(r);

  return (
    <Page
      title="Return Requests"
      subtitle="Review and manage customer return requests."
      right={
        <Pressable onPress={() => fetchReturns(true)} style={s.refresh} accessibilityLabel="Refresh">
          <RefreshCw size={16} color={colors.slate600} />
        </Pressable>
      }
    >
      {loading ? (
        <View style={s.loadBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={s.loadText}>Loading Return Requests...</Text>
        </View>
      ) : (
        <>
          <View style={s.statGrid}>
            {["Requested", "Approved", "Rejected", "Completed"].map((label) => (
              <View key={label} style={s.statCard}>
                <View style={s.statIcon}>
                  <Inbox size={20} color={colors.white} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
                  <Text style={s.statValue}>{returns.filter((r) => mapReturnStatusLabel(r.returnStatus) === label).length}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={s.panel}>
            <Tabs tabs={TABS} active={activeTab} onChange={setActiveTab} />
            <View style={{ padding: 12, gap: 12 }}>
              {filtered.length === 0 ? (
                <View style={{ alignItems: "center", paddingVertical: 48 }}>
                  <View style={s.emptyIcon}>
                    <Inbox size={28} color={colors.slate300} />
                  </View>
                  <Text style={s.emptyTitle}>No return requests found</Text>
                  <Text style={s.emptyText}>You will see customer return requests here.</Text>
                </View>
              ) : (
                filtered.map((ret) => {
                  const c = chip(ret);
                  const tone = c ? TONES[c.tone] || TONES.neutral : null;
                  return (
                    <View key={ret._id} style={s.card}>
                      <Pressable style={{ flex: 1 }} onPress={() => setSelected(ret)}>
                        <Text style={s.oid} numberOfLines={1}>#{ret.orderId}</Text>
                        <View style={s.dateRow}>
                          <Calendar size={12} color={colors.slate600} />
                          <Text style={s.dateTxt}>
                            {ret.returnRequestedAt ? new Date(ret.returnRequestedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "N/A"}
                          </Text>
                        </View>
                        <Text style={s.cust}>{ret.customer?.name || "Customer"}</Text>
                        <Text style={s.reason} numberOfLines={2}>{ret.returnReason || "No reason provided"}</Text>
                        {(ret.returnStatus === "return_in_transit" || ret.returnStatus === "return_drop_pending" || ret.returnStatus === "return_pickup_assigned") && ret.returnDeliveryBoy ? (
                          <View style={s.rider}>
                            <Truck size={12} color={colors.brand600} />
                            <Text style={s.riderText}>Rider: {ret.returnDeliveryBoy.name}</Text>
                          </View>
                        ) : null}
                        {c ? (
                          <View style={[s.chip, { backgroundColor: tone.bg, borderColor: tone.bd }]}>
                            <Text style={[s.chipText, { color: tone.fg }]}>{c.label}</Text>
                          </View>
                        ) : null}
                        {(ret.returnStatus === "qc_passed" || ret.returnStatus === "qc_failed") && ret.returnQcNote ? (
                          <View style={s.qcNote}>
                            <Inbox size={12} color={colors.slate500} />
                            <Text style={s.qcNoteText} numberOfLines={2}>QC: {ret.returnQcNote}</Text>
                          </View>
                        ) : null}
                      </Pressable>
                      <View style={{ alignItems: "flex-end", gap: 8 }}>
                        <VariantBadge variant={getStatusVariant(ret.returnStatus)} label={mapReturnStatusLabel(ret.returnStatus)} textStyle={{ fontFamily: fonts.black, textTransform: "uppercase" }} />
                        <Text style={s.amt}>{money(ret.returnRefundAmount || ret.pricing?.subtotal || 0)}</Text>
                        <Pressable onPress={() => setSelected(ret)} style={{ padding: 8 }} accessibilityLabel="View details">
                          <Eye size={18} color={colors.slate600} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        </>
      )}

      {/* details */}
      <Sheet visible={!!s0} onClose={() => setSelected(null)} title={s0 ? `Return for Order #${s0.orderId}` : ""}>
        {s0 ? (
          <>
            <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 16 }} keyboardShouldPersistTaps="handled">
              <VariantBadge variant={getStatusVariant(status)} label={mapReturnStatusLabel(status)} textStyle={{ fontFamily: fonts.black, textTransform: "uppercase", letterSpacing: 1 }} />

              <View style={{ gap: 6 }}>
                <Text style={s.h4}>Customer</Text>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>{s0.customer?.name || "Customer"}</Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 }}>{s0.customer?.phone || ""}</Text>
              </View>

              <View style={{ gap: 8 }}>
                <Text style={s.h4}>Return Details</Text>
                <View style={s.box}>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 }}>
                    Reason: <Text style={{ fontFamily: fonts.medium, color: colors.slate600 }}>{s0.returnReason || "N/A"}</Text>
                  </Text>
                  {s0.returnReasonDetail ? <Text style={s.quote}>{s0.returnReasonDetail}</Text> : null}
                  {s0.returnConditionAssurance !== undefined ? (
                    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 6, paddingTop: 4 }}>
                      <View style={[s.dot, { backgroundColor: s0.returnConditionAssurance ? "#10B981" : colors.slate300 }]} />
                      <Text style={{ flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 }}>
                        {s0.returnConditionAssurance ? "Customer confirmed proper accessories & good condition." : "Customer did NOT confirm condition."}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {s0.returnImages?.length > 0 ? (
                  <View style={{ gap: 8, paddingTop: 4 }}>
                    <Text style={s.h4}>Customer Photos ({s0.returnImages.length})</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {s0.returnImages.map((img, idx) => (
                        <Pressable key={idx} onPress={() => Linking.openURL(img).catch(() => {})} style={s.photo}>
                          <Image source={{ uri: img }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                        </Pressable>
                      ))}
                    </ScrollView>
                  </View>
                ) : null}
                {s0.returnRejectedReason ? <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.rose600 }}>Rejection reason: {s0.returnRejectedReason}</Text> : null}
              </View>

              {/* courier / rider */}
              {["return_pickup_assigned", "return_in_transit", "return_drop_pending", "return_approved", "returned", "qc_passed", "qc_failed", "refund_completed"].includes(status) ? (
                s0.fulfillmentType === "SHIPROCKET" || s0.shiprocket?.reverseAwb ? (
                  <View style={s.courier}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={[s.cIcon, { backgroundColor: "#0284C7" }]}>
                        <Truck size={20} color={colors.white} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[s.small, { color: "#0284C7" }]}>Shiprocket Reverse Courier</Text>
                        <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>{s0.shiprocket?.reverseCourierName || "Delhivery / Ecom Express"}</Text>
                      </View>
                    </View>
                    <View style={s.cInner}>
                      <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: colors.slate700 }}>
                        Reverse AWB: <Text style={{ fontFamily: fonts.black, color: "#0C4A6E" }}>{s0.shiprocket?.reverseAwb || "Scheduled"}</Text>
                      </Text>
                      <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 }}>
                        Status: <Text style={{ fontFamily: fonts.medium, color: colors.slate800 }}>{s0.shiprocket?.reverseStatus || "Pickup In-Progress"}</Text>
                      </Text>
                      {s0.shiprocket?.reverseLabelUrl ? (
                        <Text onPress={() => Linking.openURL(s0.shiprocket.reverseLabelUrl).catch(() => {})} style={{ fontFamily: fonts.bold, fontSize: 11, color: "#0369A1", textDecorationLine: "underline", marginTop: 4 }}>
                          Download Return Label PDF
                        </Text>
                      ) : null}
                      {!["returned", "refund_completed", "qc_passed", "qc_failed"].includes(status) ? (
                        <View style={s.sim}>
                          <Text style={[s.small, { color: "#075985" }]}>Test Simulator:</Text>
                          {status === "return_pickup_assigned" ? (
                            <Pressable disabled={simulating} onPress={() => handleSimulate(s0.orderId, "IN_TRANSIT")} style={[s.simBtn, { backgroundColor: "#0284C7" }, simulating && { opacity: 0.5 }]}>
                              <Text style={s.simText}>🚚 Mark In-Transit</Text>
                            </Pressable>
                          ) : null}
                          {status === "return_pickup_assigned" || status === "return_in_transit" ? (
                            <Pressable disabled={simulating} onPress={() => handleSimulate(s0.orderId, "DELIVERED")} style={[s.simBtn, { backgroundColor: "#059669" }, simulating && { opacity: 0.5 }]}>
                              <Text style={s.simText}>📦 Mark Delivered to Store</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  </View>
                ) : s0.returnDeliveryBoy ? (
                  <View style={[s.courier, { backgroundColor: colors.brand50, borderColor: colors.brand100 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={[s.cIcon, { backgroundColor: "#000" }]}>
                        <Truck size={20} color={colors.white} />
                      </View>
                      <View>
                        <Text style={[s.small, { color: colors.brand600 }]}>Rider Assigned</Text>
                        <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>{s0.returnDeliveryBoy.name}</Text>
                      </View>
                    </View>
                    {s0.returnDeliveryBoy.phone ? (
                      <Pressable onPress={() => Linking.openURL(`tel:${s0.returnDeliveryBoy.phone}`).catch(() => {})} style={s.call}>
                        <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.brand700 }}>📞 {s0.returnDeliveryBoy.phone}</Text>
                      </Pressable>
                    ) : null}
                    {status === "return_drop_pending" ? (
                      <Text style={{ fontFamily: fonts.bold, fontSize: 10, fontStyle: "italic", color: "#3730A3", backgroundColor: "rgba(255,255,255,0.5)", padding: 8, borderRadius: 8 }}>
                        Rider is at your location. Please check the OTP below to confirm the drop.
                      </Text>
                    ) : null}
                  </View>
                ) : null
              ) : null}

              {/* QC result */}
              {status === "qc_passed" || status === "qc_failed" ? (
                <View style={[s.qc, status === "qc_passed" ? { backgroundColor: "#ECFDF5", borderColor: "#D1FAE5" } : { backgroundColor: "#FFF1F2", borderColor: "#FFE4E6" }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View style={[s.cIcon, { backgroundColor: status === "qc_passed" ? "#059669" : "#E11D48" }]}>
                      <Inbox size={20} color={colors.white} />
                    </View>
                    <View>
                      <Text style={[s.small, { color: status === "qc_passed" ? "#059669" : "#E11D48" }]}>Quality Check Results</Text>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>{status === "qc_passed" ? "QC Passed" : "QC Failed"}</Text>
                    </View>
                  </View>
                  {s0.returnQcNote ? (
                    <View style={s.qcBox}>
                      <Text style={[s.small, { color: colors.slate500 }]}>QC Decision Note:</Text>
                      <Text style={{ fontFamily: fonts.regular, fontSize: 14, fontStyle: "italic", color: colors.slate800, lineHeight: 20 }}>"{s0.returnQcNote}"</Text>
                    </View>
                  ) : null}
                  {Array.isArray(s0.returnQcEvidenceImages) && s0.returnQcEvidenceImages.length > 0 ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {s0.returnQcEvidenceImages.map((url, i) => (
                        <Pressable key={url + i} onPress={() => Linking.openURL(url).catch(() => {})}>
                          <Image source={{ uri: url }} style={{ height: 56, width: 56, borderRadius: 8 }} contentFit="cover" />
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                  {getQcDeciderLabel(s0) ? <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: colors.slate500 }}>{getQcDeciderLabel(s0)}</Text> : null}
                  {s0.returnQcAt ? <Text style={{ fontFamily: fonts.medium, fontSize: 10, color: colors.slate500 }}>Reviewed on: {new Date(s0.returnQcAt).toLocaleString()}</Text> : null}
                  {getDisputeInfo(s0) ? <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.slate700 }}>{getDisputeInfo(s0).label}</Text> : null}
                  {status === "qc_failed" ? <Text style={{ fontFamily: fonts.medium, fontSize: 10, color: colors.slate500 }}>Your payout stays on hold until the dispute window closes (or admin decides a dispute).</Text> : null}
                  {s0.returnDispute?.status && s0.returnDispute.status !== "none" ? (
                    <View style={s.qcBox}>
                      <Text style={[s.small, { color: colors.slate500 }]}>Customer dispute</Text>
                      {s0.returnDispute.reason ? <Text style={{ fontFamily: fonts.regular, fontSize: 14, fontStyle: "italic", color: colors.slate800 }}>"{s0.returnDispute.reason}"</Text> : null}
                      {s0.returnDispute.resolutionNote ? <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate600 }}>Admin: {s0.returnDispute.resolutionNote}</Text> : null}
                    </View>
                  ) : null}
                  {status === "qc_passed" ? (
                    <View style={{ gap: 8 }}>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: "#B45309" }}>Refund is still being processed. It is retried automatically.</Text>
                      <Button title="Retry refund now" variant="success" small onPress={() => handleQcPass(s0.orderId)} />
                    </View>
                  ) : null}
                </View>
              ) : null}
              {getQcCountdown(s0) ? (
                <View style={s.countdown}>
                  <Text style={{ fontFamily: fonts.black, fontSize: 14, color: "#92400E" }}>{getQcCountdown(s0).label}</Text>
                  <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: "#B45309", marginTop: 4 }}>{getQcCountdown(s0).detail}</Text>
                </View>
              ) : null}

              {/* product comparison */}
              <View style={{ gap: 10 }}>
                <Text style={[s.small, { color: colors.slate400, letterSpacing: 3 }]}>Product Comparison (QC)</Text>
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={s.cmp}>
                    <Image source={{ uri: s0.items?.[0]?.image || "https://placehold.co/400x400/f8fafc/64748b?text=Original" }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                    <Text style={s.cmpLabel}>Listing</Text>
                  </View>
                  <View style={[s.cmp, { alignItems: "center", justifyContent: "center" }]}>
                    {s0.returnPickupImages?.[0] ? (
                      <Image source={{ uri: s0.returnPickupImages[0] }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                    ) : (
                      <View style={{ alignItems: "center", gap: 6 }}>
                        <Inbox size={20} color={colors.slate400} />
                        <Text style={{ fontFamily: fonts.bold, fontSize: 8, color: colors.slate400, textTransform: "uppercase" }}>Not Picked Yet</Text>
                      </View>
                    )}
                    <Text style={s.cmpLabel}>Return</Text>
                  </View>
                </View>
                {s0.returnPickupCondition ? (
                  <View style={s.cond}>
                    <View style={[s.dot, { height: 8, width: 8, backgroundColor: s0.returnPickupCondition === "good" ? "#10B981" : s0.returnPickupCondition === "damaged" ? "#F43F5E" : "#F59E0B" }]} />
                    <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 }}>
                      Rider Condition Report: <Text style={{ color: colors.slate900, textTransform: "uppercase" }}>{s0.returnPickupCondition}</Text>
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={{ gap: 8 }}>
                <Text style={s.h4}>Items</Text>
                {(s0.returnItems || []).map((item, idx) => (
                  <View key={idx} style={s.itemRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate900 }}>
                        {item.name}
                        {item.variantName ? ` (${item.variantName})` : ""}
                      </Text>
                      <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 }}>Qty: {item.quantity}</Text>
                    </View>
                    <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate900 }}>₹{item.price * item.quantity}</Text>
                  </View>
                ))}
              </View>

              <View style={{ gap: 4 }}>
                <Text style={s.h4}>Payment Breakdown</Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate700 }}>
                  Product refund: <Text style={{ fontFamily: fonts.black }}>₹{s0.returnRefundAmount || s0.pricing?.subtotal || 0}</Text>
                </Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate700 }}>
                  Return delivery commission: <Text style={{ fontFamily: fonts.black }}>₹{s0.returnDeliveryCommission || 0}</Text>
                </Text>
              </View>

              <ReturnMoneyCard money={s0.returnMoney} role="seller" />
              {s0.returnReason ? (
                <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate600 }}>
                  Reason: <Text style={{ fontFamily: fonts.bold, color: colors.slate800 }}>{s0.returnReason}</Text>
                </Text>
              ) : null}

              {activeOtps[s0.orderId] ? (
                <View style={s.otp}>
                  <Text style={[s.small, { color: colors.brand600, letterSpacing: 3 }]}>Rider Arrived - Share OTP</Text>
                  <View style={{ flexDirection: "row", justifyContent: "center", gap: 10 }}>
                    {String(activeOtps[s0.orderId].otp || "").split("").map((ch, i) => (
                      <View key={i} style={s.otpBox}>
                        <Text style={{ fontFamily: fonts.black, fontSize: 28, color: colors.slate900 }}>{ch}</Text>
                      </View>
                    ))}
                  </View>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 10, fontStyle: "italic", color: colors.slate500, textAlign: "center" }}>Sharing this code confirms you have received the product.</Text>
                </View>
              ) : null}
            </ScrollView>

            {/* actions */}
            <View style={s.actions}>
              <Button title="Close" variant="soft" small onPress={() => setSelected(null)} />
              {status === "return_requested" ? (
                <>
                  <Button title="Reject Request" variant="dangerSoft" small onPress={() => setRejectOpen(true)} />
                  <Button title="Approve Return" variant="dark" small loading={approving} onPress={() => handleApprove(s0.orderId)} />
                </>
              ) : null}
              {status === "return_approved" ? <Button title="Assign Pickup" variant="dark" small loading={assigning} onPress={() => handleAssignPickup(s0.orderId)} /> : null}
              {status === "returned" ? (
                <>
                  <Button title="QC Failed" variant="dangerSoft" small onPress={() => setQcFailOpen(true)} />
                  <Button title="QC Passed" variant="success" small onPress={() => setQcPassAsk(s0.orderId)} />
                </>
              ) : null}
            </View>
          </>
        ) : null}
      </Sheet>

      {/* QC passed: are the items fine? */}
      <Dialog
        visible={!!qcPassAsk}
        title="Are the returned items fine?"
        message="The customer is refunded either way. Choose whether the items go back into the sellable stock."
        onClose={() => setQcPassAsk(null)}
        actions={
          <View style={{ flex: 1, gap: 8 }}>
            <Button
              title="Items are fine: refund and add back to stock"
              variant="success"
              onPress={() => {
                const id = qcPassAsk;
                setQcPassAsk(null);
                handleQcPass(id, true);
              }}
            />
            <Button
              title="Items are damaged: refund, but do NOT add to stock"
              variant="soft"
              style={{ backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }}
              onPress={() => {
                const id = qcPassAsk;
                setQcPassAsk(null);
                handleQcPass(id, false);
              }}
            />
            <Button title="Cancel" variant="soft" small onPress={() => setQcPassAsk(null)} />
          </View>
        }
      />

      {/* reject */}
      <Sheet visible={rejectOpen} onClose={() => !submittingReject && setRejectOpen(false)} title="Reject Return">
        <View style={{ padding: 16, paddingTop: 0, gap: 12 }}>
          <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.slate600 }}>Please provide a reason for rejecting this return request. This will be shared with the customer.</Text>
          <Text style={s.h4}>Reason for Rejection</Text>
          <TextInput value={rejectReason} onChangeText={setRejectReason} multiline placeholder="e.g. Product returned in damaged condition..." placeholderTextColor={colors.slate400} style={s.textarea} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button title="Cancel" variant="outline" style={{ flex: 1 }} disabled={submittingReject} onPress={() => setRejectOpen(false)} />
            <Button title="Reject Request" variant="danger" style={{ flex: 1 }} loading={submittingReject} disabled={!rejectReason.trim()} onPress={handleReject} />
          </View>
        </View>
      </Sheet>

      {/* QC failed */}
      <Sheet visible={qcFailOpen} onClose={() => !submittingQcFail && setQcFailOpen(false)} title="QC Failed">
        <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 12 }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.slate600 }}>Explain why this returned item failed inspection and attach photo proof. The customer will see this and can dispute it within 48 hours.</Text>
          <Text style={s.h4}>QC Failure Note</Text>
          <TextInput value={qcFailNote} onChangeText={setQcFailNote} multiline placeholder="e.g. Returned item seal broken or accessory missing..." placeholderTextColor={colors.slate400} style={s.textarea} />
          <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 }}>{qcFailNote.trim().length}/{QC_NOTE_MIN_LENGTH} characters minimum</Text>
          <ProofImagePicker images={qcFailImages} onChange={setQcFailImages} onError={(m) => toast.error(m)} label="Proof photos (required)" />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button title="Cancel" variant="outline" style={{ flex: 1 }} disabled={submittingQcFail} onPress={() => setQcFailOpen(false)} />
            <Button title="Submit QC Fail" variant="danger" style={{ flex: 1 }} loading={submittingQcFail} disabled={qcFailNote.trim().length < QC_NOTE_MIN_LENGTH || qcFailImages.length === 0} onPress={handleQcFail} />
          </View>
        </ScrollView>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  refresh: { height: 40, width: 40, borderRadius: radius.md, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  loadBox: { minHeight: 280, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderRadius: 24, borderWidth: 1, borderColor: colors.slate100 },
  loadText: { marginTop: 16, fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.5 },
  statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  statCard: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100 },
  statIcon: { height: 40, width: 40, borderRadius: radius.md, backgroundColor: colors.slate900, alignItems: "center", justifyContent: "center" },
  statLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1 },
  statValue: { fontFamily: fonts.black, fontSize: 18, color: colors.slate900 },
  panel: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  emptyIcon: { height: 56, width: 56, borderRadius: 16, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  emptyText: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate600, marginTop: 4 },
  card: { flexDirection: "row", gap: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate100, borderRadius: radius.xl, padding: 16 },
  oid: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  dateTxt: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate600 },
  cust: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate800, marginTop: 4 },
  reason: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 4 },
  rider: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.brand50, borderRadius: 8, borderWidth: 1, borderColor: colors.brand100 },
  riderText: { fontFamily: fonts.bold, fontSize: 10, color: colors.brand700 },
  chip: { alignSelf: "flex-start", marginTop: 8, borderRadius: 8, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 4 },
  chipText: { fontFamily: fonts.bold, fontSize: 10 },
  qcNote: { flexDirection: "row", alignItems: "flex-start", gap: 6, alignSelf: "flex-start", maxWidth: 200, marginTop: 8, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.slate50, borderRadius: 8, borderWidth: 1, borderColor: colors.slate100 },
  qcNoteText: { flex: 1, fontFamily: fonts.medium, fontSize: 10, fontStyle: "italic", color: colors.slate600 },
  amt: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
  h4: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2 },
  small: { fontFamily: fonts.black, fontSize: 10, textTransform: "uppercase", letterSpacing: 1.2 },
  box: { backgroundColor: colors.slate50, borderRadius: 16, padding: 12, borderWidth: 1, borderColor: colors.slate100, gap: 8 },
  quote: { fontFamily: fonts.regular, fontSize: 14, fontStyle: "italic", color: colors.slate700, borderLeftWidth: 2, borderLeftColor: colors.slate300, paddingLeft: 8 },
  dot: { marginTop: 4, height: 8, width: 8, borderRadius: 4 },
  photo: { height: 80, width: 80, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200 },
  courier: { backgroundColor: "#F0F9FF", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#E0F2FE", gap: 8 },
  cIcon: { height: 32, width: 32, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  cInner: { backgroundColor: "rgba(255,255,255,0.7)", padding: 10, borderRadius: 12, borderWidth: 1, borderColor: "#BAE6FD", gap: 4 },
  sim: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#E0F2FE" },
  simBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  simText: { fontFamily: fonts.bold, fontSize: 10, color: colors.white },
  call: { alignSelf: "flex-start", backgroundColor: colors.white, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: colors.brand200 },
  qc: { borderRadius: 16, padding: 16, borderWidth: 1, gap: 8 },
  qcBox: { backgroundColor: "rgba(255,255,255,0.6)", padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "rgba(0,0,0,0.05)", gap: 4 },
  countdown: { borderRadius: 16, borderWidth: 1, borderColor: "#FEF3C7", backgroundColor: "#FFFBEB", padding: 16 },
  cmp: { flex: 1, aspectRatio: 1, borderRadius: 16, overflow: "hidden", backgroundColor: colors.slate100, borderWidth: 1, borderColor: colors.slate200 },
  cmpLabel: { position: "absolute", left: 8, bottom: 6, fontFamily: fonts.black, fontSize: 9, color: colors.white, textTransform: "uppercase", textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4 },
  cond: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, borderRadius: 12 },
  itemRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, backgroundColor: colors.slate50, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  otp: { backgroundColor: colors.brand50, borderWidth: 2, borderStyle: "dashed", borderColor: colors.brand200, borderRadius: 24, padding: 20, gap: 12 },
  otpBox: { height: 56, width: 48, backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.brand100, borderBottomWidth: 4, borderBottomColor: colors.brand500, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "flex-end", paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.slate100, backgroundColor: colors.slate50 },
  textarea: { minHeight: 100, textAlignVertical: "top", borderWidth: 1, borderColor: colors.slate200, borderRadius: 16, padding: 14, fontFamily: fonts.medium, fontSize: 14, color: colors.slate800 },
});
