import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { View, Text, Pressable, ScrollView, Modal, BackHandler, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter, useFocusEffect } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "../native/clipboard";
import QRCode from "react-native-qrcode-svg";
import { ChevronLeft, ChevronDown, ChevronUp, CreditCard, Banknote, Calendar, Lock, Smile, CheckCircle2, MessageCircle, QrCode, Copy, Check, Download, X } from "lucide-react-native";
import { customerApi } from "../api/customerApi";
import { useCart } from "../cart/CartContext";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { firstOpenMode, visiblePaymentModes } from "../utils/platformRules";
import { getCodFeeView } from "../utils/codFee";
import { toast } from "../utils/toast";
import { getCheckoutData, getCheckoutDataSync, clearCheckoutData } from "./checkoutData";
import { clearDirectBuy } from "../cart/directBuy";
import CheckoutOrderSuccess from "./CheckoutOrderSuccess";
import RazorpayCheckout from "../payment/RazorpayCheckout";
import { shareQrPng } from "../payment/qrShare";
import { openWhatsappChat } from "../finance/whatsappLink";
import { colors, fonts } from "../theme";
import { holdLive } from "../live/live";

// Port of customer/pages/PaymentPage.jsx: the last step. Pay With QR (UTR), Pay Online (Razorpay in one WebView),
// Cash on Delivery, and Contact for Finance (WhatsApp).
const BG = "#F5F7FA";
const YELLOW = "#FFC200";

const Row = ({ label, value, green, bold }) => (
  <View style={styles.row}>
    <Text style={[styles.rowLabel, green && { color: "#047857", fontFamily: fonts.medium }, bold && { color: colors.slate900, fontFamily: fonts.bold }]}>{label}</Text>
    <Text style={[styles.rowLabel, green && { color: "#047857", fontFamily: fonts.medium }, bold && { color: colors.slate900, fontFamily: fonts.bold }]}>{value}</Text>
  </View>
);

const PayButton = ({ label, busyLabel, onPress, icon, placing }) => (
  <Pressable onPress={onPress} disabled={placing} style={({ pressed }) => [styles.yellowBtn, placing && { opacity: 0.6 }, pressed && { transform: [{ scale: 0.98 }] }]}>
    {placing ? (
      <>
        <ActivityIndicator size="small" color={colors.slate900} />
        <Text style={styles.yellowBtnText}>{busyLabel}</Text>
      </>
    ) : (
      <>
        {icon}
        <Text style={styles.yellowBtnText}>{label}</Text>
      </>
    )}
  </Pressable>
);

export default function PaymentScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { settings } = useSettings();
  const { clearCartSection, removeFromCart, cart } = useCart();

  const appName = settings?.storeName || settings?.brandName || "Anushka Connect";
  // The owner's own UPI ID from Settings. No built-in fallback: payments never go to an ID the owner did not enter.
  const upiId = settings?.upiId || "";
  const upiDisplayName = settings?.upiDisplayName || appName || "Anushka Connect";

  const [checkoutData, setLocalData] = useState(() => getCheckoutDataSync());
  const [loaded, setLoaded] = useState(Boolean(getCheckoutDataSync()));

  useEffect(() => {
    if (checkoutData) return undefined;
    let alive = true;
    getCheckoutData().then((data) => {
      if (!alive) return;
      setLocalData(data && (data.orderAddress || data.currentAddress || data.cart) ? data : null);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, [checkoutData]);

  useEffect(() => {
    if (loaded && !checkoutData) {
      toast.info("Please review your order details before payment.");
      router.replace("/checkout");
    }
  }, [loaded, checkoutData, router]);

  const fulfillmentType = checkoutData?.pricingPreview?.fulfillmentType || checkoutData?.pricingPreview?.breakdown?.fulfillmentType || "LOCAL";
  const paymentModes = useMemo(
    () => visiblePaymentModes({ preview: checkoutData?.pricingPreview, settings, fulfillmentType }),
    [checkoutData, settings, fulfillmentType],
  );
  const [openAccordion, setOpenAccordion] = useState(null);
  // The option the customer picked (open) gets the green border; the others a light grey one (same width, so nothing jumps).
  const cardBorder = (key) => ({ borderWidth: 2, borderColor: openAccordion === key ? "#10B981" : "rgba(226,232,240,0.9)" });
  const accordionTouched = useRef(false);
  useEffect(() => {
    if (accordionTouched.current || !checkoutData) return;
    setOpenAccordion(firstOpenMode(paymentModes) || "online");
  }, [checkoutData, paymentModes]);
  const toggleAccordion = (key) => {
    accordionTouched.current = true;
    setOpenAccordion((cur) => (cur === key ? null : key));
  };

  const [priceOpen, setPriceOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const placingRef = useRef(false);
  const [orderId, setOrderId] = useState(null);
  const [showSuccess, setShowSuccess] = useState(false);
  const [upiModal, setUpiModal] = useState(null); // { amount }
  const [utr, setUtr] = useState("");
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const submittingRef = useRef(false);
  const [copied, setCopied] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const qrRef = useRef(null);
  const exitTimer = useRef(null);
  const [rzp, setRzp] = useState(null); // { options, mainOrderId, merchantOrderId, postExitRoute }

  useEffect(() => () => exitTimer.current && clearTimeout(exitTimer.current), []);

  // while an order or a payment is on its way nothing is reloaded under the customer's feet
  const payingNow = placing || Boolean(rzp) || Boolean(upiModal);
  useEffect(() => (payingNow ? holdLive() : undefined), [payingNow]);

  // Android back: close the QR box first, never leave while the order is being sent
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        if (rzp) return true; // the Razorpay screen handles its own back
        if (upiModal) {
          if (!submittingRef.current) {
            setUpiModal(null);
            setUtr("");
          }
          return true;
        }
        if (showSuccess) return true;
        return false;
      });
      return () => sub.remove();
    }, [upiModal, showSuccess, rzp]),
  );

  if (!checkoutData) {
    return (
      <View style={[styles.root, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  const {
    orderAddress: rawOrderAddress,
    currentAddress: rawCurrentAddress,
    cart: orderItems = [],
    directBuyItem = null,
    pricingPreview = null,
    finalAmountToPay = 0,
    cartTotal = 0,
    itemTotal: rawItemTotal = 0,
    discountAmount: rawDiscountAmount = 0,
    couponDiscount = 0,
    handlingFee: rawHandlingFee = 0,
    platformFee: rawPlatformFee = 0,
    shippingCharges: rawShippingCharges = 0,
    deliveryFee: rawDeliveryFee = 0,
    taxAmount: rawTaxAmount = 0,
    taxTotal: rawTaxTotal = 0,
    tipAmount: rawTipAmount = 0,
    walletAmount: rawWalletAmount = 0,
    selectedCoupon = null,
    selectedTimeSlot = "now",
    walletAmountToUse = 0,
  } = checkoutData;

  const bd = pricingPreview?.breakdown || {};
  const itemTotal = Number(rawItemTotal || bd.productSubtotal || pricingPreview?.productSubtotal || cartTotal || 0);
  const shippingCharges = Number(rawShippingCharges || rawDeliveryFee || bd.deliveryFeeCharged || pricingPreview?.deliveryFeeCharged || 0);
  const handlingFee = Number(rawHandlingFee || rawPlatformFee || bd.handlingFeeCharged || pricingPreview?.handlingFeeCharged || 0);
  const taxAmount = Number(rawTaxAmount || rawTaxTotal || bd.taxTotal || pricingPreview?.taxTotal || 0);
  const tipAmount = Number(rawTipAmount || bd.tipTotal || pricingPreview?.tipTotal || 0);
  const discountTotal = Number(rawDiscountAmount || couponDiscount || bd.discountTotal || pricingPreview?.discountTotal || 0);
  const walletAmount = Number(rawWalletAmount || walletAmountToUse || bd.walletAmount || pricingPreview?.walletAmount || 0);
  const customFees = Array.isArray(bd.customFees) ? bd.customFees : Array.isArray(pricingPreview?.customFees) ? pricingPreview.customFees : [];
  const orderAddress = rawOrderAddress || rawCurrentAddress;

  // COD fee quoted by the server; shown only while Cash on Delivery is the selected option
  const { codFee, payableAmount } = getCodFeeView({ pricingPreview, selectedMode: openAccordion, finalAmountToPay });
  // COD advance: for some categories part of a COD order is paid online first (the server decides how much)
  const codAdvance = Number(pricingPreview?.codAdvance?.amount || 0);
  const codAdvanceRest = Math.max(Math.round((Number(finalAmountToPay) + codFee - codAdvance) * 100) / 100, 0);

  const whatsappUrl = (() => {
    const rawPhone = settings?.whatsappNumber || settings?.supportPhone || settings?.phone || "";
    const digits = String(rawPhone).replace(/[^\d]/g, "");
    if (!digits) return "";
    const withCountry = digits.length === 10 ? `91${digits}` : digits;
    const message = `Hello, I want to inquire about Finance options for my order of ₹${finalAmountToPay} on ${appName}.`;
    return `https://wa.me/${withCountry}?text=${encodeURIComponent(message)}`;
  })();

  const finishPaid = () => {
    if (directBuyItem) removeFromCart(directBuyItem.id || directBuyItem._id, directBuyItem.variantSku);
    else clearCartSection("grocery");
    clearCheckoutData();
    clearDirectBuy();
  };

  const handleCopyUpi = async () => {
    if (!upiId) return;
    try {
      await Clipboard.setStringAsync(upiId);
      setCopied(true);
      toast.success("UPI ID copied to clipboard!");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error("Could not copy the UPI ID.");
    }
  };

  // UPI QR: NOTHING is created when the QR opens. The order is created only when the 12-digit UTR is sent.
  const handleOpenUpiQr = () => {
    if (!orderAddress || !orderAddress.address) {
      toast.error("Delivery address is missing. Please select an address.");
      router.replace("/checkout");
      return;
    }
    setUtr("");
    setUpiModal({ amount: finalAmountToPay });
  };

  const handleCloseUpiQr = () => {
    if (submittingRef.current) return;
    setUpiModal(null);
    setUtr("");
  };

  const buildOrderData = (mode) => ({
    address: orderAddress,
    paymentMode: mode === "online" ? "ONLINE" : mode === "upi_qr" ? "UPI_QR" : "COD",
    // the COD button showed the advance and that it is not refundable
    ...(mode === "cod" && codAdvance > 0 ? { codAdvanceAccepted: true } : {}),
    discountTotal,
    taxTotal: pricingPreview?.taxTotal || 0,
    tipAmount: 0,
    timeSlot: selectedTimeSlot,
    couponCode: selectedCoupon?.code || null,
    couponId: selectedCoupon?._id || selectedCoupon?.id || null,
    items: (orderItems.length > 0 ? orderItems : cart).map((item) => ({
      product: item.id || item._id,
      name: item.name,
      variantSku: String(item.variantSku || "").trim(),
      quantity: item.quantity,
      price: item.price,
      image: item.image,
      kitAddons: item.kitAddons || [],
    })),
  });

  const handleSubmitUtr = async () => {
    const cleanUtr = String(utr || "").trim();
    if (!/^\d{12}$/.test(cleanUtr)) {
      toast.error("Please enter a valid 12-digit numeric UTR number.");
      return;
    }
    if (!upiModal || submittingRef.current) return;
    submittingRef.current = true;
    setSubmittingUtr(true);
    try {
      const res = await customerApi.createOrder({ ...buildOrderData("upi_qr"), utrNumber: cleanUtr });
      if (res.data?.success) {
        const result = res.data.result || {};
        const first = result.order || (Array.isArray(result.orders) ? result.orders[0] : null);
        const placedId = first?.orderId || result.orderId;
        finishPaid();
        setUpiModal(null);
        // Waiting page: the order is placed only after admin approves the payment.
        router.replace(placedId ? `/payment-pending/${placedId}` : "/orders");
      } else {
        toast.error(res.data?.message || "Could not submit the payment. Please try again.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to submit the payment. Please try again.");
    } finally {
      submittingRef.current = false;
      setSubmittingUtr(false);
    }
  };

  const handleDownloadQr = () => {
    if (!qrRef.current || downloadingQr) return;
    setDownloadingQr(true);
    try {
      qrRef.current.toDataURL(async (base64) => {
        try {
          await shareQrPng(base64, `payment-qr-${upiModal?.amount || ""}.png`);
        } catch {
          toast.error("Could not save the QR. Please take a screenshot instead.");
        } finally {
          setDownloadingQr(false);
        }
      });
    } catch {
      setDownloadingQr(false);
      toast.error("Could not save the QR. Please take a screenshot instead.");
    }
  };

  const handlePlaceOrder = async (mode) => {
    if (placingRef.current) return;
    if (!orderAddress || !orderAddress.address) {
      toast.error("Delivery address is missing. Please select an address.");
      router.replace("/checkout");
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    const release = () => {
      placingRef.current = false;
      setPlacing(false);
    };

    try {
      // A failed order write is never retried on its own: the customer decides.
      const response = await customerApi.createOrder(buildOrderData(mode));
      if (!response.data?.success) {
        release();
        toast.error(response.data?.message || "Could not place order.");
        return;
      }
      const result = response.data.result || {};
      const mainOrder = result.order || (Array.isArray(result.orders) ? result.orders[0] : null);
      const mainOrderId = mainOrder?.orderId || result.orderId;
      const paymentRef = result.paymentRef || result.checkoutGroupId || mainOrderId;
      const isMultiOrder = Array.isArray(result.orders) && result.orders.length > 1;
      const postExitRoute = isMultiOrder ? "/orders" : `/orders/${mainOrderId}`;

      if (!mainOrderId) {
        release();
        toast.info("Order created. Checking your orders...");
        router.replace("/orders");
        return;
      }

      // Online payment - also pays the advance of a COD order, which is not placed until then
      if (mode === "online" || mainOrder?.codAdvance?.status === "PENDING") {
        try {
          const paymentRes = await customerApi.createPaymentOrder({ orderRef: paymentRef, orderId: mainOrderId });
          if (!paymentRes.data?.success) throw new Error(paymentRes.data?.message || "Failed to initiate payment gateway");
          const paymentData = paymentRes.data.result.payment;
          const razorpayOrderId = paymentData?.rawGatewayResponse?.razorpayOrderId;
          const razorpayKeyId = paymentData?.rawGatewayResponse?.keyId;
          const amountPaise = paymentData?.amount;
          const merchantOrderId = paymentData?.gatewayOrderId;
          if (!razorpayOrderId || !razorpayKeyId) throw new Error("Razorpay checkout is not configured correctly. Please retry later.");

          setRzp({
            mainOrderId,
            merchantOrderId,
            postExitRoute,
            options: {
              key: razorpayKeyId,
              amount: amountPaise,
              currency: "INR",
              name: appName,
              description: isMultiOrder ? `Orders ${result.orders.map((o) => o.orderId).join(", ")}` : `Order ${mainOrderId}`,
              order_id: razorpayOrderId,
              prefill: { name: user?.name || orderAddress.name || "", contact: user?.phone || orderAddress.phone || "" },
              theme: { color: "#2875E8" },
            },
          });
          return; // placing stays true until the Razorpay screen answers
        } catch (payError) {
          release();
          toast.error(payError?.response?.data?.message || payError.message || "Order created but payment gateway failed. Please pay from order details.");
          router.replace(postExitRoute);
          return;
        }
      }

      // Cash on Delivery
      finishPaid();
      toast.success("Order placed successfully!");
      setOrderId(mainOrderId);
      setShowSuccess(true);
      exitTimer.current = setTimeout(() => {
        exitTimer.current = null;
        release();
        router.replace(postExitRoute);
      }, 2800);
    } catch (error) {
      release();
      toast.error(error?.response?.data?.message || error?.message || "Failed to place order. Please try again.");
    }
  };

  const onRazorpaySuccess = async (msg) => {
    const ctx = rzp;
    setRzp(null);
    try {
      const confirmation = await customerApi.verifyOnlineOrderPayment(ctx.mainOrderId, {
        merchantOrderId: ctx.merchantOrderId,
        transactionId: msg.paymentId,
        razorpayOrderId: msg.orderId,
        signature: msg.signature,
      });
      if (confirmation.data?.result?.paymentStatus === "CAPTURED") finishPaid();
    } catch (error) {
      toast.info(error?.response?.data?.message || "Payment is awaiting confirmation. Check its status before retrying.");
    }
    placingRef.current = false;
    setPlacing(false);
    router.replace(`/payment-status?merchantOrderId=${encodeURIComponent(ctx.merchantOrderId || "")}`);
  };
  const onRazorpayFailed = (description) => {
    const ctx = rzp;
    setRzp(null);
    placingRef.current = false;
    setPlacing(false);
    toast.error(`Payment failed: ${description || "Gateway error"}`);
    router.replace(ctx?.postExitRoute || "/orders");
  };
  const onRazorpayDismiss = () => {
    const ctx = rzp;
    setRzp(null);
    placingRef.current = false;
    setPlacing(false);
    toast.info("Payment cancelled. You can retry from your orders list.");
    router.replace(ctx?.postExitRoute || "/orders");
  };

  const upiUrl = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiDisplayName)}&am=${upiModal?.amount ?? 0}&cu=INR&tn=${encodeURIComponent("Order payment")}`;

  return (
    <View style={[styles.root, { paddingBottom: insets.bottom }]}>
      <CheckoutOrderSuccess orderId={orderId} show={showSuccess} />

      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={styles.headerLeft}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/checkout"))} hitSlop={8} accessibilityLabel="Back" style={styles.backBtn}>
            <ChevronLeft size={24} color={colors.slate800} strokeWidth={2.2} />
          </Pressable>
          <View>
            <Text style={styles.step}>STEP 3 OF 3</Text>
            <Text style={styles.headerTitle}>Payments</Text>
          </View>
        </View>
        <View style={styles.secure}>
          <Lock size={12} color={colors.slate700} strokeWidth={2.4} />
          <Text style={styles.secureText}>100% Secure</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.main} keyboardShouldPersistTaps="handled">
        {/* Total amount */}
        <View style={styles.totalBox}>
          <Pressable onPress={() => setPriceOpen((v) => !v)} style={styles.totalHead}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={styles.totalLabel}>Total Amount</Text>
              {priceOpen ? <ChevronUp size={16} color="#1D4ED8" strokeWidth={2.5} /> : <ChevronDown size={16} color="#1D4ED8" strokeWidth={2.5} />}
            </View>
            <Text style={styles.totalValue}>₹{payableAmount}</Text>
          </Pressable>
          {priceOpen && (
            <View style={styles.breakdown}>
              <Row label="ITEM TOTAL" value={`₹${itemTotal}`} />
              <View style={styles.row}>
                <Text style={styles.rowLabel}>SHIPPING CHARGES</Text>
                <Text style={[styles.rowLabel, shippingCharges > 0 ? { color: colors.slate900, fontFamily: fonts.medium } : { color: "#047857", fontFamily: fonts.bold }]}>
                  {shippingCharges > 0 ? `₹${shippingCharges}` : "FREE"}
                </Text>
              </View>
              <Row label="HANDLING FEE" value={`₹${handlingFee}`} />
              <Row label="TAX" value={`₹${taxAmount}`} />
              {tipAmount > 0 && <Row label="DELIVERY TIP" value={`₹${tipAmount}`} />}
              {discountTotal > 0 && <Row green label={`COUPON DISCOUNT ${selectedCoupon?.code ? `(${selectedCoupon.code})` : ""}`} value={`-₹${discountTotal}`} />}
              {walletAmount > 0 && <Row green label="WALLET APPLIED" value={`-₹${walletAmount}`} />}
              {customFees.map((fee, idx) => (
                <Row key={idx} label={String(fee.label || fee.name || "").toUpperCase()} value={`₹${fee.amount}`} />
              ))}
              {codFee > 0 && <Row label="COD FEE" value={`₹${codFee}`} />}
              <View style={styles.totalLine}>
                <Row bold label="TOTAL PAYABLE" value={`₹${payableAmount}`} />
              </View>
            </View>
          )}
        </View>

        {/* Pay With QR */}
        {paymentModes.upiQr && (
          <View style={[styles.card, cardBorder("upi_qr")]}>
            <Pressable onPress={() => toggleAccordion("upi_qr")} style={styles.cardHead}>
              <View style={[styles.iconBox, { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0" }]}>
                <QrCode size={22} color="#047857" strokeWidth={2.2} />
              </View>
              <Text style={[styles.cardTitle, { fontFamily: fonts.black, flex: 1 }]}>Pay With QR</Text>
              {openAccordion === "upi_qr" ? <ChevronUp size={18} color={colors.slate500} /> : <ChevronDown size={18} color={colors.slate500} />}
            </Pressable>
            {openAccordion === "upi_qr" && (
              <View style={styles.cardBody}>
                <PayButton placing={placing} label={`Pay ₹${finalAmountToPay}`} busyLabel="Please wait..." onPress={handleOpenUpiQr} />
              </View>
            )}
          </View>
        )}

        {/* Pay online */}
        {paymentModes.online && (
          <View style={[styles.card, cardBorder("online")]}>
            <Pressable onPress={() => toggleAccordion("online")} style={[styles.cardHead, { alignItems: "flex-start" }]}>
              <View style={[styles.iconBox, { backgroundColor: colors.slate100, marginTop: 2 }]}>
                <CreditCard size={20} color={colors.slate800} strokeWidth={2.2} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Credit / Debit / ATM Card / UPI</Text>
                <Text style={styles.cardSub}>Add and secure cards as per RBI guidelines</Text>
              </View>
              {openAccordion === "online" ? <ChevronUp size={18} color={colors.slate500} /> : <ChevronDown size={18} color={colors.slate500} />}
            </Pressable>
            {openAccordion === "online" && (
              <View style={[styles.cardBody, { gap: 12 }]}>
                <View style={styles.noteBlue}>
                  <Text style={styles.noteText}>UPI (Google Pay, PhonePe, Paytm), Visa, MasterCard, RuPay, NetBanking & Wallets supported.</Text>
                </View>
                <PayButton placing={placing} label={`Pay ₹${finalAmountToPay}`} busyLabel="Initiating Payment..." onPress={() => handlePlaceOrder("online")} />
              </View>
            )}
          </View>
        )}

        {/* Cash on delivery */}
        {paymentModes.cod && (
          <View style={[styles.card, cardBorder("cod")]}>
            <Pressable onPress={() => toggleAccordion("cod")} style={styles.cardHead}>
              <View style={[styles.iconBox, { backgroundColor: colors.slate100 }]}>
                <Banknote size={20} color={colors.slate800} strokeWidth={2.2} />
              </View>
              <Text style={[styles.cardTitle, { flex: 1 }]}>Cash on Delivery</Text>
              {openAccordion === "cod" ? <ChevronUp size={18} color={colors.slate500} /> : <ChevronDown size={18} color={colors.slate500} />}
            </Pressable>
            {openAccordion === "cod" && (
              <View style={[styles.cardBody, { gap: 12 }]}>
                <View style={styles.noteGrey}>
                  <Text style={[styles.noteText, { color: colors.slate600 }]}>Pay with cash or UPI at the time of delivery at your doorstep.</Text>
                </View>
                {codFee > 0 && (
                  <View style={{ gap: 6 }}>
                    <Row label="Order amount" value={`₹${finalAmountToPay}`} />
                    <Row label="COD fee" value={`+ ₹${codFee}`} />
                    <View style={styles.totalLineGrey}>
                      <Row bold label="Pay at delivery" value={`₹${payableAmount}`} />
                    </View>
                    <Text style={styles.codHint}>Pay online or by UPI QR to avoid the COD fee.</Text>
                  </View>
                )}
                {codAdvance > 0 && (
                  <View style={{ gap: 6, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: "#FDE68A", backgroundColor: "#FFFBEB" }}>
                    <Text style={{ fontFamily: fonts.bold, fontSize: 12.5, color: "#78350F" }}>These items need an advance for Cash on Delivery.</Text>
                    <Row bold label="Pay now (online)" value={`₹${codAdvance}`} />
                    <Row label="Pay on delivery" value={`₹${codAdvanceRest}`} />
                    <Text style={{ fontFamily: fonts.medium, fontSize: 11.5, color: "#92400E", lineHeight: 17 }}>
                      The advance is not refundable if you cancel or do not take the delivery.
                    </Text>
                  </View>
                )}
                <PayButton
                  placing={placing}
                  label={codAdvance > 0 ? `Pay ₹${codAdvance} advance & place order` : "Place Order"}
                  busyLabel="Placing Order..."
                  onPress={() => handlePlaceOrder("cod")}
                />
              </View>
            )}
          </View>
        )}

        {/* Contact for finance */}
        <View style={[styles.card, cardBorder("emi")]}>
          <Pressable onPress={() => toggleAccordion("emi")} style={styles.cardHead}>
            <View style={[styles.iconBox, { backgroundColor: colors.slate100 }]}>
              <Calendar size={20} color={colors.slate800} strokeWidth={2.2} />
            </View>
            <Text style={[styles.cardTitle, { flex: 1 }]}>Contact for Finance</Text>
            {openAccordion === "emi" ? <ChevronUp size={18} color={colors.slate500} /> : <ChevronDown size={18} color={colors.slate500} />}
          </Pressable>
          {openAccordion === "emi" && (
            <View style={[styles.cardBody, { gap: 12 }]}>
              <View style={[styles.noteBlue, { backgroundColor: "rgba(236,253,245,0.7)", borderColor: "#D1FAE5" }]}>
                <Text style={styles.noteText}>Contact our admin directly on WhatsApp to check your eligibility and activate easy finance options on this order.</Text>
              </View>
              {whatsappUrl ? (
                <Pressable onPress={() => openWhatsappChat(whatsappUrl)} style={({ pressed }) => [styles.yellowBtn, pressed && { transform: [{ scale: 0.98 }] }]}>
                  <MessageCircle size={19} color={colors.slate900} strokeWidth={2.4} />
                  <Text style={styles.yellowBtnText}>Contact on WhatsApp for Finance</Text>
                </Pressable>
              ) : (
                <Text style={styles.noWhatsapp}>Finance enquiries on WhatsApp are not available right now.</Text>
              )}
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>So many happy customers and counting!</Text>
          <Smile size={32} color={colors.slate300} strokeWidth={1.8} />
        </View>
      </ScrollView>

      {/* UPI QR box */}
      <Modal visible={Boolean(upiModal)} transparent animationType="fade" statusBarTranslucent onRequestClose={handleCloseUpiQr}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={styles.backdrop}>
          <View style={styles.modal}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16 }}>
              <View style={styles.modalHead}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <QrCode size={20} color="#059669" />
                  <Text style={styles.modalTitle}>Pay With QR</Text>
                </View>
                <Pressable onPress={handleCloseUpiQr} disabled={submittingUtr} hitSlop={8} accessibilityLabel="Close" style={submittingUtr && { opacity: 0.4 }}>
                  <X size={20} color={colors.slate400} />
                </Pressable>
              </View>

              <View style={styles.locked}>
                <Text style={styles.lockedLabel}>LOCKED AMOUNT</Text>
                <Text style={styles.lockedValue}>₹{upiModal?.amount}</Text>
              </View>

              <View style={styles.qrCard}>
                <View>
                  <View style={styles.qrBox}>
                    {upiId ? (
                      <QRCode value={upiUrl} size={175} getRef={(c) => (qrRef.current = c)} />
                    ) : (
                      <Text style={{ width: 175, fontFamily: fonts.bold, fontSize: 12, color: "#E11D48" }}>UPI payment is not set up yet. Please choose another way to pay.</Text>
                    )}
                  </View>
                  <Pressable onPress={handleDownloadQr} disabled={downloadingQr || !upiId} accessibilityLabel="Save QR" style={styles.saveQr}>
                    {downloadingQr ? <ActivityIndicator size="small" color={colors.slate700} /> : <Download size={17} color={colors.slate700} />}
                  </Pressable>
                </View>
                <View style={styles.upiRow}>
                  <Text style={styles.upiText} numberOfLines={1}>{upiId}</Text>
                  <Pressable onPress={handleCopyUpi} style={styles.copyBtn} hitSlop={6}>
                    {copied ? <Check size={14} color="#059669" /> : <Copy size={14} color="#2563EB" />}
                    <Text style={styles.copyText}>{copied ? "Copied" : "Copy"}</Text>
                  </Pressable>
                </View>
              </View>

              <View style={{ gap: 12 }}>
                <Text style={styles.utrLabel}>ENTER 12-DIGIT UTR / UPI REF NO. <Text style={{ color: "#F43F5E" }}>*</Text></Text>
                <TextInput
                  value={utr}
                  onChangeText={(t) => setUtr(t.replace(/\D/g, "").slice(0, 12))}
                  placeholder="e.g. 402938491029"
                  placeholderTextColor={colors.slate400}
                  keyboardType="number-pad"
                  maxLength={12}
                  style={[styles.utrInput, utr ? { letterSpacing: 3, fontFamily: fonts.bold } : null]}
                  editable={!submittingUtr}
                />
                <Pressable
                  onPress={handleSubmitUtr}
                  disabled={submittingUtr || utr.length !== 12}
                  style={({ pressed }) => [styles.submitUtr, (submittingUtr || utr.length !== 12) && { opacity: 0.5 }, pressed && { transform: [{ scale: 0.98 }] }]}
                >
                  {submittingUtr ? (
                    <>
                      <ActivityIndicator size="small" color="#fff" />
                      <Text style={styles.submitUtrText}>Submitting...</Text>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={18} color="#fff" />
                      <Text style={styles.submitUtrText}>Submit Payment</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <RazorpayCheckout visible={Boolean(rzp)} options={rzp?.options} onSuccess={onRazorpaySuccess} onFailed={onRazorpayFailed} onDismiss={onRazorpayDismiss} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  header: { backgroundColor: "#fff", paddingHorizontal: 16, paddingBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: 12 },
  backBtn: { padding: 4, marginLeft: -4 },
  step: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate500, letterSpacing: 0.8 },
  headerTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.slate900, marginTop: 2 },
  secure: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: colors.slate100, borderWidth: 1, borderColor: colors.slate200 },
  secureText: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate700 },
  main: { padding: 16, paddingTop: 14, gap: 14, paddingBottom: 40 },
  totalBox: { backgroundColor: "#EBF3FF", borderWidth: 1, borderColor: "#D0E2FF", borderRadius: 16, padding: 16 },
  totalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  totalLabel: { fontFamily: fonts.bold, fontSize: 14.5, color: "#1D4ED8" },
  totalValue: { fontFamily: fonts.black, fontSize: 17, color: "#1D4ED8" },
  breakdown: { marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(191,219,254,0.7)", gap: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  rowLabel: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.slate600, flexShrink: 1 },
  totalLine: { borderTopWidth: 1, borderTopColor: "rgba(191,219,254,0.5)", paddingTop: 6, marginTop: 2 },
  totalLineGrey: { borderTopWidth: 1, borderTopColor: colors.slate200, paddingTop: 6 },
  card: { backgroundColor: "#fff", borderRadius: 16, overflow: "hidden" },
  cardHead: { padding: 16, flexDirection: "row", alignItems: "center", gap: 14 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.slate900 },
  cardSub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 2 },
  cardBody: { paddingHorizontal: 16, paddingBottom: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.slate100 },
  noteBlue: { padding: 12, backgroundColor: "rgba(239,246,255,0.7)", borderRadius: 12, borderWidth: 1, borderColor: "#DBEAFE" },
  noteGrey: { padding: 12, backgroundColor: colors.slate50, borderRadius: 12, borderWidth: 1, borderColor: "rgba(226,232,240,0.6)" },
  noteText: { fontFamily: fonts.regular, fontSize: 11.5, color: colors.slate600, lineHeight: 17 },
  codHint: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 },
  noWhatsapp: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate500 },
  yellowBtn: { backgroundColor: YELLOW, paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, shadowColor: "#F59E0B", shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  yellowBtnText: { fontFamily: fonts.extrabold, fontSize: 15, color: colors.slate900 },
  footer: { paddingTop: 32, paddingBottom: 16, alignItems: "center", gap: 8 },
  footerText: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate400 },
  backdrop: { flex: 1, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center", padding: 16 },
  modal: { backgroundColor: "#fff", borderRadius: 24, width: "100%", maxWidth: 448, maxHeight: "92%", padding: 20 },
  modalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: colors.slate100, paddingBottom: 12 },
  modalTitle: { fontFamily: fonts.black, fontSize: 16, color: colors.slate900 },
  locked: { backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#A7F3D0", borderRadius: 16, padding: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  lockedLabel: { fontFamily: fonts.bold, fontSize: 12, color: "#064E3B", letterSpacing: 0.8 },
  lockedValue: { fontFamily: fonts.black, fontSize: 20, color: "#047857" },
  qrCard: { backgroundColor: colors.slate50, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)", alignItems: "center", gap: 12 },
  qrBox: { backgroundColor: "#fff", padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.slate200 },
  saveQr: { position: "absolute", top: -8, right: -8, height: 36, width: 36, borderRadius: 18, backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200, alignItems: "center", justifyContent: "center", elevation: 3 },
  upiRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.slate200, alignSelf: "stretch" },
  upiText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate600, flex: 1 },
  copyBtn: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: 8 },
  copyText: { fontFamily: fonts.bold, fontSize: 11, color: "#2563EB" },
  utrLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate800, letterSpacing: 0.6 },
  utrInput: { borderWidth: 1, borderColor: colors.slate300, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, fontSize: 16, color: colors.slate900, textAlign: "center", fontFamily: fonts.regular },
  submitUtr: { backgroundColor: "#059669", paddingVertical: 14, paddingHorizontal: 24, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitUtrText: { fontFamily: fonts.extrabold, fontSize: 15, color: "#fff" },
});
