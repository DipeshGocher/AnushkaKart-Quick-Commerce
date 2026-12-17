import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import { ArrowDownToLine, Banknote, BarChart3, CheckCircle2, Clock, DollarSign, Download, TrendingUp } from "lucide-react-native";
import Page from "../components/Page";
import { VBarChart } from "../components/charts";
import { Button, Card, GradientBox, Spinner } from "../components/ui";
import { useSellerEarnings, usePanel } from "../panel/PanelContext";
import { colors, fonts, radius } from "../theme";
import { earningMoneyState } from "../utils/earningMoneyState";
import { shareCsv } from "../utils/shareFile";
import { toast } from "../utils/toast";

const formatCurrency = (val) => Number(val || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatDate = (dateStr) => {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const csvEscape = (v) => {
  const str = String(v ?? "").replace(/"/g, '""');
  return /[",\n\r]/.test(str) ? `"${str}"` : str;
};

export default function Earnings() {
  const router = useRouter();
  const { earningsData: data, earningsLoading: loading } = useSellerEarnings();
  const { refreshEarnings } = usePanel();
  const [filter, setFilter] = useState("all");
  const [visible, setVisible] = useState(10);
  const [refreshing, setRefreshing] = useState(false);

  if (loading && !refreshing) return <Spinner style={{ flex: 1, justifyContent: "center" }} />;

  // every order earning (newest first as the server sends it); the list shows 10 and "Show more" adds 10
  const rows = (Array.isArray(data?.ledger) ? data.ledger : [])
    .filter((t) => t.type === "Order Payment" || (t.amount !== 0 && t.type !== "Withdrawal"))
    .filter((t) => (filter === "settled" ? t.status === "Settled" : true));

  const exportReport = async () => {
    const ledger = Array.isArray(data?.ledger) ? data.ledger : [];
    if (ledger.length === 0) {
      toast.info("No transactions to export.");
      return;
    }
    const headers = ["Transaction ID", "Type", "Amount", "Status", "Date", "Customer", "Reference"];
    const lines = ledger.map((t) =>
      [t.id ?? t.ref ?? "", t.type ?? "", `₹${formatCurrency(t.amount)}`, t.status ?? "", formatDate(t.date || t.createdAt), t.customer ?? "", t.ref ?? ""].map(csvEscape).join(","),
    );
    try {
      await shareCsv("Seller_Earnings_Report.csv", [headers.map(csvEscape).join(","), ...lines].join("\n"));
      toast.success("Earnings report ready");
    } catch {
      toast.error("Could not create the report");
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshEarnings();
    setRefreshing(false);
  };

  const monthly = (Array.isArray(data?.monthlyChart) ? data.monthlyChart : []).map((m) => ({ name: m.name, value: Number(m.revenue) || 0 }));
  const b = data?.balances || {};

  return (
    <Page
      onRefresh={onRefresh}
      refreshing={refreshing}
      title="Earnings Overview"
      subtitle="Your earnings after commission, money on hold and withdrawal balance"
      right={
        <Pressable onPress={exportReport} style={s.dl} accessibilityLabel="Download report">
          <Download size={16} color={colors.slate700} />
        </Pressable>
      }
    >
      <Button title="Withdraw Funds" onPress={() => router.navigate("/withdrawals")} />

      <GradientBox colors={["#4F46E5", "#4338CA", "#115E59"]} radius={radius.xl} style={{ padding: 24 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={s.gLabel}>Total Earnings (Delivered Orders)</Text>
            <Text style={s.gValue}>₹{formatCurrency(b.totalRevenue)}</Text>
          </View>
          <View style={s.gIcon}>
            <DollarSign size={24} color={colors.white} />
          </View>
        </View>
        <View style={s.gPill}>
          <CheckCircle2 size={14} color="#6EE7B7" />
          <Text style={s.gPillText}>Your share after admin commission</Text>
        </View>
        <Text style={s.gNote}>
          On hold (return window open): ₹{formatCurrency(b.onHoldBalance)} · Ready to withdraw: ₹{formatCurrency(b.availableBalance)}
        </Text>
      </GradientBox>

      <Card style={{ padding: 24 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
              <Clock size={14} color="#D97706" />
              <Text style={[s.cLabel, { color: "#B45309" }]}>Pending Orders (T+2)</Text>
            </View>
            <Text style={s.cValue}>₹{formatCurrency(b.pendingOrdersPayout)}</Text>
          </View>
          <View style={[s.cIcon, { backgroundColor: "#FFFBEB" }]}>
            <TrendingUp size={24} color="#D97706" />
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20 }}>
          <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 }}>In-transit awaiting delivery</Text>
          <View style={{ backgroundColor: "#FEF3C7", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
            <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: "#92400E" }}>Settles on Delivery</Text>
          </View>
        </View>
      </Card>

      <Card style={{ padding: 24 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <Text style={[s.cLabel, { color: colors.slate600, marginBottom: 4 }]}>Total Withdrawn</Text>
            <Text style={s.cValue}>₹{formatCurrency(b.totalWithdrawn)}</Text>
          </View>
          <View style={[s.cIcon, { backgroundColor: colors.brand50 }]}>
            <Banknote size={24} color={colors.brand500} />
          </View>
        </View>
        <View style={s.avail}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={s.availIcon}>
              <ArrowDownToLine size={14} color={colors.slate600} />
            </View>
            <View>
              <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: colors.slate500, textTransform: "uppercase" }}>Available to Withdraw</Text>
              <Text style={{ fontFamily: fonts.black, fontSize: 12, color: colors.slate900 }}>₹{formatCurrency(b.settledBalance)}</Text>
            </View>
          </View>
          <Text onPress={() => router.navigate("/withdrawals")} style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.brand600, textDecorationLine: "underline" }}>
            Payouts →
          </Text>
        </View>
      </Card>

      <Card style={{ padding: 20 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <BarChart3 size={20} color={colors.brand500} />
          <Text style={s.title}>Monthly Revenue Performance</Text>
        </View>
        <Text style={s.sub}>Delivered order payouts aggregated over the past 6 months</Text>
        <View style={{ marginTop: 16 }}>
          {monthly.length === 0 ? <Text style={s.none}>No monthly revenue data yet.</Text> : <VBarChart data={monthly} />}
        </View>
      </Card>

      <Card style={{ padding: 20 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Banknote size={20} color={colors.brand500} />
          <Text style={s.title}>Recent Per-Order Earnings</Text>
        </View>
        <Text style={s.sub}>Breakdown of individual order settlements and cancelled orders</Text>
        <View style={s.seg}>
          {[
            ["all", "All Recent"],
            ["settled", "Moved to Balance"],
          ].map(([value, label]) => {
            const on = filter === value;
            return (
              <Pressable
                key={value}
                onPress={() => {
                  setFilter(value);
                  setVisible(10);
                }}
                style={[s.segBtn, on && (value === "settled" ? { backgroundColor: "#059669" } : { backgroundColor: colors.white })]}
              >
                <Text style={[s.segText, on && { color: value === "settled" ? colors.white : colors.slate900 }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {rows.slice(0, visible).map((txn, i) => {
          const cancelled = txn.status === "Cancelled";
          const settled = txn.status === "Settled";
          const onHold = txn.status === "On Hold";
          const badge = settled
            ? { text: earningMoneyState(txn).badge, bg: "#ECFDF5", fg: "#047857", bd: "#A7F3D0" }
            : onHold
              ? { text: "On Hold", bg: "#F0F9FF", fg: "#0369A1", bd: "#BAE6FD" }
              : cancelled
                ? { text: "Cancelled", bg: "#F1F5F9", fg: "#64748B", bd: "#E2E8F0" }
                : { text: "Pending (T+2)", bg: "#FFFBEB", fg: "#B45309", bd: "#FDE68A" };
          return (
            <View key={txn.id || i} style={s.row}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={s.orderRef}>{txn.ref || txn.id || "N/A"}</Text>
                <Text style={s.date}>{formatDate(txn.date || txn.createdAt)}</Text>
                <View style={[s.badge, { backgroundColor: badge.bg, borderColor: badge.bd }]}>
                  <Text style={[s.badgeText, { color: badge.fg }]}>{badge.text}</Text>
                </View>
              </View>
              <View style={{ alignItems: "flex-end", maxWidth: "55%" }}>
                {cancelled ? (
                  <>
                    <Text>
                      <Text style={{ textDecorationLine: "line-through", color: colors.slate400, fontFamily: fonts.semibold, fontSize: 12 }}>₹{formatCurrency(txn.amount)} </Text>
                      <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.slate500 }}>₹0.00</Text>
                    </Text>
                    <Text style={s.note}>Order Cancelled</Text>
                  </>
                ) : settled ? (
                  <>
                    <Text style={[s.amt, { color: "#047857" }]}>+₹{formatCurrency(txn.amount)}</Text>
                    <Text style={[s.note, { color: "#059669", textAlign: "right" }]}>{earningMoneyState(txn).note}</Text>
                  </>
                ) : onHold ? (
                  <>
                    <Text style={[s.amt, { color: "#0369A1" }]}>+₹{formatCurrency(txn.amount)}</Text>
                    <Text style={[s.note, { color: "#0284C7", textAlign: "right" }]}>On hold until the return window closes</Text>
                  </>
                ) : (
                  <>
                    <Text style={[s.amt, { color: "#B45309", fontFamily: fonts.bold }]}>+₹{formatCurrency(txn.amount)}</Text>
                    <Text style={[s.note, { color: "#D97706" }]}>Payout on delivery</Text>
                  </>
                )}
              </View>
            </View>
          );
        })}
        {rows.length === 0 ? <Text style={s.none}>No order earnings found.</Text> : null}
        {rows.length > visible ? (
          <Button title={`Show more (${rows.length - visible} more)`} variant="primarySoft" small onPress={() => setVisible((n) => n + 10)} style={{ marginTop: 12 }} />
        ) : null}
      </Card>
    </Page>
  );
}

const s = StyleSheet.create({
  dl: { height: 40, width: 40, borderRadius: radius.md, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  gLabel: { fontFamily: fonts.semibold, fontSize: 12, color: "#E0E7FF", textTransform: "uppercase", letterSpacing: 1 },
  gValue: { fontFamily: fonts.black, fontSize: 30, color: colors.white, marginTop: 8 },
  gIcon: { padding: 12, backgroundColor: "rgba(255,255,255,0.15)", borderRadius: radius.lg, alignSelf: "flex-start" },
  gPill: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, marginTop: 24 },
  gPillText: { fontFamily: fonts.semibold, fontSize: 12, color: "#A7F3D0" },
  gNote: { fontFamily: fonts.semibold, fontSize: 12, color: "#E0E7FF", marginTop: 8 },
  cLabel: { fontFamily: fonts.black, fontSize: 12, textTransform: "uppercase", letterSpacing: 1.2 },
  cValue: { fontFamily: fonts.black, fontSize: 30, color: colors.slate900 },
  cIcon: { padding: 12, borderRadius: radius.lg, alignSelf: "flex-start" },
  avail: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 20, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.slate100 },
  availIcon: { height: 28, width: 28, borderRadius: 14, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.black, fontSize: 16, color: colors.slate900, flexShrink: 1 },
  sub: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, marginTop: 4 },
  none: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500, textAlign: "center", paddingVertical: 24 },
  seg: { flexDirection: "row", gap: 4, backgroundColor: colors.slate100, padding: 4, borderRadius: 12, alignSelf: "flex-start", marginVertical: 16 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  segText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.slate100 },
  orderRef: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  date: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 4, borderWidth: 1 },
  badgeText: { fontFamily: fonts.bold, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.4 },
  amt: { fontFamily: fonts.black, fontSize: 14 },
  note: { fontFamily: fonts.medium, fontSize: 10, color: colors.slate400 },
});
