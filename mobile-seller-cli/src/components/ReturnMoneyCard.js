import { StyleSheet, Text, View } from "react-native";
import { colors, fonts } from "../theme";

const rupees = (n) => "₹" + (Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TITLE = {
  if_qc_passes: "If the quality check passes",
  applied: "What happened with the money",
  not_refunded: "No refund for this return",
};

function Row({ label, value, note, tone = "default" }) {
  return (
    <View style={s.row}>
      <View style={{ flex: 1 }}>
        <Text style={s.label}>{label}</Text>
        {note ? <Text style={s.note}>{note}</Text> : null}
      </View>
      <Text style={[s.value, tone === "minus" ? { color: colors.rose600 } : tone === "plus" ? { color: "#047857" } : null]}>{value}</Text>
    </View>
  );
}

// "Paisa ka hisaab" of a return (web: shared/components/ReturnMoneyCard.jsx). `money` comes from the server
// (`returnMoney`); the seller never sees the admin's commission.
export default function ReturnMoneyCard({ money, role = "seller" }) {
  if (!money) return null;
  const done = money.status === "applied";
  const none = money.status === "not_refunded";
  const sellerPays = money.pickupFeePayer === "seller";

  const sellerNote = (() => {
    const parts = [];
    if (done) {
      if (money.fromPendingPayout > 0) parts.push(`${rupees(money.fromPendingPayout)} taken off the unpaid payout`);
      if (money.fromWallet > 0) parts.push(`${rupees(money.fromWallet)} from the wallet`);
      if (money.owedBySeller > 0) parts.push(`${rupees(money.owedBySeller)} still owed (taken from the next payouts)`);
      return parts.join(" · ");
    }
    return `What the seller earned on the returned items (${rupees(money.sellerShare)})${sellerPays ? ` + ${rupees(money.pickupFee)} pickup fee (seller's fault)` : ""}`;
  })();

  return (
    <View style={s.card}>
      <Text style={s.head}>Money breakdown</Text>
      <Text style={s.status}>{TITLE[money.status] || ""}</Text>
      {none ? (
        <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: colors.slate600 }}>The customer is not refunded; nothing is taken from the seller or the admin.</Text>
      ) : (
        <View>
          <Row label="Customer is refunded" note="What the customer paid for the returned items (after any coupon), to their wallet. Delivery and platform fees are not refunded." value={rupees(money.refundAmount)} tone="plus" />
          {money.discountShare > 0 ? (
            <Row label="Coupon share (not refunded)" note={`The items cost ${rupees(money.itemValue)}; the customer paid ${rupees(money.refundAmount)} after the coupon. The platform paid the coupon.`} value={rupees(money.discountShare)} />
          ) : null}
          <Row label={role === "seller" ? "Taken back from you" : "Taken back from the seller"} note={sellerNote} value={`− ${rupees(money.sellerCharged)}`} tone="minus" />
          <Row
            label={money.freightPending || money.freightLater ? "Return courier freight" : "Return pickup fee"}
            note={
              money.freightPending
                ? `The courier's real freight is not known yet. ${sellerPays ? "It will be taken from the seller when it is recorded (the return is the seller's fault)." : "It is paid by the platform."}`
                : sellerPays
                  ? "Paid by the seller (the return is the seller's fault)"
                  : "Paid by the platform"
            }
            value={money.freightPending ? "Pending" : rupees(money.pickupFee)}
          />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 14 },
  head: { fontFamily: fonts.black, fontSize: 11, color: colors.slate500, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 4 },
  status: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate500, marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.slate100 },
  label: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate700 },
  note: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate500, marginTop: 2, lineHeight: 15 },
  value: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
});
