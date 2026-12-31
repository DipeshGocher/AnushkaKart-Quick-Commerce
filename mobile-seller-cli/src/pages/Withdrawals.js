import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter } from "../navigation/router";
import { AlertCircle, ArrowRight, ArrowUpRight, Building2, CheckCircle2, Clock, Download, History, Info, Wallet, XCircle } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import Page from "../components/Page";
import { Pagination, SearchBox } from "../components/extras";
import { Button, Card, Sheet, VariantBadge } from "../components/ui";
import { usePanel, useSellerEarnings } from "../panel/PanelContext";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { shareCsv } from "../utils/shareFile";
import { toast } from "../utils/toast";

const PAGE_SIZE = 10;

export default function Withdrawals() {
  const router = useRouter();
  const { earningsData: data, earningsLoading: loading } = useSellerEarnings();
  const { refreshEarnings } = usePanel();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [page, setPage] = useState(1);
  const [profile, setProfile] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const loadProfile = useCallback(() => {
    sellerApi
      .getProfile()
      .then((res) => {
        if (res.data?.success) setProfile(res.data.result || res.data.data || null);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    loadProfile();
  }, [loadProfile]);
  useLiveRefresh(loadProfile, { topics: ["catalog", "activity"] });

  const bank = profile?.bankDetails;
  const bankAccount = bank?.accountNumber || profile?.accountNumber;
  const bankName = bank?.bankName || profile?.bankName;
  const ifsc = bank?.ifscCode || bank?.ifsc || profile?.ifsc;
  const hasBankLinked = Boolean(bankAccount && bankName);

  const history = useMemo(() => (Array.isArray(data?.ledger) ? data.ledger : []).filter((t) => String(t.type || "") === "Withdrawal"), [data?.ledger]);
  const balances = {
    available: Number(data.balances?.availableBalance ?? 0),
    onHold: Number(data.balances?.onHoldBalance ?? 0),
    pending: Math.abs(Number(data.balances?.pendingPayouts ?? 0)),
    lastWithdrawal: Math.abs(history[0]?.amount ?? 0),
  };

  const filtered = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return history.filter((item) => {
      const id = String(item.id ?? item.ref ?? "").toLowerCase();
      const status = String(item.status ?? "").toLowerCase();
      const method = String(item.method ?? item.customer ?? "").toLowerCase();
      const amountStr = Math.abs(Number(item.amount ?? 0)).toString();
      return !term || id.includes(term) || status.includes(term) || method.includes(term) || amountStr.includes(term);
    });
  }, [history, searchTerm]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const shown = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const downloadReceipt = async (item) => {
    const id = item.id || item.ref || item.reference || "withdrawal";
    const lines = ["Anushka Connect - Withdrawal Payout Receipt", `Receipt ID,${id}`, `Status,${item.status ?? "Pending"}`, `Date,${item.date ?? ""}`, `Time,${item.time ?? ""}`, `Amount,₹${Math.abs(item.amount ?? 0).toLocaleString()}`, `Payout Destination,${item.meta?.bankDetails?.bankName || item.customer || "Bank Transfer"}`];
    if (item.meta?.bankDetails?.accountNumber) lines.push(`Account Number,**** ${String(item.meta.bankDetails.accountNumber).slice(-4)}`);
    if (item.meta?.bankDetails?.ifscCode) lines.push(`IFSC Code,${item.meta.bankDetails.ifscCode}`);
    if (item.notes || item.reason) lines.push(`Notes,${item.notes || item.reason}`);
    try {
      await shareCsv(`withdrawal-receipt-${id}.csv`, lines.join("\n"));
      toast.success("Receipt ready");
    } catch {
      toast.error("Could not create the receipt");
    }
  };

  const submit = async () => {
    if (busy.current) return;
    if (!hasBankLinked) return toast.error("Please link your bank account in Profile before requesting a withdrawal.");
    const parsed = parseFloat(amount);
    if (!amount || isNaN(parsed) || parsed <= 0) return toast.error("Please enter a valid withdrawal amount.");
    if (parsed > balances.available) return toast.error(`Amount exceeds available balance (₹${balances.available.toLocaleString()}).`);
    busy.current = true;
    setSubmitting(true);
    try {
      const response = await sellerApi.requestWithdrawal({ amount: parsed });
      if (response.data.success) {
        toast.success("Withdrawal request submitted to admin successfully!");
        setOpen(false);
        setAmount("");
        refreshEarnings();
      }
    } catch (error) {
      // never retried by itself: the seller sees the message and decides
      toast.error(apiErrorMessage(error, "Failed to submit withdrawal request"));
    } finally {
      busy.current = false;
      setSubmitting(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshEarnings();
    setRefreshing(false);
  };

  if (loading && !refreshing) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ fontFamily: fonts.black, fontSize: 13, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2 }}>Loading Money Requests...</Text>
      </View>
    );
  }

  const stats = [
    { label: "Available Balance", value: balances.available, icon: Wallet, bg: "#ECFDF5", fg: "#059669", sub: "Ready to withdraw" },
    { label: "On Hold", value: balances.onHold, icon: Clock, bg: colors.brand50, fg: colors.brand600, sub: "Return window open" },
    { label: "Withdrawal Pending", value: balances.pending, icon: History, bg: "#FFFBEB", fg: "#D97706", sub: "Awaiting approval" },
    { label: "Last Withdrawal", value: balances.lastWithdrawal, icon: CheckCircle2, bg: colors.brand50, fg: colors.brand600, sub: "Sent to bank" },
  ];

  return (
    <Page onRefresh={onRefresh} refreshing={refreshing} title="Money Requests" subtitle="Request payouts and track your withdrawal history.">
      <Pressable onPress={() => setOpen(true)} style={s.newBtn} accessibilityRole="button">
        <ArrowUpRight size={16} color={colors.white} />
        <Text style={s.newBtnText}>New Request</Text>
      </Pressable>

      {stats.map((st) => (
        <Card key={st.label} style={{ padding: 20 }}>
          <View style={[s.sIcon, { backgroundColor: st.bg }]}>
            <st.icon size={20} color={st.fg} />
          </View>
          <Text style={s.sLabel}>{st.label}</Text>
          <Text style={s.sValue}>₹{st.value.toLocaleString()}</Text>
          <Text style={s.sSub}>{st.sub}</Text>
        </Card>
      ))}

      <Card style={{ padding: 16 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <History size={20} color={colors.brand500} />
          <Text style={{ fontFamily: fonts.black, fontSize: 16, color: colors.slate900 }}>Withdrawal History</Text>
        </View>
        <SearchBox value={searchTerm} onChangeText={setSearchTerm} placeholder="Search ID or Status..." />
        {filtered.length === 0 ? (
          <Text style={s.none}>{history.length === 0 ? "No withdrawal requests yet." : "No matches for your search."}</Text>
        ) : (
          shown.map((item, idx) => {
            const meta = item.meta?.bankDetails;
            const title = meta?.bankName || item.customer || "Bank Transfer";
            const sub = meta?.accountNumber ? `**** ${String(meta.accountNumber).slice(-4)}` : "";
            const settled = item.status === "Settled";
            const pend = item.status === "Pending" || item.status === "Processing";
            return (
              <View key={item.id || item.ref || item.reference || `wd-${idx}`} style={s.row}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.id}>{item.id}</Text>
                  <Text style={s.when}>{item.date} • {item.time}</Text>
                  <Text style={s.amt}>₹{Math.abs(item.amount).toLocaleString()}</Text>
                  <Text style={s.dest}>{title}{sub ? ` (${sub})` : ""}</Text>
                </View>
                <View style={{ alignItems: "flex-end", gap: 6 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    {settled ? <CheckCircle2 size={12} color="#047857" /> : pend ? <Clock size={12} color="#B45309" /> : <XCircle size={12} color="#BE123C" />}
                    <VariantBadge variant={settled ? "success" : pend ? "warning" : "error"} label={item.status} textStyle={{ fontFamily: fonts.black, textTransform: "uppercase", letterSpacing: 1 }} />
                  </View>
                  {item.reason ? <Text style={s.reason}>{item.reason}</Text> : null}
                  <Pressable onPress={() => downloadReceipt(item)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Text style={s.receipt}>Receipt</Text>
                    <Download size={12} color={colors.brand500} />
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
        {filtered.length > 0 ? <Pagination page={page} totalPages={totalPages} total={filtered.length} onPageChange={setPage} /> : null}
      </Card>

      <Sheet visible={open} onClose={() => !submitting && setOpen(false)} title="Request Withdrawal">
        <View style={{ padding: 16, paddingTop: 4, gap: 16 }}>
          <View style={s.availBox}>
            <View>
              <Text style={s.availLabel}>Available to Withdraw</Text>
              <Text style={s.availValue}>₹{balances.available.toLocaleString()}</Text>
            </View>
            <View style={s.infoIcon}>
              <Info size={24} color={colors.slate300} />
            </View>
          </View>
          <View>
            <Text style={s.availLabel}>Enter Amount</Text>
            <View style={[s.amountBox, !hasBankLinked && { backgroundColor: colors.slate100 }]}>
              <Text style={s.rupee}>₹</Text>
              <TextInput
                value={amount}
                onChangeText={(v) => setAmount(v.replace(/[^0-9.]/g, ""))}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={colors.slate300}
                editable={hasBankLinked}
                style={s.amountInput}
              />
            </View>
          </View>
          {hasBankLinked ? (
            <Pressable
              onPress={() => {
                setOpen(false);
                router.navigate("/profile");
              }}
              style={s.bankBox}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={s.bankLabel}>Transfer Destination</Text>
                <Text style={[s.bankLabel, { fontFamily: fonts.bold }]}>Edit in Profile</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 14, marginTop: 8 }}>
                <View style={s.bankIcon}>
                  <Building2 size={20} color={colors.brand500} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate900, textTransform: "uppercase" }}>{bankName}</Text>
                  <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: colors.slate600, textTransform: "uppercase" }}>
                    Acct Ending in **** {String(bankAccount).slice(-4)} • {ifsc ? `IFSC: ${ifsc}` : ""}
                  </Text>
                </View>
                <ArrowRight size={16} color={colors.slate300} />
              </View>
            </Pressable>
          ) : (
            <View style={s.noBank}>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <AlertCircle size={20} color="#D97706" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: fonts.black, fontSize: 12, color: "#78350F", textTransform: "uppercase" }}>No Bank Account Linked</Text>
                  <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: "#B45309", marginTop: 4 }}>Please add your bank account in Profile before requesting a withdrawal.</Text>
                </View>
              </View>
              <Button
                title="Add Bank Details in Profile"
                style={{ backgroundColor: "#D97706", borderColor: "#D97706", marginTop: 12 }}
                small
                onPress={() => {
                  setOpen(false);
                  router.navigate("/profile");
                }}
              />
            </View>
          )}
          <Button title={!hasBankLinked ? "LINK BANK ACCOUNT TO WITHDRAW" : "SUBMIT REQUEST"} variant="dark" onPress={submit} loading={submitting} disabled={!hasBankLinked} />
          <Text onPress={() => setOpen(false)} style={s.keep}>Nevermind, keep funds</Text>
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  newBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: colors.slate900, paddingVertical: 14, borderRadius: radius.xl },
  newBtnText: { fontFamily: fonts.black, fontSize: 12, color: colors.white, textTransform: "uppercase", letterSpacing: 1.5 },
  sIcon: { height: 40, width: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", marginBottom: 14 },
  sLabel: { fontFamily: fonts.black, fontSize: 12, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 4 },
  sValue: { fontFamily: fonts.black, fontSize: 30, color: colors.slate900 },
  sSub: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600, marginTop: 8, textTransform: "uppercase" },
  none: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate600, textAlign: "center", paddingVertical: 32 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.slate50, marginTop: 4 },
  id: { fontFamily: fonts.black, fontSize: 13, color: colors.slate900 },
  when: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, textTransform: "uppercase" },
  amt: { fontFamily: fonts.black, fontSize: 15, color: colors.slate900 },
  dest: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate800 },
  reason: { fontFamily: fonts.bold, fontSize: 9, color: colors.rose500, textTransform: "uppercase", fontStyle: "italic", maxWidth: 140, textAlign: "right" },
  receipt: { fontFamily: fonts.black, fontSize: 10, color: colors.brand500, textTransform: "uppercase", letterSpacing: 1.2 },
  availBox: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: colors.slate50, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: colors.slate100 },
  availLabel: { fontFamily: fonts.black, fontSize: 11, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 6 },
  availValue: { fontFamily: fonts.black, fontSize: 24, color: colors.brand600 },
  infoIcon: { height: 48, width: 48, borderRadius: 12, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  amountBox: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: colors.slate200, borderRadius: 16, paddingHorizontal: 18, backgroundColor: colors.white },
  rupee: { fontFamily: fonts.black, fontSize: 24, color: colors.slate300 },
  amountInput: { flex: 1, fontFamily: fonts.black, fontSize: 20, color: colors.slate900, paddingVertical: 14, paddingLeft: 8 },
  bankBox: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: "rgba(238,238,255,0.8)", backgroundColor: "rgba(245,245,255,0.6)" },
  bankLabel: { fontFamily: fonts.black, fontSize: 10, color: colors.brand600, textTransform: "uppercase", letterSpacing: 1 },
  bankIcon: { height: 40, width: 40, borderRadius: 12, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  noBank: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#FDE68A", backgroundColor: "#FFFBEB" },
  keep: { fontFamily: fonts.black, fontSize: 12, color: colors.slate600, textTransform: "uppercase", letterSpacing: 1.2, textAlign: "center", padding: 8 },
});
