import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View, Pressable } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { AlertTriangle, CheckCircle2, Landmark, Save, ShieldCheck, Smartphone } from "lucide-react-native";
import Page from "../../components/Page";
import SubHeader from "../../components/SubHeader";
import { TextField } from "../../components/ui";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { toast } from "../../utils/toast";
import { apiMessage } from "../../utils/format";
import { colors, fonts } from "../../theme";

const bankOf = (user) => ({
  accountHolder: user?.bankDetails?.accountHolder || user?.accountHolder || user?.name || "",
  accountNumber: user?.bankDetails?.accountNumber || user?.accountNumber || "",
  ifsc: user?.bankDetails?.ifsc || user?.ifsc || "",
  bankName: user?.bankDetails?.bankName || user?.bankName || "",
  upiId: user?.bankDetails?.upiId || user?.upiId || "",
});

export default function BankAccount() {
  const { user, updateUser, refreshUser } = useAuth();
  const current = bankOf(user);
  const hasBank = Boolean(current.accountNumber || current.upiId);
  const [form, setForm] = useState({ ...current, confirmAccountNumber: current.accountNumber });
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});

  const savedBank = user ? JSON.stringify(bankOf(user)) : "";
  useEffect(() => {
    if (savedBank) {
      const b = JSON.parse(savedBank);
      setForm({ ...b, confirmAccountNumber: b.accountNumber });
    }
  }, [savedBank]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async () => {
    if (loading) return;
    const errs = {};
    const acc = String(form.accountNumber || "").trim();
    const conf = String(form.confirmAccountNumber || "").trim();
    const ifsc = String(form.ifsc || "").trim().toUpperCase();
    const upi = String(form.upiId || "").trim();
    if (!acc && !upi) return toast.error("Please enter either Bank Account details or a UPI ID");
    if (acc) {
      if (acc.length < 8 || acc.length > 20) errs.accountNumber = "Account number must be between 8 and 20 digits";
      if (acc !== conf) errs.confirmAccountNumber = "Account numbers do not match";
      if (!ifsc) errs.ifsc = "IFSC code is required with account number";
      else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) errs.ifsc = "Invalid IFSC format (e.g. SBIN0001234)";
    }
    if (upi && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upi)) errs.upiId = "Invalid UPI ID format (e.g. name@okhdfcbank / 9876543210@paytm)";
    if (Object.keys(errs).length) return setErrors(errs);
    setErrors({});
    setLoading(true);
    try {
      const payload = { bankDetails: { accountHolder: form.accountHolder.trim() || user?.name || "Rider", accountNumber: acc, ifsc, bankName: form.bankName.trim(), upiId: upi } };
      const res = await deliveryApi.updateProfile(payload);
      if (res.data?.success) {
        toast.success("Bank & UPI details saved successfully!");
        updateUser(res.data.result || payload);
        refreshUser();
      } else {
        toast.error(res.data?.message || "Failed to update bank details");
      }
    } catch (e) {
      toast.error(apiMessage(e, "Failed to save bank details"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Page header={<SubHeader title="Bank Account & UPI" />} bg="#f1f4f8">
      <View style={{ padding: 16, gap: 24 }}>
        {hasBank ? (
          <LinearGradient colors={["#0F172A", "#1E293B", "#0F172A"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.cardBank}>
            <View style={s.top}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                <Landmark size={26} color="rgba(255,255,255,0.8)" />
                <Text style={s.bankName} numberOfLines={1}>{current.bankName || "Linked Payout Account"}</Text>
              </View>
              <View style={s.active}>
                <CheckCircle2 size={12} color="#6EE7B7" />
                <Text style={s.activeText}>ACTIVE</Text>
              </View>
            </View>
            {current.accountNumber ? (
              <View style={{ marginBottom: 16 }}>
                <Text style={s.kicker}>ACCOUNT NUMBER</Text>
                <Text style={s.accNo}>•••• •••• •••• {String(current.accountNumber).slice(-4)}</Text>
              </View>
            ) : null}
            {current.upiId ? (
              <View style={s.upi}>
                <Smartphone size={13} color="#6EE7B7" />
                <Text style={s.upiText}>UPI: {current.upiId}</Text>
              </View>
            ) : null}
            <View style={s.foot}>
              <View style={{ flex: 1 }}>
                <Text style={s.kicker}>ACCOUNT HOLDER</Text>
                <Text style={s.holder}>{current.accountHolder || "N/A"}</Text>
              </View>
              {current.ifsc ? (
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={s.kicker}>IFSC CODE</Text>
                  <Text style={s.ifsc}>{current.ifsc}</Text>
                </View>
              ) : null}
            </View>
          </LinearGradient>
        ) : (
          <View style={s.empty}>
            <View style={s.emptyIcon}><Landmark size={24} color={colors.slate500} /></View>
            <Text style={s.emptyTitle}>No Bank Account or UPI Linked</Text>
            <Text style={s.emptyText}>Please enter your Bank Account or UPI details below so Admin can transfer your withdrawal payouts.</Text>
          </View>
        )}

        <View style={s.info}>
          <AlertTriangle size={20} color="#D97706" style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={s.infoTitle}>Payout Information</Text>
            <Text style={s.infoText}>When you request a withdrawal from your Wallet, Admin reviews the request and transfers your money directly to your saved Bank Account or UPI ID. Please verify your details before submitting.</Text>
          </View>
        </View>

        <View style={s.form}>
          <View style={s.formHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.formTitle}>Payout Details</Text>
              <Text style={s.formSub}>Enter bank account and/or UPI for manual admin payouts</Text>
            </View>
            <ShieldCheck size={20} color="#10B981" />
          </View>
          <Field label="Account Holder Name" value={form.accountHolder} onChangeText={set("accountHolder")} placeholder="Enter account holder name" error={errors.accountHolder} />
          <Field label="Bank Name (Optional)" value={form.bankName} onChangeText={set("bankName")} placeholder="e.g. State Bank of India, HDFC Bank" error={errors.bankName} />
          <Field label="Account Number" value={form.accountNumber} onChangeText={set("accountNumber")} placeholder="Enter 8-20 digit account number" keyboardType="number-pad" error={errors.accountNumber} />
          <Field label="Confirm Account Number" value={form.confirmAccountNumber} onChangeText={set("confirmAccountNumber")} placeholder="Re-enter account number" keyboardType="number-pad" error={errors.confirmAccountNumber} />
          <Field label="IFSC Code" value={form.ifsc} onChangeText={(v) => set("ifsc")(v.toUpperCase())} placeholder="e.g. SBIN0001234" autoCapitalize="characters" error={errors.ifsc} />
          <View style={s.upiBox}>
            <Field label="UPI ID (Recommended for Faster Transfer)" value={form.upiId} onChangeText={set("upiId")} placeholder="e.g. 9876543210@paytm / name@oksbi" autoCapitalize="none" error={errors.upiId} />
            <Text style={s.helper}>Admin can transfer directly to your PhonePe, Google Pay or Paytm UPI</Text>
          </View>
          <Pressable onPress={submit} disabled={loading} style={[s.save, loading && { opacity: 0.5 }]} accessibilityRole="button">
            {loading ? <ActivityIndicator size="small" color="#fff" /> : <><Save size={16} color="#fff" /><Text style={s.saveText}>Save Bank & UPI Details</Text></>}
          </Pressable>
        </View>
      </View>
    </Page>
  );
}

function Field({ label, error, ...props }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={s.label}>{label}</Text>
      <TextField error={error} {...props} />
    </View>
  );
}

const s = StyleSheet.create({
  cardBank: { padding: 24, borderRadius: 16, overflow: "hidden", elevation: 6 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, gap: 8 },
  bankName: { fontFamily: fonts.bold, fontSize: 14, color: "rgba(255,255,255,0.95)", flexShrink: 1 },
  active: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, backgroundColor: "rgba(16,185,129,0.2)", borderColor: "rgba(16,185,129,0.3)" },
  activeText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.5, color: "#6EE7B7" },
  kicker: { fontFamily: fonts.semibold, fontSize: 11, letterSpacing: 0.6, color: "#94A3B8", marginBottom: 2 },
  accNo: { fontFamily: fonts.bold, fontSize: 20, letterSpacing: 2, color: "#fff" },
  upi: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", marginBottom: 16 },
  upiText: { fontFamily: fonts.bold, fontSize: 12, color: "#6EE7B7" },
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.1)", gap: 8 },
  holder: { fontFamily: fonts.bold, fontSize: 16, color: "#fff" },
  ifsc: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, color: "#fff" },
  empty: { backgroundColor: "#fff", padding: 24, borderRadius: 16, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, alignItems: "center" },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.slate100, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontFamily: fonts.bold, fontSize: 16, color: colors.slate800, marginBottom: 4 },
  emptyText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, textAlign: "center" },
  info: { flexDirection: "row", gap: 12, backgroundColor: "rgba(255,251,235,0.8)", borderWidth: 1, borderColor: "rgba(253,230,138,0.6)", padding: 16, borderRadius: 12 },
  infoTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#78350F", marginBottom: 4 },
  infoText: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: "#B45309" },
  form: { backgroundColor: "#fff", padding: 20, borderRadius: 16, borderWidth: 1, borderColor: "#F3F4F6", elevation: 1 },
  formHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 12, marginBottom: 16, borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
  formTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#111827" },
  formSub: { fontFamily: fonts.regular, fontSize: 12, color: "#6B7280" },
  label: { fontFamily: fonts.semibold, fontSize: 12, color: "#374151", marginBottom: 4, marginLeft: 4 },
  upiBox: { paddingTop: 8, borderTopWidth: 1, borderTopColor: "#F3F4F6" },
  helper: { fontFamily: fonts.regular, fontSize: 11, color: "#9CA3AF", marginTop: -8, marginLeft: 4 },
  save: { height: 48, marginTop: 16, borderRadius: 12, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  saveText: { fontFamily: fonts.bold, fontSize: 14, color: "#fff" },
});
