import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import TextInput from "../../components/TextInput";
import { useRouter } from "../../navigation/router";
import { Image } from "../../components/Img";
import { AlertCircle, ArrowRight, CheckCircle2, ChevronLeft, Clock, IndianRupee, RotateCw, Wallet, XCircle } from "lucide-react-native";
import Page from "../../components/Page";
import { Dialog } from "../../components/ui";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { toast } from "../../utils/toast";
import { apiMessage } from "../../utils/format";
import { colors, fonts } from "../../theme";
import useLiveRefresh from "../../live/useLiveRefresh";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const inr = (n) => Number(n || 0).toLocaleString("en-IN");

export default function Withdrawals() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [amount, setAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [open, setOpen] = useState(false);
  const [stats, setStats] = useState({ availableBalance: 0, pendingWithdrawals: 0, history: [] });

  const fetchData = useCallback(async (quiet) => {
    try {
      if (quiet !== true) setFetching(true);
      const [wdr, wallet] = await Promise.allSettled([deliveryApi.getWithdrawals(), deliveryApi.getWalletSummary()]);
      let available = 0;
      let pending = 0;
      let history = [];
      if (wdr.status === "fulfilled" && wdr.value?.data?.success) {
        const d = wdr.value.data.result || {};
        available = Number(d.availableBalance) || 0;
        pending = Number(d.pendingWithdrawals) || 0;
        const raw = d.history || d.transactions || [];
        history = Array.isArray(raw) ? raw : [];
      } else {
        // second try: work it out from the earnings list
        try {
          const er = await deliveryApi.getEarnings();
          if (er?.data?.success) {
            const r = er.data.result || {};
            const txs = r.transactions || r.recentTransactions || [];
            const settledW = txs.filter((t) => t.type?.includes("Withdrawal") && t.status === "Settled").reduce((a, t) => a + Math.abs(t.amount || 0), 0);
            const pendingP = txs.filter((t) => t.type?.includes("Withdrawal") && (t.status === "Pending" || t.status === "Processing")).reduce((a, t) => a + Math.abs(t.amount || 0), 0);
            available = Math.max(0, (r.totalEarnings || 0) - settledW - pendingP);
            pending = pendingP;
            history = txs.filter((t) => t.type?.includes("Withdrawal"));
          }
        } catch {
          /* nothing more to try */
        }
      }
      if (wallet.status === "fulfilled" && wallet.value?.data?.success) {
        const w = wallet.value.data.result || {};
        if (typeof w.availableBalance === "number" && w.availableBalance >= 0) available = w.availableBalance;
        if (typeof w.pendingBalance === "number" && w.pendingBalance >= 0) pending = w.pendingBalance;
      }
      setStats({ availableBalance: available, pendingWithdrawals: pending, history });
    } catch {
      if (quiet !== true) toast.error("Failed to load withdrawal data");
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);
  // the admin paid or rejected a request
  useLiveRefresh(() => fetchData(true), { topics: ["activity"] });

  const bank = user?.bankDetails || {};
  const upi = bank.upiId || user?.upiId;
  const acc = bank.accountNumber || user?.accountNumber;

  const request = async () => {
    if (loading) return;
    const n = Number(amount);
    if (!amount || Number.isNaN(n) || n <= 0) return toast.error("Please enter a valid amount");
    if (n > stats.availableBalance) return toast.error(`Insufficient balance. Max withdrawable: ₹${inr(stats.availableBalance)}`);
    if (!upi && !acc) {
      toast.error("Please link your Bank Account or UPI ID first in Bank Account page.");
      setOpen(false);
      router.push("/profile/bank-account");
      return;
    }
    setLoading(true);
    try {
      const res = await deliveryApi.requestWithdrawal({ amount: n });
      if (res.data.success) {
        toast.success("Withdrawal request submitted successfully!");
        setOpen(false);
        setAmount("");
        await fetchData();
      } else {
        toast.error(res.data.message || "Failed to submit request");
      }
    } catch (e) {
      toast.error(apiMessage(e, "Failed to submit request"));
    } finally {
      setLoading(false);
    }
  };

  const bad = loading || !amount || Number(amount) <= 0 || Number(amount) > stats.availableBalance;

  const header = (
    <View style={[s.header, { paddingTop: Math.max(16, insets.top + 8) }]}>
      <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/profile"))} style={s.back} accessibilityRole="button" accessibilityLabel="Back">
        <ChevronLeft size={22} color={colors.slate800} />
      </Pressable>
      <Text style={s.title}>Withdrawals</Text>
    </View>
  );

  return (
    <Page header={header} bg="#f1f4f8" onRefresh={fetchData} refreshing={false}>
      <View style={{ padding: 16, gap: 16 }}>
        <View style={[s.balance, s.pill]}>
          <View style={{ flex: 1 }}>
            <Text style={s.bLabel}>Available Balance</Text>
            <Text style={s.bValue}>₹{inr(stats.availableBalance)}</Text>
            <View style={s.pend}><Clock size={12} color="#D97706" /><Text style={s.pendText}>Pending: ₹{inr(stats.pendingWithdrawals)}</Text></View>
            <Pressable
              onPress={() => (stats.availableBalance <= 0 ? toast.error("No available balance to withdraw") : setOpen(true))}
              disabled={stats.availableBalance <= 0}
              style={[s.withdraw, stats.availableBalance <= 0 && { opacity: 0.6 }]}
              accessibilityRole="button"
            >
              <Text style={s.withdrawText}>Withdraw Funds</Text>
              <ArrowRight size={13} color="#fff" strokeWidth={3} />
            </Pressable>
          </View>
          <Image source={require("../../../assets/wallet.png")} style={{ width: 120, height: 110 }} contentFit="contain" />
        </View>

        <Text style={s.note}>Only your pay for online orders is added here. For cash (COD) orders your pay is kept out of the cash the customer pays, so you hand over less and it is not added to this balance.</Text>

        <View style={[s.list, s.pill]}>
          <View style={s.listHead}>
            <Text style={s.listTitle}>Transfer History</Text>
            <Pressable onPress={fetchData} style={s.refresh} accessibilityRole="button" accessibilityLabel="Refresh">
              {fetching ? <ActivityIndicator size="small" color={colors.slate400} /> : <RotateCw size={18} color={colors.slate600} />}
            </Pressable>
          </View>
          {stats.history.length > 0 ? (
            stats.history.map((item, idx) => {
              const id = item.reference || item.id || item._id || `WDR-${idx}`;
              const d = item.createdAt || item.date;
              const date = d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }) : "Recent";
              const st = String(item.status || "").toLowerCase();
              const settled = st === "settled";
              const failed = st === "failed";
              const tone = settled ? { bg: "rgba(240,253,250,0.8)", bd: "#CCFBF1", fg: "#0F766E" } : failed ? { bg: "#FEF2F2", bd: "#FEE2E2", fg: "#B91C1C" } : { bg: "#FFFBEB", bd: "#FEF3C7", fg: "#B45309" };
              return (
                <View key={id} style={[s.row, idx > 0 && { borderTopWidth: 1, borderTopColor: colors.slate100 }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
                    <View style={[s.circle, { backgroundColor: tone.bg, borderColor: tone.bd }]}>
                      {settled ? <CheckCircle2 size={18} color={tone.fg} /> : failed ? <XCircle size={18} color={tone.fg} /> : <Clock size={18} color={tone.fg} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rAmt}>₹{inr(Math.abs(Number(item.amount) || 0))}</Text>
                      <Text style={s.rSub} numberOfLines={1}>{date} • {id}</Text>
                    </View>
                  </View>
                  <View style={[s.tag, { backgroundColor: settled ? "#ECFDF5" : failed ? "#FEF2F2" : "#FFFBEB" }]}>
                    <Text style={[s.tagText, { color: settled ? "#047857" : failed ? "#DC2626" : "#D97706" }]}>{(item.status || "PENDING").toUpperCase()}</Text>
                  </View>
                </View>
              );
            })
          ) : (
            <View style={{ paddingVertical: 32, alignItems: "center" }}>
              <Clock size={32} color={colors.slate300} />
              <Text style={s.none}>No history found</Text>
            </View>
          )}
        </View>
      </View>

      <Dialog
        visible={open}
        onClose={() => !loading && setOpen(false)}
        actions={
          <Pressable onPress={request} disabled={bad} style={[s.submit, bad && { opacity: 0.5 }]} accessibilityRole="button">
            {loading ? <ActivityIndicator size="small" color="#fff" /> : null}
            <Text style={s.submitText}>{loading ? "PROCESSING..." : "SUBMIT REQUEST"}</Text>
          </Pressable>
        }
      >
        <View style={s.mHead}>
          <Wallet size={18} color={colors.primary} />
          <Text style={s.mTitle}>Withdraw Funds</Text>
        </View>
        <View style={s.amtHead}>
          <Text style={s.amtLabel}>AMOUNT TO WITHDRAW</Text>
          {stats.availableBalance > 0 ? (
            <Pressable onPress={() => setAmount(String(stats.availableBalance))} accessibilityRole="button">
              <Text style={s.all}>Withdraw All (₹{inr(stats.availableBalance)})</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={s.amtBox}>
          <IndianRupee size={20} color={colors.slate400} />
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={colors.slate400} style={s.amtInput} />
        </View>
        {upi || acc ? (
          <View style={s.dest}>
            <Text style={s.destTitle}>Transfer Destination:</Text>
            {upi ? <Text style={s.destMono}>UPI: {upi}</Text> : null}
            {acc ? <Text style={s.destText}>{bank.bankName || user?.bankName || "Bank"}: ••••{String(acc).slice(-4)} ({bank.ifsc || user?.ifsc || ""})</Text> : null}
          </View>
        ) : (
          <View style={[s.warn, { backgroundColor: "#FFF1F2", borderColor: "#FFE4E6" }]}>
            <AlertCircle size={16} color="#F43F5E" />
            <Text style={[s.warnText, { color: "#BE123C", fontSize: 11 }]}>No bank account or UPI linked yet. Please add your payout details first.</Text>
          </View>
        )}
        <View style={s.warn}>
          <AlertCircle size={16} color="#F59E0B" />
          <Text style={s.warnText}>Processing may take 24-48 business hours. Funds will be manually transferred by Admin to your linked Bank/UPI.</Text>
        </View>
      </Dialog>
    </Page>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.slate100, flexDirection: "row", alignItems: "center", gap: 8 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", marginLeft: -4 },
  title: { fontFamily: fonts.bold, fontSize: 20, color: colors.slate900 },
  pill: { borderLeftWidth: 4, borderLeftColor: "#F97316" },
  balance: { backgroundColor: "#fff", borderRadius: 24, borderWidth: 1, borderColor: colors.slate100, padding: 24, flexDirection: "row", alignItems: "center", justifyContent: "space-between", overflow: "hidden", elevation: 1 },
  bLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate800 },
  bValue: { fontFamily: fonts.black, fontSize: 32, color: colors.slate900, marginTop: 6 },
  pend: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8, backgroundColor: "#FFFBEB", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  pendText: { fontFamily: fonts.bold, fontSize: 11, color: "#D97706" },
  withdraw: { alignSelf: "flex-start", marginTop: 16, height: 36, paddingHorizontal: 16, borderRadius: 999, backgroundColor: "#2e7d32", flexDirection: "row", alignItems: "center", gap: 6 },
  withdrawText: { fontFamily: fonts.black, fontSize: 11, color: "#fff" },
  note: { paddingHorizontal: 4, fontFamily: fonts.medium, fontSize: 11, lineHeight: 18, color: colors.slate500 },
  list: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  listHead: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.slate100, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  listTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate800 },
  refresh: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  row: { paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  rAmt: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 },
  rSub: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  tag: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 4 },
  tagText: { fontFamily: fonts.bold, fontSize: 10 },
  none: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate500, marginTop: 8 },
  mHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 16 },
  mTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate800 },
  amtHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8, gap: 8 },
  amtLabel: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.6, color: colors.slate500 },
  all: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
  amtBox: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate200, borderRadius: 16, paddingHorizontal: 16, marginBottom: 16 },
  amtInput: { flex: 1, fontFamily: fonts.bold, fontSize: 20, color: colors.slate900, paddingVertical: 12 },
  dest: { padding: 12, backgroundColor: "#ECFDF5", borderRadius: 12, borderWidth: 1, borderColor: "rgba(167,243,208,0.6)", marginBottom: 12 },
  destTitle: { fontFamily: fonts.bold, fontSize: 12, color: "#064E3B", marginBottom: 2 },
  destMono: { fontFamily: fonts.bold, fontSize: 12, color: "#047857" },
  destText: { fontFamily: fonts.regular, fontSize: 12, color: "#047857" },
  warn: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, backgroundColor: "#FFFBEB", borderRadius: 12, borderWidth: 1, borderColor: "rgba(254,243,199,0.6)", marginBottom: 12 },
  warnText: { flex: 1, fontFamily: fonts.medium, fontSize: 10, lineHeight: 16, color: "#B45309" },
  submit: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.bold, fontSize: 14, color: "#fff" },
});
