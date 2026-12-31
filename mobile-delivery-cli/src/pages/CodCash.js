import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter } from "../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { AlertCircle, ArrowRight, Building2, CheckCircle2, ChevronLeft, Clock, IndianRupee, Receipt, RotateCw, ShieldCheck } from "lucide-react-native";
import Page from "../components/Page";
import { Dialog } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import { toast } from "../utils/toast";
import { apiMessage } from "../utils/format";
import { colors, fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const RUPEE = "\u20B9";
const safeMoney = (v) => {
  const n = Number(v || 0);
  return Number.isFinite(n) ? n : 0;
};
const fmt = (n) => safeMoney(n).toLocaleString("en-IN");
const EMPTY = { systemFloatCOD: 0, cashInHand: 0, toCollect: [], toRemit: [], pendingHandover: null, recentSettlements: [] };

export default function CodCash() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [modal, setModal] = useState(false);
  const [note, setNote] = useState("");
  const [data, setData] = useState(EMPTY);

  const load = useCallback(async (quiet) => {
    try {
      if (quiet !== true) setLoading(true);
      const res = await deliveryApi.getCodCashSummary();
      if (res.data?.success && res.data?.result) {
        const r = res.data.result;
        setData({
          systemFloatCOD: safeMoney(r.systemFloatCOD),
          cashInHand: safeMoney(r.cashInHand),
          toCollect: Array.isArray(r.toCollect) ? r.toCollect : [],
          toRemit: Array.isArray(r.toRemit) ? r.toRemit : [],
          pendingHandover: r.pendingHandover || null,
          recentSettlements: Array.isArray(r.recentSettlements) ? r.recentSettlements : [],
        });
      }
    } catch (e) {
      if (quiet !== true) toast.error(apiMessage(e, "Failed to load COD cash details"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  // the admin approved a handover or an order was delivered
  useLiveRefresh(() => load(true), { topics: ["activity"] });

  const payableNow = data.toRemit.reduce((sum, row) => sum + safeMoney(row.amountNetPending), 0);
  const inHand = Math.max(data.cashInHand, payableNow);

  const createSlip = async () => {
    if (submitting) return;
    if (payableNow <= 0 && inHand <= 0) return toast.error("No cash in hand to submit.");
    try {
      setSubmitting(true);
      const res = await deliveryApi.payCodCashToAdmin({ amount: payableNow > 0 ? payableNow : inHand, notes: note.trim() || undefined });
      if (res.data?.success) {
        toast.success(res.data.result?.reference ? `Handover Slip #${res.data.result.reference} generated!` : "Cash handover request created!");
        setModal(false);
        setNote("");
        await load();
      } else {
        toast.error(res.data?.message || "Failed to generate handover request");
      }
    } catch (e) {
      toast.error(apiMessage(e, "Failed to submit cash handover"));
    } finally {
      setSubmitting(false);
    }
  };

  const header = (
    <View style={[s.header, { paddingTop: Math.max(16, insets.top + 8) }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={s.back} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={22} color={colors.slate800} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>COD Cash & Payments</Text>
          <Text style={s.sub}>Hub deposit & cash handover</Text>
        </View>
      </View>
      <Pressable onPress={load} disabled={loading} style={s.refresh} accessibilityRole="button" accessibilityLabel="Refresh">
        {loading ? <ActivityIndicator size="small" color={colors.slate400} /> : <RotateCw size={18} color={colors.slate600} />}
      </Pressable>
    </View>
  );

  return (
    <Page header={header} bg="#f1f4f8" onRefresh={load} refreshing={false}>
      <View style={{ padding: 16, gap: 16 }}>
        <View style={[s.card, s.pill]}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={s.kicker}>TOTAL CASH IN HAND</Text>
              <Text style={s.big}>{RUPEE}{inHand.toLocaleString()}</Text>
              <Text style={s.desc}>
                {data.toRemit.length > 0
                  ? `Collected from ${data.toRemit.length} COD order${data.toRemit.length > 1 ? "s" : ""}. Please hand over this physical cash at your assigned Hub counter.`
                  : "You have ₹0 pending cash in hand. All collected COD cash is safely settled with Hub."}
              </Text>
            </View>
            <View style={s.rupee}><IndianRupee size={22} color={colors.primary} strokeWidth={2.5} /></View>
          </View>
          <View style={s.badges}>
            <View style={[s.badge, { backgroundColor: "#FFFBEB", borderColor: "rgba(253,230,138,0.6)" }]}>
              <Clock size={13} color="#B45309" />
              <Text style={[s.badgeText, { color: "#B45309" }]}>{data.toRemit.length} Orders to Hand Over</Text>
            </View>
            {data.toCollect.length > 0 ? (
              <View style={[s.badge, { backgroundColor: "#EFF6FF", borderColor: "rgba(191,219,254,0.6)" }]}>
                <AlertCircle size={13} color="#1D4ED8" />
                <Text style={[s.badgeText, { color: "#1D4ED8" }]}>{data.toCollect.length} In-Transit Orders</Text>
              </View>
            ) : null}
            {inHand === 0 ? (
              <View style={[s.badge, { backgroundColor: "#ECFDF5", borderColor: "rgba(167,243,208,0.6)" }]}>
                <CheckCircle2 size={13} color="#047857" />
                <Text style={[s.badgeText, { color: "#047857" }]}>All Settled With Hub</Text>
              </View>
            ) : null}
          </View>
        </View>

        {data.pendingHandover ? (
          <LinearGradient colors={["#FFFBEB", "rgba(255,247,237,0.5)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.pending}>
            <View style={s.pendTop}>
              <View style={s.waiting}>
                <Clock size={12} color="#fff" />
                <Text style={s.waitingText}>WAITING FOR HUB CONFIRMATION</Text>
              </View>
              <Text style={s.mono}>{data.pendingHandover.createdAt ? new Date(data.pendingHandover.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</Text>
            </View>
            <View style={s.slip}>
              <Text style={s.slipLabel}>DEPOSIT HANDOVER SLIP</Text>
              <View style={s.slipRow}>
                <Text style={s.slipAmt}>{RUPEE}{data.pendingHandover.amount?.toLocaleString()}</Text>
                <View style={s.ref}><Text style={s.refText}>Ref: #{data.pendingHandover.reference}</Text></View>
              </View>
              <Text style={s.desc}>Show this deposit reference code to the Hub Manager. Once they count and accept the physical cash, your balance will clear automatically.</Text>
            </View>
          </LinearGradient>
        ) : (
          <View style={[s.card, s.pill]}>
            <Text style={s.kicker}>HUB CASH HANDOVER</Text>
            <Text style={s.h4}>Ready to Deposit at Hub Counter?</Text>
            <Text style={[s.desc, { marginTop: 2, marginBottom: 12 }]}>Generate slip when you reach the Hub office counter.</Text>
            <Pressable
              onPress={() => (inHand <= 0 ? toast.info("No cash in hand to submit. All cleared!") : setModal(true))}
              disabled={inHand <= 0}
              style={[s.submit, inHand <= 0 && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              <Text style={s.submitText}>Submit to Hub Counter</Text>
              <ArrowRight size={13} color="#fff" strokeWidth={3} />
            </Pressable>
          </View>
        )}

        <View style={[s.list, s.pill]}>
          <View style={s.listHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.listTitle}>To Submit To Platform</Text>
              <Text style={s.listSub}>Orders marked as collected. Net cash to be handed over at Hub.</Text>
            </View>
            <View style={s.count}><Text style={s.countText}>{data.toRemit.length}</Text></View>
          </View>
          {data.toRemit.length > 0 ? (
            data.toRemit.map((row, i) => (
              <View key={`remit-${row.orderId}`} style={[s.item, i > 0 && s.sep]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.itemTitle}>Order #{row.orderId}</Text>
                  <Text style={s.itemSub}>Collected from Customer • Net platform cash</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={s.itemAmt}>{RUPEE}{fmt(row.amountNetPending)}</Text>
                  <View style={s.pendTag}><Text style={s.pendTagText}>PENDING HANDOVER</Text></View>
                </View>
              </View>
            ))
          ) : (
            <View style={s.emptyBox}>
              <CheckCircle2 size={28} color="#10B981" />
              <Text style={s.emptyTitle}>All cash handed over & verified by Admin</Text>
              <Text style={s.emptySub}>No pending COD orders to remit</Text>
            </View>
          )}
        </View>

        {data.toCollect.length > 0 ? (
          <View style={s.list}>
            <View style={s.listHead}>
              <View style={{ flex: 1 }}>
                <Text style={s.listTitle}>To Collect From Customer</Text>
                <Text style={s.listSub}>Active in-transit COD orders not yet marked as collected.</Text>
              </View>
            </View>
            {data.toCollect.map((row, i) => (
              <View key={`collect-${row.orderId}`} style={[s.item, i > 0 && s.sep]}>
                <View style={{ flex: 1 }}>
                  <Text style={s.itemTitle}>Order #{row.orderId}</Text>
                  <Text style={s.itemSub}>Collect {RUPEE}{fmt(row.amountGross)} (gross)</Text>
                </View>
                <Text style={[s.itemAmt, { color: colors.primary, fontFamily: fonts.extrabold }]}>{RUPEE}{fmt(row.amountNetExpected)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={[s.list, s.pill]}>
          <View style={s.listHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.listTitle}>Recent Cash Submissions</Text>
              <Text style={s.listSub}>Past COD settlements verified & received by Admin at Hub.</Text>
            </View>
            <Receipt size={18} color={colors.slate400} />
          </View>
          {data.recentSettlements.length > 0 ? (
            data.recentSettlements.map((item, idx) => {
              const ref = item.reference || item.id || `CSH-SET-${idx}`;
              const date = item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Recent";
              return (
                <View key={ref} style={[s.item, idx > 0 && s.sep]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
                    <View style={s.okIcon}><CheckCircle2 size={18} color="#047857" /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.itemTitle}>{RUPEE}{fmt(item.amount)}</Text>
                      <Text style={s.itemSub}>{date} • Ref: {ref}</Text>
                    </View>
                  </View>
                  <View style={s.settled}><Text style={s.settledText}>SETTLED AT HUB</Text></View>
                </View>
              );
            })
          ) : (
            <View style={s.emptyBox}>
              <Receipt size={28} color={colors.slate300} />
              <Text style={[s.emptyTitle, { color: colors.slate500 }]}>No past cash submissions recorded yet</Text>
            </View>
          )}
        </View>
      </View>

      <Dialog
        visible={modal}
        onClose={() => !submitting && setModal(false)}
        actions={
          <Pressable onPress={createSlip} disabled={submitting} style={[s.confirm, submitting && { opacity: 0.7 }]} accessibilityRole="button">
            {submitting ? <ActivityIndicator size="small" color="#fff" /> : null}
            <Text style={s.confirmText}>{submitting ? "GENERATING SLIP..." : "CONFIRM & GENERATE SLIP"}</Text>
          </Pressable>
        }
      >
        <View style={s.mHead}>
          <Building2 size={18} color={colors.primary} />
          <Text style={s.mTitle}>Hub Cash Handover</Text>
        </View>
        <View style={s.mAmount}>
          <Text style={s.kicker}>AMOUNT TO DEPOSIT</Text>
          <Text style={[s.big, { fontSize: 30 }]}>{RUPEE}{inHand.toLocaleString()}</Text>
          <Text style={s.itemSub}>Total from {data.toRemit.length} collected COD orders</Text>
        </View>
        <Text style={s.mLabel}>Hub Notes (Optional)</Text>
        <TextInput value={note} onChangeText={setNote} placeholder="e.g. Main Hub counter / Cashier name" placeholderTextColor={colors.slate400} style={s.mInput} maxLength={200} />
        <View style={s.mWarn}>
          <ShieldCheck size={16} color="#D97706" />
          <Text style={s.mWarnText}>Submitting will generate a Handover Reference Slip. Please show it to the Hub Manager to count and verify the cash.</Text>
        </View>
      </Dialog>
    </Page>
  );
}

const s = StyleSheet.create({
  header: { backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: colors.slate100, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.slate900 },
  sub: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  refresh: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  card: { backgroundColor: "#fff", borderRadius: 24, borderWidth: 1, borderColor: colors.slate100, padding: 20, elevation: 1 },
  pill: { borderLeftWidth: 4, borderLeftColor: "#F97316" },
  kicker: { fontFamily: fonts.bold, fontSize: 11, letterSpacing: 0.8, color: colors.slate500 },
  big: { fontFamily: fonts.black, fontSize: 32, color: colors.slate900, marginTop: 6 },
  desc: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: colors.slate600, marginTop: 10 },
  rupee: { width: 48, height: 48, borderRadius: 16, backgroundColor: "#EEF2FF", borderWidth: 1, borderColor: "#E0E7FF", alignItems: "center", justifyContent: "center" },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.slate100 },
  badge: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1 },
  badgeText: { fontFamily: fonts.bold, fontSize: 11 },
  pending: { borderRadius: 24, borderWidth: 1, borderColor: "#FDE68A", padding: 20 },
  pendTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 8 },
  waiting: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#F59E0B", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, flexShrink: 1 },
  waitingText: { fontFamily: fonts.black, fontSize: 10, letterSpacing: 0.6, color: "#fff", flexShrink: 1 },
  mono: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500 },
  slip: { backgroundColor: "#fff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#FEF3C7" },
  slipLabel: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1.2, color: colors.slate400 },
  slipRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4, gap: 8 },
  slipAmt: { fontFamily: fonts.black, fontSize: 24, color: colors.slate900 },
  ref: { backgroundColor: "#EEF2FF", borderWidth: 1, borderColor: "#E0E7FF", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  refText: { fontFamily: fonts.black, fontSize: 12, color: colors.primary },
  h4: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate900, marginTop: 2 },
  submit: { alignSelf: "flex-start", height: 40, paddingHorizontal: 16, borderRadius: 999, backgroundColor: "#2e7d32", flexDirection: "row", alignItems: "center", gap: 6 },
  submitText: { fontFamily: fonts.black, fontSize: 12, color: "#fff" },
  list: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: colors.slate100, overflow: "hidden" },
  listHead: { paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.slate100, flexDirection: "row", alignItems: "center", gap: 8 },
  listTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 },
  listSub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 },
  count: { backgroundColor: colors.slate100, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  countText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500 },
  item: { paddingHorizontal: 20, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  sep: { borderTopWidth: 1, borderTopColor: colors.slate100 },
  itemTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  itemSub: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  itemAmt: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  pendTag: { backgroundColor: "#FFFBEB", borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, marginTop: 2 },
  pendTagText: { fontFamily: fonts.bold, fontSize: 10, color: "#D97706" },
  emptyBox: { paddingVertical: 32, paddingHorizontal: 16, alignItems: "center", gap: 6 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700, textAlign: "center" },
  emptySub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400 },
  okIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#D1FAE5", alignItems: "center", justifyContent: "center" },
  settled: { backgroundColor: "#ECFDF5", borderRadius: 4, paddingHorizontal: 8, paddingVertical: 4 },
  settledText: { fontFamily: fonts.bold, fontSize: 10, color: "#047857" },
  mHead: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 12 },
  mTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate800 },
  mAmount: { padding: 16, backgroundColor: colors.slate50, borderRadius: 16, borderWidth: 1, borderColor: "rgba(226,232,240,0.6)", alignItems: "center", marginBottom: 16 },
  mLabel: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600, marginBottom: 6 },
  mInput: { backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate200, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14, fontFamily: fonts.medium, fontSize: 12, color: colors.slate900, marginBottom: 16 },
  mWarn: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12, backgroundColor: "#FFFBEB", borderRadius: 12, borderWidth: 1, borderColor: "rgba(254,243,199,0.6)", marginBottom: 8 },
  mWarnText: { flex: 1, fontFamily: fonts.medium, fontSize: 11, lineHeight: 17, color: "#92400E" },
  confirm: { flex: 1, paddingVertical: 14, borderRadius: 12, backgroundColor: "#2e7d32", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  confirmText: { fontFamily: fonts.bold, fontSize: 14, color: "#fff" },
});
