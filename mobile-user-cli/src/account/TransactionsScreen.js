import { useEffect, useState } from "react";
import { View, Text, ScrollView, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AccountHeader from "./AccountHeader";
import { customerApi } from "../api/customerApi";
import { fonts } from "../theme";

// Port of customer/pages/OrderTransactionsPage.jsx (login required: wrap with RequireAuth in the route file).
const pad = (n) => String(n).padStart(2, "0");
const formatDateTime = (d) => {
  const date = new Date(d);
  const h = date.getHours();
  const time = `${pad(h % 12 || 12)}:${pad(date.getMinutes())} ${h >= 12 ? "PM" : "AM"}`;
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}, ${time}`;
};

export default function TransactionsScreen() {
  const insets = useSafeAreaInsets();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    customerApi
      .getMyOrders()
      .then((res) => {
        if (alive) setOrders(res.data?.result?.items || res.data?.results || []);
      })
      .catch(() => {})
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AccountHeader title="Order Transactions" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110 }} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <View>
              <Text style={styles.cardTitle}>Transaction History</Text>
              <Text style={styles.cardSub}>Based on your recent orders</Text>
            </View>
            <View style={styles.headIcon}><Text style={{ fontSize: 18 }}>💳</Text></View>
          </View>

          {loading ? (
            [0, 1, 2, 3].map((i) => (
              <View key={i} style={[styles.row, styles.rowLine]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
                  <View style={[styles.circle, { backgroundColor: "#E2E8F0", borderWidth: 0 }]} />
                  <View style={{ gap: 8 }}>
                    <View style={{ height: 14, width: 128, borderRadius: 4, backgroundColor: "#E2E8F0" }} />
                    <View style={{ height: 12, width: 190, borderRadius: 4, backgroundColor: "#E2E8F0" }} />
                  </View>
                </View>
              </View>
            ))
          ) : orders.length === 0 ? (
            <View style={{ paddingVertical: 40, alignItems: "center", paddingHorizontal: 24 }}>
              <Text style={styles.emptyTitle}>No transactions yet</Text>
              <Text style={styles.emptySub}>Place an order to see your payment history here.</Text>
            </View>
          ) : (
            orders.map((order, i) => {
              const isRefund = order.paymentStatus === "refunded";
              const amount = order.totalAmount || order.payableAmount || 0;
              return (
                <View key={order._id || i} style={[styles.row, i < orders.length - 1 && styles.rowLine]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
                    <View style={[styles.circle, isRefund ? styles.circleRefund : styles.circlePay]}>
                      <Text style={{ fontSize: 18 }}>{isRefund ? "↩️" : "💳"}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{isRefund ? "Refund" : "Order Payment"}</Text>
                      <Text style={styles.rowSub}>#{order.orderId || String(order._id || "").slice(-8)} • {order.paymentMethod || "Online"}</Text>
                      {!!order.createdAt && <Text style={styles.rowDate}>{formatDateTime(order.createdAt)}</Text>}
                    </View>
                  </View>
                  <Text style={[styles.amount, isRefund && { color: "#D97706" }]}>{isRefund ? "+" : "-"}₹{amount}</Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  card: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", overflow: "hidden" },
  cardHead: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1E293B" },
  cardSub: { fontFamily: fonts.medium, fontSize: 11, color: "#64748B" },
  headIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#F5F5FF", borderWidth: 1, borderColor: "#EEEEFF", alignItems: "center", justifyContent: "center" },
  row: { paddingHorizontal: 16, paddingVertical: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowLine: { borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  circlePay: { backgroundColor: "#F5F5FF", borderColor: "#EEEEFF" },
  circleRefund: { backgroundColor: "rgba(255,251,235,0.8)", borderColor: "#FEF3C7" },
  rowTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" },
  rowSub: { fontFamily: fonts.medium, fontSize: 11, color: "#64748B" },
  rowDate: { fontFamily: fonts.regular, fontSize: 11, color: "#94A3B8", marginTop: 2 },
  amount: { fontFamily: fonts.bold, fontSize: 14, color: "#0F172A" },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 14, color: "#64748B", marginBottom: 4 },
  emptySub: { fontFamily: fonts.regular, fontSize: 11, color: "#94A3B8", textAlign: "center" },
});
