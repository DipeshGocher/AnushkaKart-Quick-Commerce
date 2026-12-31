import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, Modal, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import TextInput from "../components/TextInput";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ArrowRight, Landmark, X, Clock } from "lucide-react-native";
import AccountHeader from "./AccountHeader";
import { customerApi } from "../api/customerApi";
import { toast } from "../utils/toast";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import SlideModal from "../components/SlideModal";
import {
  accountPayload, accountProblem, accountSummary, amountProblem, cleanAmountInput, emptyAccountForm, formatRupees, historyBadge, MIN_WITHDRAWAL,
} from "../utils/walletWithdraw";

// Port of customer/pages/WalletPage.jsx (refund wallet + withdraw to bank / UPI). Login required.
const pad = (n) => String(n).padStart(2, "0");
const formatDate = (d) => {
  if (!d) return "";
  const date = new Date(d);
  const now = new Date();
  const h = date.getHours();
  const time = `${pad(h % 12 || 12)}:${pad(date.getMinutes())} ${h >= 12 ? "pm" : "am"}`;
  if (date.toDateString() === now.toDateString()) return `Today, ${time}`;
  const y = new Date(now);
  y.setDate(y.getDate() - 1);
  if (date.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}, ${time}`;
};

// Module level on purpose: a component made inside the screen would lose keyboard focus on every key.
const Field = (props) => <TextInput placeholderTextColor="#94A3B8" autoCorrect={false} {...props} style={styles.input} />;

const TONES = {
  green: { bg: "#ECFDF5", color: "#047857", border: "#D1FAE5" },
  red: { bg: "#FFF1F2", color: "#BE123C", border: "#FFE4E6" },
  amber: { bg: "#FFFBEB", color: "#B45309", border: "#FEF3C7" },
};

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [open, setOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(false);
  const [form, setForm] = useState(emptyAccountForm());
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const submitRef = useRef(false);

  const load = useCallback(async (quiet) => {
    try {
      const res = await customerApi.getWallet();
      setWallet(res.data?.result || null);
      setLoadError("");
    } catch (err) {
      if (quiet !== true) setLoadError(err?.response?.data?.message || "Could not load your wallet. Please try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  // an admin paid a withdrawal, a refund arrived: show it without reopening the screen
  useLiveRefresh(() => load(true), { topics: ["activity"] });

  const balance = wallet?.balance ?? 0;
  const hasAccount = Boolean(wallet?.account);
  const useSaved = hasAccount && !editingAccount;
  const canWithdraw = balance >= MIN_WITHDRAWAL;

  const openSheet = () => {
    setError("");
    setAmount("");
    setEditingAccount(false);
    setForm(emptyAccountForm(wallet?.account?.method || "bank"));
    setOpen(true);
  };
  const startEditing = () => {
    setEditingAccount(true);
    setForm(emptyAccountForm(wallet?.account?.method || "bank"));
  };
  const set = (patch) => {
    setError("");
    setForm((f) => ({ ...f, ...patch }));
  };

  const submit = async () => {
    if (submitRef.current) return; // block double submit (money request)
    const amountMsg = amountProblem(amount, balance);
    if (amountMsg) return setError(amountMsg);
    if (!useSaved) {
      const accMsg = accountProblem(form);
      if (accMsg) return setError(accMsg);
    }
    submitRef.current = true;
    setSubmitting(true);
    setError("");
    try {
      // A write: never retried automatically.
      await customerApi.withdrawWallet({ amount: Number(amount), ...(useSaved ? {} : { account: accountPayload(form) }) });
      toast.success("Request sent. We will send the money to your account soon.");
      setOpen(false);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || "Could not send your request. Please try again.");
    } finally {
      submitRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AccountHeader title="Wallet" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110, gap: 16 }} showsVerticalScrollIndicator={false}>
        <View style={styles.balanceCard}>
          <Text style={styles.small}>Refund Wallet</Text>
          <Text style={styles.balance}>{loading ? "..." : formatRupees(balance)}</Text>
          <Text style={styles.note}>Money from your returns and cancelled orders. You can send it to your bank account or UPI.</Text>
          {!!loadError && <Text style={styles.err}>{loadError}</Text>}

          {wallet?.inProcess > 0 && (
            <View style={styles.inProcess}>
              <Clock size={14} color="#92400E" style={{ marginTop: 2 }} />
              <Text style={styles.inProcessText}>{formatRupees(wallet.inProcess)} is waiting to be sent to your account.</Text>
            </View>
          )}

          {hasAccount && (
            <Text style={[styles.note, { marginTop: 16, color: "#64748B" }]}>
              Money goes to: <Text style={{ color: "#1E293B" }}>{accountSummary(wallet.account)}</Text>
            </Text>
          )}

          <Pressable onPress={openSheet} disabled={loading || !canWithdraw} style={[styles.withdrawBtn, (loading || !canWithdraw) && { opacity: 0.45 }]}>
            <Landmark size={15} color="#fff" />
            <Text style={styles.withdrawText}>Withdraw to Bank</Text>
            <ArrowRight size={14} color="#fff" strokeWidth={3} />
          </Pressable>
          {!loading && !canWithdraw && (
            <Text style={[styles.note, { marginTop: 8, fontSize: 11 }]}>You can withdraw once you have at least {formatRupees(MIN_WITHDRAWAL)} in your wallet.</Text>
          )}
        </View>

        <View style={styles.historyCard}>
          <View style={styles.historyHead}><Text style={styles.historyTitle}>History</Text></View>
          {loading ? (
            <View style={{ paddingVertical: 24, alignItems: "center" }}><Text style={styles.empty}>Loading...</Text></View>
          ) : !wallet || !wallet.history || wallet.history.length === 0 ? (
            <View style={{ paddingVertical: 24, alignItems: "center", paddingHorizontal: 24 }}>
              <Text style={styles.emptyTitle}>No refunds yet</Text>
              <Text style={styles.empty}>Refunds for returned or cancelled orders will appear here.</Text>
            </View>
          ) : (
            wallet.history.map((tx, i) => {
              const badge = historyBadge(tx);
              const credit = tx.type === "credit";
              const tone = badge ? TONES[badge.tone] : null;
              return (
                <View key={tx.id || i} style={[styles.txRow, i < wallet.history.length - 1 && styles.txLine]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txTitle}>{tx.title}</Text>
                    <Text style={styles.txDate}>{formatDate(tx.date)}</Text>
                    {!!tx.orderId && <Text style={styles.txMeta}>Order #{tx.orderId}</Text>}
                    {badge && (
                      <View style={[styles.badge, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                        <Text style={[styles.badgeText, { color: tone.color }]}>{badge.text}</Text>
                      </View>
                    )}
                    {!!tx.reference && <Text style={[styles.txMeta, { marginTop: 4 }]}>Reference: {tx.reference}</Text>}
                    {!!tx.reason && <Text style={styles.txReason}>Reason: {tx.reason}</Text>}
                  </View>
                  <Text style={[styles.txAmount, credit && { color: "#059669" }]}>{credit ? "+" : "-"}{formatRupees(tx.amount)}</Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      <SlideModal dim="rgba(0,0,0,0.4)" visible={open} transparent onRequestClose={() => !submitting && setOpen(false)} statusBarTranslucent>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
          <Pressable style={styles.backdrop} onPress={() => !submitting && setOpen(false)} />
          <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.sheetTitle}>Withdraw to your account</Text>
                <Pressable onPress={() => !submitting && setOpen(false)} hitSlop={8} style={{ padding: 8, marginRight: -8 }}>
                  <X size={18} color="#0F172A" />
                </Pressable>
              </View>

              <View>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                  <Text style={styles.fieldLabel}>Amount (you have {formatRupees(balance)})</Text>
                  <Pressable onPress={() => { setError(""); setAmount(String(balance)); }}>
                    <Text style={styles.link}>Withdraw all</Text>
                  </Pressable>
                </View>
                <Field value={amount} onChangeText={(v) => { setError(""); setAmount(cleanAmountInput(v)); }} keyboardType="decimal-pad" placeholder={`Minimum ${formatRupees(MIN_WITHDRAWAL)}`} />
              </View>

              {useSaved ? (
                <View style={styles.saved}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.savedLabel}>Send money to</Text>
                    <Text style={styles.savedValue} numberOfLines={1}>{accountSummary(wallet.account)}</Text>
                  </View>
                  <Pressable onPress={startEditing}><Text style={styles.link}>Change</Text></Pressable>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  <View style={styles.seg}>
                    {[["bank", "Bank account"], ["upi", "UPI ID"]].map(([m, label]) => (
                      <Pressable key={m} onPress={() => set({ method: m })} style={[styles.segBtn, form.method === m && styles.segOn]}>
                        <Text style={[styles.segText, form.method === m && { color: "#0F172A" }]}>{label}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {form.method === "bank" ? (
                    <>
                      <Field value={form.holderName} onChangeText={(v) => set({ holderName: v })} placeholder="Account holder name" autoCapitalize="words" />
                      <Field value={form.bankName} onChangeText={(v) => set({ bankName: v })} placeholder="Bank name" autoCapitalize="words" />
                      <Field value={form.accountNumber} onChangeText={(v) => set({ accountNumber: v.replace(/[^0-9 ]/g, "") })} placeholder="Account number" keyboardType="number-pad" />
                      <Field value={form.ifsc} onChangeText={(v) => set({ ifsc: v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11) })} placeholder="IFSC code (like SBIN0001234)" autoCapitalize="characters" />
                    </>
                  ) : (
                    <Field value={form.upiId} onChangeText={(v) => set({ upiId: v.replace(/\s/g, "") })} placeholder="UPI ID (like name@bank)" autoCapitalize="none" keyboardType="email-address" />
                  )}
                  {hasAccount && (
                    <Pressable onPress={() => { setEditingAccount(false); setError(""); }}>
                      <Text style={[styles.link, { color: "#64748B", fontFamily: fonts.bold }]}>Use my saved account instead</Text>
                    </Pressable>
                  )}
                </View>
              )}

              {!!error && <Text style={styles.err}>{error}</Text>}

              <Pressable onPress={submit} disabled={submitting} style={[styles.submit, submitting && { opacity: 0.6 }]}>
                {submitting && <ActivityIndicator size="small" color="#fff" />}
                <Text style={styles.submitText}>{submitting ? "Sending..." : amount ? `Withdraw ${formatRupees(amount)}` : "Withdraw"}</Text>
              </Pressable>
              <Text style={styles.foot}>The amount leaves your wallet now. If we cannot send it, it comes back to your wallet.</Text>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </SlideModal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  balanceCard: { backgroundColor: "#fff", borderRadius: 24, borderWidth: 1, borderColor: "#F1F5F9", padding: 24 },
  small: { fontFamily: fonts.bold, fontSize: 12, color: "#1E293B" },
  balance: { fontFamily: fonts.black, fontSize: 32, color: "#0F172A", marginTop: 6, letterSpacing: -0.5 },
  note: { fontFamily: fonts.semibold, fontSize: 12, color: "#94A3B8", marginTop: 6 },
  err: { fontFamily: fonts.bold, fontSize: 12, color: "#E11D48", marginTop: 12 },
  inProcess: { marginTop: 16, flexDirection: "row", gap: 8, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FEF3C7", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  inProcessText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12, color: "#92400E" },
  withdrawBtn: { marginTop: 20, height: 44, paddingHorizontal: 24, borderRadius: 22, backgroundColor: "#2E7D32", flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" },
  withdrawText: { fontFamily: fonts.black, fontSize: 12, color: "#fff" },
  historyCard: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", overflow: "hidden" },
  historyHead: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  historyTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1E293B" },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 14, color: "#64748B", marginBottom: 4 },
  empty: { fontFamily: fonts.semibold, fontSize: 12, color: "#94A3B8", textAlign: "center" },
  txRow: { paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 },
  txLine: { borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  txTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" },
  txDate: { fontFamily: fonts.medium, fontSize: 11, color: "#64748B" },
  txMeta: { fontFamily: fonts.regular, fontSize: 10, color: "#94A3B8" },
  txReason: { fontFamily: fonts.semibold, fontSize: 11, color: "#E11D48", marginTop: 4 },
  txAmount: { fontFamily: fonts.bold, fontSize: 14, color: "#0F172A" },
  badge: { alignSelf: "flex-start", marginTop: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  badgeText: { fontFamily: fonts.extrabold, fontSize: 10 },
  backdrop: { flex: 1, backgroundColor: "transparent" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "92%" },
  sheetTitle: { fontFamily: fonts.black, fontSize: 18, color: "#0F172A" },
  fieldLabel: { fontFamily: fonts.bold, fontSize: 12, color: "#475569" },
  link: { fontFamily: fonts.black, fontSize: 12, color: "#047857" },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff", fontFamily: fonts.semibold, fontSize: 14, color: "#0F172A" },
  saved: { borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#F8FAFC", padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  savedLabel: { fontFamily: fonts.bold, fontSize: 11, color: "#64748B" },
  savedValue: { fontFamily: fonts.bold, fontSize: 14, color: "#0F172A" },
  seg: { flexDirection: "row", backgroundColor: "#F1F5F9", padding: 4, borderRadius: 12 },
  segBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: "center" },
  segOn: { backgroundColor: "#fff" },
  segText: { fontFamily: fonts.bold, fontSize: 12, color: "#64748B" },
  submit: { height: 48, borderRadius: 16, backgroundColor: "#0F172A", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.black, fontSize: 14, color: "#fff" },
  foot: { fontFamily: fonts.regular, fontSize: 11, color: "#94A3B8", textAlign: "center" },
});
