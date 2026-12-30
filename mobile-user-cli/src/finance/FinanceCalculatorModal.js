import { useEffect, useMemo, useRef, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView, Image as RNImage, StyleSheet } from "react-native";
import TextInput from "../components/TextInput";
import * as Clipboard from "../native/clipboard";
import { Calculator, ChevronDown, Download, MessageCircle, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { customerApi } from "../api/customerApi";
import { apiErrorMessage } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { toast } from "../utils/toast";
import { emiMoney, emiDate, shareEmiPdf } from "./emiPdf";
import { validateEmiForm, checkDownPayment, defaultDownPaymentAmount, emiTotalPrice } from "./emiForm";
import { openWhatsappChat } from "./whatsappLink";
import { fonts } from "../theme";
import SlideModal from "../components/SlideModal";

/** 10 digit mobile number from the customer's account (it may be stored with +91). */
const accountPhone = (u) => String(u?.phone || u?.mobile || u?.phoneNumber || "").replace(/\D/g, "").slice(-10);
const accountName = (u) => String(u?.name || u?.fullName || [u?.firstName, u?.lastName].filter(Boolean).join(" ") || "").trim();

/**
 * Finance (EMI) calculator for one product (web components/finance/FinanceCalculatorModal.jsx). The product, variant and
 * price come from the server (not editable); the customer enters the down payment and sees every duration, then sends
 * the quotation on WhatsApp or shares it as a PDF.
 */
export default function FinanceCalculatorModal({ productId, variantKey, onClose }) {
  const insets = useSafeAreaInsets();
  const { user, isAuthenticated } = useAuth();

  const [info, setInfo] = useState(null); // { available, reason, config, product }
  const [infoError, setInfoError] = useState("");
  const [downPayment, setDownPayment] = useState("");
  const [months, setMonths] = useState("");
  const [name, setName] = useState(accountName(user));
  const [phone, setPhone] = useState(accountPhone(user));
  const edited = useRef({ name: false, phone: false });
  const [pan, setPan] = useState("");
  const [aadhaar, setAadhaar] = useState("");
  const [calc, setCalc] = useState({ loading: false, options: null, error: "" });
  const [working, setWorking] = useState(null); // "whatsapp" | "pdf" | null
  const [showSchedule, setShowSchedule] = useState(false);
  const calcSeq = useRef(0);
  const quoteCache = useRef({ key: "", data: null });

  // The profile can arrive after the window opens: fill name / phone again unless the customer already typed.
  useEffect(() => {
    const n = accountName(user);
    if (!edited.current.name && n) setName(n);
    const p = accountPhone(user);
    if (!edited.current.phone && p) setPhone(p);
  }, [user]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let alive = true;
    customerApi
      .getProfile()
      .then((res) => {
        const u = res?.data?.result;
        if (!alive || !u) return;
        const n = accountName(u);
        const p = accountPhone(u);
        if (!edited.current.name && n) setName((cur) => cur || n);
        if (!edited.current.phone && p) setPhone((cur) => cur || p);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isAuthenticated]);

  // Product details, auto-filled from the server.
  useEffect(() => {
    let alive = true;
    setInfo(null);
    setInfoError("");
    customerApi
      .getEmiProductInfo(productId, variantKey)
      .then((res) => {
        if (!alive) return;
        const data = res.data?.result || null;
        setInfo(data);
        if (data?.available) {
          setDownPayment(String(defaultDownPaymentAmount(data.product.price, data.config.defaultDownPaymentPercent, data.config.minDownPaymentPercent)));
        }
      })
      .catch((err) => alive && setInfoError(apiErrorMessage(err, "Could not load finance details. Please try again.")));
    return () => {
      alive = false;
    };
  }, [productId, variantKey]);

  const price = info?.product?.price || 0;
  const minPercent = info?.config?.minDownPaymentPercent || 0;
  const defaultPercent = Math.max(info?.config?.defaultDownPaymentPercent || 0, minPercent);
  const dp = useMemo(() => checkDownPayment(price, minPercent, downPayment), [price, minPercent, downPayment]);

  // Live calculation of every duration the admin allows (the server does the maths). Nothing is requested while the
  // down payment is invalid. These are read-only calculations, so a repeat on a new down payment is safe.
  useEffect(() => {
    if (!info?.available || !dp.ok) {
      calcSeq.current += 1;
      setCalc({ loading: false, options: null, error: "" });
      return undefined;
    }
    const seq = ++calcSeq.current;
    setCalc((c) => ({ ...c, loading: true, error: "" }));
    const timer = setTimeout(async () => {
      try {
        const res = await customerApi.calculateEmiOptions({ productId, variantSku: variantKey, downPayment: Number(downPayment) });
        if (seq === calcSeq.current) setCalc({ loading: false, options: res.data?.result?.options || [], error: "" });
      } catch (err) {
        if (seq === calcSeq.current) setCalc({ loading: false, options: null, error: apiErrorMessage(err, "Could not calculate. Please try again.") });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [info, productId, variantKey, downPayment, dp.ok]);

  // Until the customer taps a duration, the shortest one is chosen so the interest box is never empty.
  useEffect(() => {
    const list = calc.options;
    if (!list || !list.length) return;
    if (!list.some((o) => String(o.months) === String(months))) setMonths(String(list[0].months));
  }, [calc.options, months]);

  const selected = useMemo(() => (calc.options || []).find((o) => String(o.months) === String(months)) || null, [calc.options, months]);
  const form = useMemo(() => ({ name, phone, pan, aadhaar }), [name, phone, pan, aadhaar]);

  /** One saved quotation per set of inputs, shared by both buttons. */
  const ensureQuote = async () => {
    const key = JSON.stringify([productId, variantKey, downPayment, months, form]);
    if (quoteCache.current.key === key && quoteCache.current.data) return quoteCache.current.data;
    const res = await customerApi.createEmiQuote({
      productId,
      variantSku: variantKey,
      downPayment: Number(downPayment),
      months: Number(months),
      customer: { name: form.name, phone: form.phone, pan: form.pan, aadhaar: form.aadhaar },
    });
    const data = res.data?.result;
    quoteCache.current = { key, data };
    return data;
  };

  const precheck = () => {
    const problem = validateEmiForm(form, { hasResult: Boolean(selected && !calc.loading) });
    if (problem) {
      toast.error(problem);
      return false;
    }
    return true;
  };

  const sendWhatsapp = async () => {
    if (working || !precheck()) return;
    setWorking("whatsapp");
    try {
      const data = await ensureQuote();
      // Copy the message first: if WhatsApp opens the chat without the text it can just be pasted.
      await Clipboard.setStringAsync(String(data.message || "")).catch(() => {});
      const opened = await openWhatsappChat(data.whatsappUrl);
      if (opened) toast.success("Quotation saved. WhatsApp is opening - press Send.");
      else toast.error("Quotation saved, but WhatsApp could not be opened. The message is copied - paste it in WhatsApp.");
    } catch (err) {
      toast.error(apiErrorMessage(err, "Could not create the quotation. Please try again."));
    } finally {
      setWorking(null);
    }
  };

  const savePdf = async () => {
    if (working || !precheck()) return;
    setWorking("pdf");
    try {
      const data = await ensureQuote();
      await shareEmiPdf({ quote: data.quote, print: data.print });
    } catch (err) {
      // only a failed request is a network problem; a PDF/share failure must not say "No internet"
      toast.error(err?.isAxiosError ? apiErrorMessage(err, "Could not create the PDF. Please try again.") : "Could not create the PDF. Please try again.");
    } finally {
      setWorking(null);
    }
  };

  const r = calc.loading ? null : selected?.result || null;
  const loanAmount = dp.ok ? price - Number(downPayment) : null;
  const fileCharge = dp.ok && calc.options?.length ? calc.options[0].result.fileCharge : null;
  const close = () => {
    if (!working) onClose();
  };

  return (
    <SlideModal dim="rgba(15,23,42,0.55)" visible transparent onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} />
        <View style={styles.sheet}>
          <View style={styles.head}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
              <View style={styles.headIcon}>
                <Calculator size={19} color="#2563EB" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.headTitle}>EMI / Finance Calculator</Text>
                <Text style={styles.headSub}>Check your EMI and send the quotation to the shop</Text>
              </View>
            </View>
            <Pressable onPress={close} hitSlop={8} style={{ padding: 8 }} accessibilityLabel="Close">
              <X size={20} color="#64748B" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {!info && !infoError && (
              <View style={{ paddingVertical: 56, alignItems: "center" }}>
                <ActivityIndicator size="large" color="#2563EB" />
              </View>
            )}
            {!!infoError && <Text style={styles.errBox}>{infoError}</Text>}
            {info && !info.available && <Text style={styles.warnBox}>{info.reason || "Finance is not available for this product."}</Text>}

            {info?.available && (
              <>
                {/* Product (auto-filled) */}
                <View style={[styles.section, { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 }]}>
                  {info.product.image ? <RNImage source={{ uri: info.product.image }} style={styles.prodImg} /> : <View style={styles.prodImg} />}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={2} style={styles.prodName}>
                      {info.product.name}
                    </Text>
                    {!!info.product.variantName && <Text style={styles.prodVariant}>{info.product.variantName}</Text>}
                    <Text style={styles.prodPrice}>{emiMoney(info.product.price)}</Text>
                  </View>
                </View>

                {/* Inputs */}
                <View style={[styles.section, { gap: 14 }]}>
                  <View>
                    <Text style={styles.label}>Product Cost (₹)</Text>
                    <TextInput style={[styles.input, { backgroundColor: "#F8FAFC", fontFamily: fonts.semibold }]} value={String(price)} editable={false} />
                  </View>
                  <View>
                    <Text style={styles.label}>{`Down Payment (₹) ${defaultPercent > 0 ? `• Auto ${defaultPercent}%` : ""} *`}</Text>
                    <TextInput
                      style={[styles.input, dp.error ? { borderColor: "#FB7185" } : null]}
                      keyboardType="number-pad"
                      placeholder="Amount you pay now"
                      placeholderTextColor="#94A3B8"
                      value={downPayment}
                      onChangeText={(t) => setDownPayment(t.replace(/\D/g, "").slice(0, 8))}
                    />
                    {dp.error ? <Text style={styles.dpError}>{dp.error}</Text> : minPercent > 0 ? <Text style={styles.dpHint}>{`Minimum down payment: ${emiMoney(dp.minAmount)} (${minPercent}%)`}</Text> : null}
                  </View>
                  <View style={styles.pairRow}>
                    <View style={[styles.tile, { padding: 12 }]}>
                      <Text style={styles.tileLabel}>Down Payment</Text>
                      <Text style={styles.tileValue}>{downPayment === "" ? "—" : `${dp.percent.toFixed(2)}%`}</Text>
                    </View>
                    <View style={[styles.tile, { padding: 12 }]}>
                      <Text style={styles.tileLabel}>{`Interest${selected ? ` · ${selected.months} ${selected.months === 1 ? "Month" : "Months"}` : ""}`}</Text>
                      <Text style={styles.tileValue}>{dp.ok && selected && !calc.loading ? emiMoney(selected.interest ?? selected.result.interest) : "—"}</Text>
                    </View>
                  </View>
                  <View style={styles.pairRow}>
                    <View style={[styles.tile, { padding: 14 }]}>
                      <Text style={styles.tileLabel}>Loan Amount</Text>
                      <Text style={[styles.tileValue, { fontSize: 19 }]}>{loanAmount === null ? "—" : emiMoney(loanAmount)}</Text>
                    </View>
                    <View style={[styles.tile, { padding: 14 }]}>
                      <Text style={styles.tileLabel}>Finance Charge</Text>
                      <Text style={[styles.tileValue, { fontSize: 19 }]}>{fileCharge === null ? "—" : emiMoney(fileCharge)}</Text>
                    </View>
                  </View>
                  {/* What the mobile finally costs with the chosen duration: down payment + all EMIs. */}
                  <View style={styles.totalBox}>
                    <Text style={styles.totalLabel}>{`Total Price on EMI${r ? ` · ${r.months} ${r.months === 1 ? "Month" : "Months"}` : ""}`}</Text>
                    <Text style={styles.totalValue}>{dp.ok && r ? emiMoney(emiTotalPrice(r)) : "—"}</Text>
                    {dp.ok && r && (
                      <View style={styles.totalRows}>
                        {[
                          ["Mobile price", r.price],
                          ["+ Interest", r.interest],
                          ["+ Finance charge", r.fileCharge],
                        ].map(([label, amount]) => (
                          <View key={label} style={styles.totalRow}>
                            <Text style={styles.totalRowText}>{label}</Text>
                            <Text style={styles.totalRowText}>{emiMoney(amount)}</Text>
                          </View>
                        ))}
                        <Text style={styles.totalSplit}>{`You pay ${emiMoney(r.downPayment)} now and ${emiMoney(r.totalPayable)} in EMIs.`}</Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* EMI options */}
                <View style={styles.section}>
                  <Text style={styles.detailsTitle}>EMI Details</Text>
                  {!dp.ok && <Text style={styles.plain}>Enter a valid down payment to see your EMI options.</Text>}
                  {dp.ok && calc.loading && !calc.options && (
                    <View style={{ paddingVertical: 12, flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <ActivityIndicator size="small" color="#64748B" />
                      <Text style={styles.plain}>Calculating…</Text>
                    </View>
                  )}
                  {!!calc.error && !calc.loading && <Text style={[styles.plain, { color: "#E11D48" }]}>{calc.error}</Text>}
                  {dp.ok && calc.options && (
                    <View style={{ gap: 10, opacity: calc.loading ? 0.5 : 1 }}>
                      <Text style={styles.tapHint}>Tap a duration to choose it.</Text>
                      {calc.options.map((o) => {
                        const active = String(o.months) === String(months);
                        return (
                          <Pressable key={o.months} onPress={() => setMonths(String(o.months))} accessibilityState={{ selected: active }} style={[styles.option, active ? { borderColor: "#10B981", backgroundColor: "#ECFDF5", borderWidth: 2 } : { borderColor: "#E2E8F0", backgroundColor: "#FFFFFF" }]}>
                            <Text style={[styles.optionMonths, { flex: 1 }]}>{`${o.months} ${o.months === 1 ? "Month" : "Months"}`}</Text>
                            <View style={{ flex: 1, alignItems: "center" }}>
                              <Text style={styles.optionSmall}>{o.result.emiVaries ? "First EMI" : "Monthly EMI"}</Text>
                              <Text style={styles.optionEmi}>{emiMoney(o.result.monthlyEmi)}</Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}

                  {r && (
                    <View style={{ marginTop: 14 }}>
                      <Text style={styles.total}>
                        {"Total payable: "}
                        <Text style={{ fontFamily: fonts.bold, color: "#1E293B" }}>{emiMoney(r.totalPayable)}</Text>
                        {" (loan + interest + finance charge)"}
                      </Text>
                      <Pressable onPress={() => setShowSchedule((s) => !s)} style={styles.scheduleBtn}>
                        <Text style={styles.scheduleBtnText}>{`${showSchedule ? "Hide" : "Show"} all instalments`}</Text>
                        <ChevronDown size={14} color="#2563EB" style={showSchedule ? { transform: [{ rotate: "180deg" }] } : undefined} />
                      </Pressable>
                      {showSchedule && (
                        <View style={styles.table}>
                          <View style={[styles.tr, { backgroundColor: "#F8FAFC" }]}>
                            <Text style={[styles.th, { width: 36 }]}>#</Text>
                            <Text style={[styles.th, { flex: 1 }]}>Due date</Text>
                            <Text style={[styles.th, { textAlign: "right", width: 110 }]}>EMI</Text>
                          </View>
                          {r.schedule.map((s) => (
                            <View key={s.no} style={[styles.tr, { borderTopWidth: 1, borderTopColor: "#F1F5F9" }]}>
                              <Text style={[styles.td, { width: 36 }]}>{s.no}</Text>
                              <Text style={[styles.td, { flex: 1 }]}>{emiDate(s.dueDate)}</Text>
                              <Text style={[styles.td, { textAlign: "right", width: 110, fontFamily: fonts.semibold }]}>{emiMoney(s.amount)}</Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  )}
                </View>

                {/* Customer details */}
                <View style={[styles.section, { gap: 12 }]}>
                  <Text style={styles.yourDetails}>Your details</Text>
                  <View>
                    <Text style={styles.label}>Full name *</Text>
                    <TextInput
                      style={styles.input}
                      autoComplete="name"
                      textContentType="name"
                      placeholder="Your full name"
                      placeholderTextColor="#94A3B8"
                      value={name}
                      onChangeText={(t) => {
                        edited.current.name = true;
                        setName(t);
                      }}
                    />
                  </View>
                  <View>
                    <Text style={styles.label}>Mobile number *</Text>
                    <TextInput
                      style={styles.input}
                      keyboardType="phone-pad"
                      autoComplete="tel"
                      maxLength={10}
                      placeholder="10 digit mobile number"
                      placeholderTextColor="#94A3B8"
                      value={phone}
                      onChangeText={(t) => {
                        edited.current.phone = true;
                        setPhone(t.replace(/\D/g, ""));
                      }}
                    />
                  </View>
                  <View style={styles.pairRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>PAN (optional)</Text>
                      <TextInput style={styles.input} autoCapitalize="characters" autoCorrect={false} maxLength={10} placeholder="ABCDE1234F" placeholderTextColor="#94A3B8" value={pan} onChangeText={(t) => setPan(t.toUpperCase().replace(/[^A-Z0-9]/g, ""))} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Aadhaar (optional)</Text>
                      <TextInput style={styles.input} keyboardType="number-pad" maxLength={12} placeholder="12 digits" placeholderTextColor="#94A3B8" value={aadhaar} onChangeText={(t) => setAadhaar(t.replace(/\D/g, ""))} />
                    </View>
                  </View>
                  <Text style={styles.note}>PAN and Aadhaar are stored encrypted and only the last digits are shown in the WhatsApp message.</Text>
                </View>
              </>
            )}
          </ScrollView>

          {info?.available && (
            <View style={[styles.footer, { paddingBottom: 12 + insets.bottom }]}>
              <Pressable onPress={sendWhatsapp} disabled={Boolean(working) || !r} style={[styles.footBtn, { backgroundColor: "#25D366" }, (working || !r) && { opacity: 0.5 }]}>
                {working === "whatsapp" ? <ActivityIndicator size="small" color="#FFFFFF" /> : <MessageCircle size={17} color="#FFFFFF" />}
                <Text style={styles.footBtnText}>Send on WhatsApp</Text>
              </Pressable>
              <Pressable onPress={savePdf} disabled={Boolean(working) || !r} style={[styles.footBtn, { backgroundColor: "#0F172A" }, (working || !r) && { opacity: 0.5 }]}>
                {working === "pdf" ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Download size={17} color="#FFFFFF" />}
                <Text style={styles.footBtnText}>Download PDF</Text>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SlideModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" },
  sheet: { maxHeight: "94%", backgroundColor: "#F5F7FA", borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingVertical: 16, backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  headIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#EFF6FF", alignItems: "center", justifyContent: "center" },
  headTitle: { fontSize: 16, fontFamily: fonts.extrabold, color: "#0F172A" },
  headSub: { fontSize: 11.5, fontFamily: fonts.regular, color: "#64748B" },
  body: { padding: 16, rowGap: 14 },
  errBox: { fontSize: 14, fontFamily: fonts.regular, color: "#E11D48", backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FFE4E6", borderRadius: 12, padding: 12 },
  warnBox: { fontSize: 14, fontFamily: fonts.regular, color: "#92400E", backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FEF3C7", borderRadius: 12, padding: 12 },
  section: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#F1F5F9" },
  prodImg: { width: 64, height: 64, borderRadius: 12, backgroundColor: "#F1F5F9" },
  prodName: { fontSize: 14, fontFamily: fonts.bold, color: "#0F172A", lineHeight: 19 },
  prodVariant: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B", marginTop: 2 },
  prodPrice: { fontSize: 16, fontFamily: fonts.extrabold, color: "#0F172A", marginTop: 4 },
  label: { fontSize: 12, fontFamily: fonts.semibold, color: "#475569", marginBottom: 6 },
  input: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 12, backgroundColor: "#FFFFFF", paddingHorizontal: 14, paddingVertical: 11, fontSize: 15, fontFamily: fonts.regular, color: "#0F172A" },
  dpError: { fontSize: 12, fontFamily: fonts.semibold, color: "#E11D48", marginTop: 6 },
  dpHint: { fontSize: 11.5, fontFamily: fonts.regular, color: "#64748B", marginTop: 6 },
  pairRow: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, backgroundColor: "#ECFDF5", borderRadius: 12, alignItems: "center" },
  tileLabel: { fontSize: 11, fontFamily: fonts.regular, color: "#64748B", marginBottom: 2, textAlign: "center" },
  tileValue: { fontSize: 16, fontFamily: fonts.extrabold, color: "#065F46", textAlign: "center" },
  detailsTitle: { fontSize: 14, fontFamily: fonts.extrabold, color: "#0F172A", backgroundColor: "#ECFDF5", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  plain: { fontSize: 13, fontFamily: fonts.regular, color: "#64748B" },
  tapHint: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B" },
  option: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 12 },
  optionMonths: { fontSize: 12.5, fontFamily: fonts.regular, color: "#475569", textAlign: "center" },
  optionSmall: { fontSize: 10.5, fontFamily: fonts.regular, color: "#64748B" },
  optionEmi: { fontSize: 14, fontFamily: fonts.extrabold, color: "#065F46" },
  total: { fontSize: 12.5, fontFamily: fonts.regular, color: "#64748B" },
  totalBox: { backgroundColor: "#047857", borderRadius: 12, padding: 16 },
  totalLabel: { fontSize: 12, fontFamily: fonts.regular, color: "#D1FAE5", textAlign: "center" },
  totalValue: { fontSize: 25, fontFamily: fonts.extrabold, color: "#FFFFFF", textAlign: "center", marginTop: 2 },
  totalRows: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.25)", gap: 4 },
  totalRow: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  totalRowText: { fontSize: 12.5, fontFamily: fonts.regular, color: "#FFFFFF" },
  totalSplit: { fontSize: 11.5, fontFamily: fonts.regular, color: "#D1FAE5", paddingTop: 4 },
  scheduleBtn: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
  scheduleBtnText: { fontSize: 12.5, fontFamily: fonts.bold, color: "#2563EB" },
  table: { marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: "#F1F5F9", overflow: "hidden" },
  tr: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 7 },
  th: { fontSize: 12.5, fontFamily: fonts.semibold, color: "#64748B" },
  td: { fontSize: 12.5, fontFamily: fonts.regular, color: "#0F172A" },
  yourDetails: { fontSize: 14, fontFamily: fonts.extrabold, color: "#0F172A" },
  note: { fontSize: 11.5, fontFamily: fonts.regular, color: "#64748B", lineHeight: 17 },
  footer: { flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  footBtn: { flex: 1, borderRadius: 12, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  footBtnText: { fontSize: 14, fontFamily: fonts.extrabold, color: "#FFFFFF" },
});
