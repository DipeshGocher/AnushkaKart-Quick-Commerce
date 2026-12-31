import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import LinearGradient from "react-native-linear-gradient";
import { ArrowDownRight, ArrowUpRight, Award, ChevronLeft, ChevronRight, Gift, MapPin, Package, Wallet } from "lucide-react-native";
import Page, { GradientHeader } from "../components/Page";
import DeliveryFooter from "../components/DeliveryFooter";
import StackedBars from "../components/StackedBars";
import { Card, Sheet } from "../components/ui";
import { deliveryApi } from "../api/deliveryApi";
import { toast } from "../utils/toast";
import { colors, fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

const RUPEE = "\u20B9";
const DOT = "\u2022";
const money = (n, min = 2) => Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: min, maximumFractionDigits: 2 });
const resolveTipAmount = (txn) => Number(txn?.meta?.tipAmount ?? txn?.order?.paymentBreakdown?.riderTipAmount ?? txn?.order?.pricing?.tip ?? 0);
const EMPTY = { totalEarnings: 0, incentives: 0, bonuses: 0, tipsReceived: 0, cashCollected: 0, chartData: [], recentTransactions: [], growthPercentage: 0, prevEarnings: 0, comparisonLabel: "yesterday", breakdown: null };

export default function Earnings() {
  const router = useRouter();
  const [tab, setTab] = useState("daily");
  const [target, setTarget] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [data, setData] = useState(EMPTY);

  const load = useCallback(async (quiet) => {
    try {
      if (quiet !== true) setLoading(true);
      const res = await deliveryApi.getEarnings(tab, target.toISOString());
      if (res.data.success && res.data.result) {
        const r = res.data.result;
        setData({
          totalEarnings: r.totalEarnings || 0,
          incentives: r.incentives || 0,
          bonuses: r.bonuses || 0,
          tipsReceived: r.tipsReceived || 0,
          cashCollected: r.cashCollected || 0,
          chartData: r.chartData || [],
          recentTransactions: r.transactions || r.recentTransactions || [],
          growthPercentage: r.growthPercentage ?? 0,
          prevEarnings: r.prevEarnings ?? 0,
          comparisonLabel: r.comparisonLabel || (tab === "daily" ? "yesterday" : tab === "weekly" ? "last week" : "last month"),
          breakdown: r.breakdown || null,
        });
      }
    } catch {
      if (quiet !== true) toast.error("Failed to fetch earnings data");
    } finally {
      setLoading(false);
    }
  }, [tab, target]);

  useEffect(() => {
    load();
  }, [load]);
  useLiveRefresh(() => load(true), { topics: ["activity"] });

  const shift = (dir) => {
    const d = new Date(target);
    if (tab === "daily") d.setDate(d.getDate() + dir);
    else if (tab === "weekly") d.setDate(d.getDate() + 7 * dir);
    else d.setMonth(d.getMonth() + dir);
    setTarget(d);
  };

  const dateLabel = () => {
    if (tab === "daily") return target.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    if (tab === "monthly") return target.toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    const d = new Date(target);
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1);
    const start = new Date(d.setDate(diff));
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return `${start.toLocaleDateString("en-GB", { day: "numeric", month: "short" })} - ${end.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
  };

  const cmp = data.comparisonLabel || (tab === "daily" ? "yesterday" : tab === "weekly" ? "last week" : "last month");
  const total = Number(data.totalEarnings || 0);
  const orderEarn = total - (data.incentives || 0) - (data.tipsReceived || 0);

  const header = (
    <GradientHeader style={{ paddingHorizontal: 20, paddingBottom: 16 }}>
      <View style={s.top}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} style={{ padding: 4, marginLeft: -4 }} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={24} color="#111827" />
        </Pressable>
        <Text style={s.title}>Earnings</Text>
        <View style={{ width: 32 }} />
      </View>
      <View style={s.tabs}>
        {["daily", "weekly", "monthly"].map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[s.tab, tab === t && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
            <Text style={[s.tabText, tab === t && { color: "#fff" }]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
          </Pressable>
        ))}
      </View>
      <View style={s.dateRow}>
        <Pressable onPress={() => shift(-1)} style={{ padding: 4 }} accessibilityLabel="Previous"><ChevronLeft size={18} color={colors.slate500} /></Pressable>
        <Text style={s.dateText}>{dateLabel()}</Text>
        <Pressable onPress={() => shift(1)} style={{ padding: 4 }} accessibilityLabel="Next"><ChevronRight size={18} color={colors.slate500} /></Pressable>
      </View>
    </GradientHeader>
  );

  if (loading && data === EMPTY) {
    return (
      <View style={{ flex: 1, backgroundColor: "#F9FAFB" }}>
        {header}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator size="large" color={colors.primary} /></View>
      </View>
    );
  }

  return (
    <Page header={header} bg="#f1f4f8" onRefresh={() => load()} refreshing={loading}>
      <View style={{ padding: 24, gap: 24 }}>
        <View style={s.main}>
          <Text style={s.mainLabel}>Total Earnings</Text>
          <Text style={s.mainValue}>{RUPEE}{money(total)}</Text>
          <View style={s.growth}>
            {total === 0 ? (
              <Text style={s.none}>No deliveries completed in this period</Text>
            ) : data.growthPercentage > 0 ? (
              <>
                <ArrowUpRight size={16} color="#22c55e" strokeWidth={3} />
                <Text style={[s.gTxt, { color: "#22c55e" }]}>+{data.growthPercentage}%</Text>
                <Text style={s.vs}>vs {cmp}</Text>
              </>
            ) : data.growthPercentage < 0 ? (
              <>
                <ArrowDownRight size={16} color="#F43F5E" strokeWidth={3} />
                <Text style={[s.gTxt, { color: "#F43F5E" }]}>{data.growthPercentage}%</Text>
                <Text style={s.vs}>vs {cmp}</Text>
              </>
            ) : (
              <>
                <Text style={[s.gTxt, { color: colors.slate500 }]}>0%</Text>
                <Text style={s.vs}>vs {cmp}</Text>
              </>
            )}
          </View>
          <View style={s.hr} />
          <View style={{ width: "100%", gap: 16, marginBottom: 32 }}>
            <Row label="Order Earnings" value={orderEarn} />
            <Row label="Incentives" value={data.incentives} />
            <Row label="Tips" value={data.tipsReceived} />
          </View>
          <View style={{ width: "100%", marginBottom: 24 }}>
            <StackedBars data={data.chartData} />
            {total === 0 ? <Text style={s.noChart}>No delivery earnings recorded for this date</Text> : null}
          </View>
          <Pressable onPress={() => setShowBreakdown(true)} style={s.viewBreak} accessibilityRole="button">
            <Text style={s.viewBreakText}>View Detailed Breakdown</Text>
            <ChevronRight size={16} color="#22c55e" strokeWidth={2.5} />
          </Pressable>
        </View>

        <Card style={{ overflow: "hidden" }}>
          <View style={s.recHead}>
            <Text style={s.recTitle}>Recent Earnings</Text>
            <Pressable onPress={() => router.push("/history")} style={s.viewAll} accessibilityRole="button"><Text style={s.viewAllText}>View All</Text></Pressable>
          </View>
          {Array.isArray(data.recentTransactions) && data.recentTransactions.length > 0 ? (
            data.recentTransactions.map((txn, idx) => {
              const settled = txn.status === "Settled" || txn.status === "Completed";
              const tip = resolveTipAmount(txn);
              return (
                <Pressable key={txn._id || txn.id || `txn-${idx}`} onPress={() => router.push("/history")} style={[s.txn, idx > 0 && { borderTopWidth: 1, borderTopColor: "#F3F4F6" }]} accessibilityRole="button">
                  <View style={{ flexDirection: "row", alignItems: "center", flex: 1, paddingRight: 8 }}>
                    <View style={[s.txnIcon, { backgroundColor: settled ? colors.brand100 : "#FEF9C3" }]}>
                      <ArrowUpRight size={16} color={settled ? colors.brand600 : "#CA8A04"} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.txnType}>{txn.type}</Text>
                      <Text style={s.txnMeta}>
                        {txn.date || new Date(txn.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" })} {DOT} {txn.id || (txn._id ? txn._id.toString().slice(-6).toUpperCase() : "N/A")}
                      </Text>
                      {tip > 0 ? <Text style={s.tip}>Includes tip: {RUPEE}{tip.toLocaleString()}</Text> : null}
                    </View>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={s.txnAmt}>{String(txn.type || "").includes("Withdrawal") ? "-" : "+"}{RUPEE}{Number(txn.amount || 0).toLocaleString()}</Text>
                    <Text style={[s.txnStatus, { color: settled ? colors.brand500 : "#EAB308" }]}>{txn.status}</Text>
                  </View>
                </Pressable>
              );
            })
          ) : (
            <Text style={s.emptyTxn}>No recent earnings or withdrawals.</Text>
          )}
        </Card>
      </View>
      <DeliveryFooter />

      <Sheet visible={showBreakdown} onClose={() => setShowBreakdown(false)} title="Earnings Breakdown">
        <Text style={s.sheetSub}>{dateLabel()} ({tab})</Text>
        <LinearGradient colors={["#10B981", "#16A34A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.totalCard}>
          <View style={{ flex: 1 }}>
            <Text style={s.totalLabel}>TOTAL SETTLED EARNING</Text>
            <Text style={s.totalValue}>{RUPEE}{money(total)}</Text>
          </View>
          <View style={s.totalPill}>
            <Text style={s.totalPillText}>{total === 0 ? `0% vs ${cmp}` : data.growthPercentage > 0 ? `+${data.growthPercentage}% vs ${data.comparisonLabel}` : `${data.growthPercentage}% vs ${data.comparisonLabel}`}</Text>
          </View>
        </LinearGradient>
        <View style={{ gap: 12, paddingBottom: 8 }}>
          <BreakRow icon={Package} bg="#DBEAFE" fg="#2563EB" title="Base Order Payout" sub="Fixed rate per successful delivery" value={data.breakdown?.baseEarnings ?? Math.max(0, total - (data.incentives || 0) - (data.tipsReceived || 0))} />
          <BreakRow icon={MapPin} bg="#CCFBF1" fg="#0D9488" title="Distance Payout" sub="Extra per-kilometer travel rate" value={data.breakdown?.distanceEarnings || 0} />
          <BreakRow icon={Gift} bg="#FEF3C7" fg="#D97706" title="Customer Tips" sub="Directly transferred 100% to partner" value={data.tipsReceived} />
          <BreakRow icon={Award} bg="#F3E8FF" fg="#9333EA" title="Target & Surge Incentives" sub="Peak hours and milestone rewards" value={data.incentives} />
          <BreakRow icon={Wallet} bg="#FEF3C7" fg="#B45309" title="COD Cash In Hand" sub="Collected from customers to remit" value={data.cashCollected} amber />
        </View>
      </Sheet>
    </Page>
  );
}

function Row({ label, value }) {
  return (
    <View style={s.row}>
      <Text style={s.rowLabel}>{label}</Text>
      <Text style={s.rowValue}>{RUPEE}{money(value)}</Text>
    </View>
  );
}

function BreakRow({ icon: Icon, bg, fg, title, sub, value, amber }) {
  return (
    <View style={[s.brk, amber && { backgroundColor: "rgba(255,251,235,0.5)", borderColor: "#FDE68A" }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
        <View style={[s.brkIcon, { backgroundColor: bg }]}><Icon size={18} color={fg} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[s.brkTitle, amber && { color: "#78350F" }]}>{title}</Text>
          <Text style={[s.brkSub, amber && { color: "#D97706" }]}>{sub}</Text>
        </View>
      </View>
      <Text style={[s.brkVal, amber && { color: "#78350F" }]}>{RUPEE}{money(value)}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 24 },
  title: { fontFamily: fonts.bold, fontSize: 17, color: "#111827" },
  tabs: { flexDirection: "row", backgroundColor: colors.slate100, padding: 4, borderRadius: 999, marginBottom: 20 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: "center" },
  tabOn: { backgroundColor: colors.primary, elevation: 2 },
  tabText: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate500 },
  dateRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 8 },
  dateText: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate800 },
  main: { backgroundColor: "#fff", borderRadius: 24, padding: 24, alignItems: "center", borderWidth: 1, borderColor: "rgba(241,245,249,0.5)", elevation: 3 },
  mainLabel: { fontFamily: fonts.semibold, fontSize: 13, color: colors.slate500, marginBottom: 8 },
  mainValue: { fontFamily: fonts.bold, fontSize: 40, lineHeight: 46, color: colors.slate900 },
  growth: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 12, marginBottom: 24 },
  none: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate400, backgroundColor: colors.slate100, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  gTxt: { fontFamily: fonts.bold, fontSize: 13 },
  vs: { fontFamily: fonts.medium, fontSize: 13, color: colors.slate400 },
  hr: { width: "100%", height: 1, backgroundColor: colors.slate100, marginBottom: 24 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rowLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500 },
  rowValue: { fontFamily: fonts.bold, fontSize: 15, color: colors.slate900 },
  noChart: { textAlign: "center", fontFamily: fonts.medium, fontSize: 11, color: colors.slate400, marginTop: 4 },
  viewBreak: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  viewBreakText: { fontFamily: fonts.bold, fontSize: 14, color: "#22c55e" },
  recHead: { padding: 16, borderBottomWidth: 1, borderBottomColor: "#F3F4F6", flexDirection: "row", justifyContent: "space-between", alignItems: "center", backgroundColor: "rgba(249,250,251,0.5)" },
  recTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1F2937" },
  viewAll: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  viewAllText: { fontFamily: fonts.bold, fontSize: 12, color: colors.primary },
  txn: { padding: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  txnIcon: { padding: 8, borderRadius: 999, marginRight: 12 },
  txnType: { fontFamily: fonts.bold, fontSize: 15, color: "#111827" },
  txnMeta: { fontFamily: fonts.regular, fontSize: 12, color: "#6B7280" },
  tip: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary },
  txnAmt: { fontFamily: fonts.bold, fontSize: 15, color: "#111827" },
  txnStatus: { fontFamily: fonts.bold, fontSize: 12 },
  emptyTxn: { padding: 48, textAlign: "center", fontFamily: fonts.regular, fontStyle: "italic", fontSize: 14, color: "#9CA3AF" },
  sheetSub: { fontFamily: fonts.medium, fontSize: 12, color: "#6B7280", marginBottom: 12, textTransform: "capitalize" },
  totalCard: { borderRadius: 16, padding: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 8 },
  totalLabel: { fontFamily: fonts.semibold, fontSize: 12, letterSpacing: 0.6, color: "#D1FAE5" },
  totalValue: { fontFamily: fonts.black, fontSize: 24, color: "#fff" },
  totalPill: { backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, maxWidth: "50%" },
  totalPillText: { fontFamily: fonts.bold, fontSize: 11, color: "#fff" },
  brk: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, borderRadius: 12, backgroundColor: "#F9FAFB", borderWidth: 1, borderColor: "#F3F4F6", gap: 8 },
  brkIcon: { width: 36, height: 36, borderRadius: 8, alignItems: "center", justifyContent: "center" },
  brkTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
  brkSub: { fontFamily: fonts.regular, fontSize: 11, color: "#9CA3AF" },
  brkVal: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
});
