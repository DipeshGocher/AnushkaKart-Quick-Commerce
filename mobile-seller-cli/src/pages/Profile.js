import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "../navigation/router";
import { Building2, CheckCircle, CreditCard, Edit2, Globe, Mail, MapPin, Phone, Rocket, Save, Shield, Store, User, X } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { apiErrorMessage } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import ChangePasswordCard from "../components/ChangePasswordCard";
import Page from "../components/Page";
import ShopLocationPicker from "../components/ShopLocationPicker";
import { Button, GradientBox, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";
import { toast } from "../utils/toast";

const EMPTY = {
  name: "",
  shopName: "",
  phone: "",
  email: "",
  lat: null,
  lng: null,
  radius: 5,
  address: "",
  locality: "",
  pincode: "",
  city: "",
  state: "",
  bankName: "",
  accountNumber: "",
  ifsc: "",
  accountHolder: "",
  upiId: "",
};

const Field = ({ label, children }) => (
  <View style={{ gap: 6 }}>
    <Text style={s.label}>{label}</Text>
    {children}
  </View>
);

const Section = ({ icon: Icon, tint, tintBg, top, title, sub, badge, action, children }) => (
  <View style={[s.card, { borderTopColor: top }]}>
    <View style={s.cardHead}>
      <View style={[s.cardIcon, { backgroundColor: tintBg }]}>
        <Icon size={20} color={tint} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Text style={s.cardTitle}>{title}</Text>
          {badge}
        </View>
        <Text style={s.cardSub}>{sub}</Text>
      </View>
    </View>
    {action}
    {children}
  </View>
);

const Note = ({ children }) => (
  <View style={s.note}>
    <Shield size={18} color={colors.emerald600} style={{ marginTop: 2 }} />
    <Text style={s.noteText}>{children}</Text>
  </View>
);

export default function SellerProfile() {
  const router = useRouter();
  const { setUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [formData, setFormData] = useState(EMPTY);

  const fetchProfile = useCallback(async (quiet) => {
    try {
      const response = await sellerApi.getProfile();
      const data = response.data.result || response.data.data;
      const bank = data?.bankDetails || {};
      setProfile(data);
      setFormData({
        name: data.name || "",
        shopName: data.shopName || "",
        phone: data.phone || "",
        email: data.email || "",
        lat: data.location?.coordinates?.[1] || null,
        lng: data.location?.coordinates?.[0] || null,
        radius: data.serviceRadius || 5,
        address: data.address || "",
        locality: data.locality || "",
        pincode: data.pincode || "",
        city: data.city || "",
        state: data.state || "",
        bankName: bank.bankName || data.bankName || "",
        accountNumber: bank.accountNumber || data.accountNumber || "",
        ifsc: bank.ifscCode || bank.ifsc || data.ifsc || "",
        accountHolder: bank.accountHolderName || bank.accountHolder || data.accountHolder || data.name || "",
        upiId: bank.upiId || "",
      });
    } catch {
      if (quiet !== true) toast.error("Failed to fetch profile");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);
  // never while the seller is editing: typed values must not be replaced
  const editingRef = useRef(false);
  editingRef.current = isEditing;
  useLiveRefresh(
    () => {
      if (!editingRef.current) fetchProfile(true);
    },
    { topics: ["catalog", "activity"] },
  );

  const handleLocationSelect = (location) => {
    setFormData((prev) => ({
      ...prev,
      lat: location.lat,
      lng: location.lng,
      radius: location.radius,
      address: location.address || prev.address,
      pincode: location.pincode || prev.pincode,
      city: location.city || prev.city,
      state: location.state || prev.state,
    }));
  };

  // same field rules as the web form
  const change = (name) => (raw) => {
    let value = raw;
    if (name === "name") value = raw.replace(/[^a-zA-Z\s]/g, "");
    else if (name === "phone") value = raw.replace(/[^0-9]/g, "").slice(0, 10);
    else if (name === "pincode") value = raw.replace(/[^0-9]/g, "").slice(0, 6);
    else if (name === "email") value = raw.trimStart();
    else if (name === "ifsc") value = raw.toUpperCase().trim();
    else if (name === "accountNumber") value = raw.replace(/[^0-9]/g, "");
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async () => {
    if (isSaving) return;
    if (!/^[0-9]{10}$/.test(formData.phone)) return toast.error("Please enter a valid 10-digit phone number.");
    if (!formData.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) return toast.error("Please enter a valid email address.");
    if (formData.pincode && !/^[1-9][0-9]{5}$/.test(formData.pincode)) return toast.error("Please enter a valid 6-digit Indian postal pincode.");
    setIsSaving(true);
    try {
      const payload = {
        ...formData,
        bankDetails: {
          bankName: formData.bankName,
          accountNumber: formData.accountNumber,
          ifsc: formData.ifsc,
          ifscCode: formData.ifsc,
          accountHolder: formData.accountHolder,
          accountHolderName: formData.accountHolder,
          upiId: formData.upiId,
        },
      };
      await sellerApi.updateProfile(payload);
      toast.success("Profile updated successfully");
      setIsEditing(false);
      setUser((prev) => (prev ? { ...prev, name: formData.name, shopName: formData.shopName } : prev));
      fetchProfile();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Failed to update profile"));
    } finally {
      setIsSaving(false);
    }
  };

  const toggleStatus = async () => {
    if (!profile) return;
    try {
      const newStatus = !profile.isActive;
      await sellerApi.updateProfile({ isActive: newStatus });
      setProfile((prev) => ({ ...prev, isActive: newStatus }));
      toast.success(`Shop is now ${newStatus ? "Active" : "Inactive"}`);
    } catch {
      toast.error("Failed to update shop status");
    }
  };

  if (isLoading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.page }}>
        <ActivityIndicator size="large" color={colors.slate900} />
      </View>
    );
  }

  const ro = !isEditing;
  const dim = ro ? { opacity: 0.75 } : null;
  const bankLinked = !!(formData.accountNumber && formData.bankName);
  const startEdit = () => setIsEditing(true);

  return (
    <Page onRefresh={isEditing ? undefined : () => fetchProfile()}>
      {/* header banner */}
      <GradientBox colors={["#0B132B", "#1C2541", "#6666FF"]} radius={24} style={{ padding: 20, gap: 16 }}>
        <View style={s.avatarRing}>
          <GradientBox colors={["#7777FF", "#6666FF", "#5555EE"]} radius={999} style={s.avatarGrad}>
            <View style={s.avatarIn}>
              <Text style={s.avatarLetter}>{profile?.name?.charAt(0)}</Text>
            </View>
          </GradientBox>
        </View>
        <View style={{ alignItems: "center", gap: 10 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
            <View style={s.rolePill}>
              <Store size={12} color={colors.primary} />
              <Text style={s.rolePillText}>{profile?.role || "Seller"}</Text>
            </View>
            <Pressable onPress={toggleStatus} style={[s.statusPill, { backgroundColor: profile?.isActive ? "#10B981" : "#F43F5E", borderColor: profile?.isActive ? "#34D399" : "#FB7185" }]}>
              <View style={[s.dot, { backgroundColor: profile?.isActive ? "#A7F3D0" : "#FECDD3" }]} />
              <Text style={s.statusText}>{profile?.isActive ? "Active Store" : "Inactive"}</Text>
            </Pressable>
          </View>
          <Text style={s.name}>{profile?.name}</Text>
          <View style={s.shopPill}>
            <Store size={16} color={colors.primary} />
            <Text style={s.shopPillText} numberOfLines={1}>{profile?.shopName || "Seller Store"}</Text>
          </View>
        </View>
        {!isEditing ? (
          <Pressable onPress={startEdit} style={({ pressed }) => [s.editBtn, pressed && { opacity: 0.85 }]}>
            <Edit2 size={16} color={colors.white} />
            <Text style={s.editBtnText}>EDIT PROFILE</Text>
          </Pressable>
        ) : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable onPress={() => { editingRef.current = false; setIsEditing(false); fetchProfile(); }} style={s.cancelBtn} accessibilityLabel="Cancel editing">
              <X size={20} color={colors.white} />
            </Pressable>
            <Pressable disabled={isSaving} onPress={handleSubmit} style={({ pressed }) => [s.editBtn, { flex: 1 }, (isSaving || pressed) && { opacity: 0.8 }]}>
              {isSaving ? <ActivityIndicator size="small" color={colors.white} /> : <Save size={18} color={colors.white} />}
              <Text style={s.editBtnText}>{isSaving ? "UPDATING..." : "SAVE CHANGES"}</Text>
            </Pressable>
          </View>
        )}
      </GradientBox>

      {/* business profile */}
      <Section icon={Store} tint={colors.primary} tintBg={colors.brand100} top={colors.primary} title="Business Profile" sub="Basic contact and shop credentials">
        <View style={{ gap: 16 }}>
          <Field label="Full Name *">
            <TextField icon={User} maxLength={50} value={formData.name} onChangeText={change("name")} editable={isEditing} placeholder="e.g. Harsh Sharma" style={dim} />
          </Field>
          <Field label="Store Name *">
            <TextField icon={Store} value={formData.shopName} onChangeText={change("shopName")} editable={isEditing} placeholder="e.g. Harsh's Hub" style={dim} />
          </Field>
          <Field label="Phone Number *">
            <TextField icon={Phone} keyboardType="phone-pad" maxLength={10} value={formData.phone} onChangeText={change("phone")} editable={isEditing} placeholder="10-digit mobile number" style={dim} />
          </Field>
          <Field label="Email Address *">
            <TextField icon={Mail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} value={formData.email} onChangeText={change("email")} editable={isEditing} placeholder="seller@domain.com" style={dim} />
          </Field>
        </View>
      </Section>

      <ChangePasswordCard />

      {/* bank */}
      <Section
        icon={Building2}
        tint={colors.emerald600}
        tintBg="#D1FAE5"
        top={colors.emerald500}
        title="Bank Account & Payout Details"
        sub="Bank details used for withdrawing your settled earnings"
        badge={
          bankLinked ? (
            <View style={[s.chipBadge, { backgroundColor: "#ECFDF5", borderColor: "#A7F3D0" }]}>
              <CheckCircle size={10} color="#047857" />
              <Text style={[s.chipBadgeText, { color: "#047857" }]}>Linked</Text>
            </View>
          ) : (
            <View style={[s.chipBadge, { backgroundColor: "#FFFBEB", borderColor: "#FDE68A" }]}>
              <Text style={[s.chipBadgeText, { color: "#B45309" }]}>Missing</Text>
            </View>
          )
        }
        action={ro ? <Button title={formData.accountNumber ? "EDIT BANK" : "ADD BANK"} variant="dark" small onPress={startEdit} style={{ alignSelf: "flex-start" }} /> : null}
      >
        <View style={{ gap: 16 }}>
          <Field label="Bank Name *">
            <TextField icon={Building2} value={formData.bankName} onChangeText={change("bankName")} editable={isEditing} placeholder="e.g. HDFC Bank, State Bank of India, ICICI" style={dim} />
          </Field>
          <Field label="Account Holder Name *">
            <TextField icon={User} value={formData.accountHolder} onChangeText={change("accountHolder")} editable={isEditing} placeholder="Name as per bank passbook" style={dim} />
          </Field>
          <Field label="Bank Account Number *">
            <TextField icon={CreditCard} secure={ro} keyboardType="number-pad" value={formData.accountNumber} onChangeText={change("accountNumber")} editable={isEditing} placeholder="Enter bank account number" style={dim} />
          </Field>
          <Field label="IFSC Code *">
            <TextField icon={Shield} maxLength={11} autoCapitalize="characters" autoCorrect={false} value={formData.ifsc} onChangeText={change("ifsc")} editable={isEditing} placeholder="e.g. HDFC0001234" style={dim} />
          </Field>
          <Field label="UPI ID / VPA (Optional)">
            <TextField icon={Globe} autoCapitalize="none" autoCorrect={false} value={formData.upiId} onChangeText={change("upiId")} editable={isEditing} placeholder="e.g. mobile@okhdfcbank" style={dim} />
          </Field>
          <Note>Payout funds are transferred directly to this account upon withdrawal approval. Make sure the Account Number and IFSC Code exactly match your bank passbook/statement.</Note>
        </View>
      </Section>

      {/* location */}
      <Section
        icon={MapPin}
        tint="#0047AB"
        tintBg="#DBEAFE"
        top="#0047AB"
        title="Location & Delivery Settings"
        sub="GPS pin for local orders & courier pickup address"
        action={ro ? <Button title="MANAGE" variant="dark" small onPress={startEdit} style={{ alignSelf: "flex-start" }} /> : null}
      >
        <View style={{ gap: 16 }}>
          <View style={s.pinBox}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <View style={[s.pinIcon, formData.lat ? { backgroundColor: colors.primary } : { backgroundColor: colors.white }]}>
                <MapPin size={22} color={formData.lat ? colors.white : colors.slate400} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>{formData.lat ? "Store Map Location Pin" : "Location Not Defined"}</Text>
                <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate600, lineHeight: 18 }}>
                  {formData.address || "Click change pin to precisely mark your shop coordinates on the map."}
                </Text>
              </View>
            </View>
            {isEditing ? (
              <Button title="CHANGE PIN" variant="outline" small onPress={() => setIsMapOpen(true)} />
            ) : null}
            {formData.lat ? (
              <View style={s.coordRow}>
                <View style={s.coord}>
                  <Text style={s.coordLabel}>Latitude:</Text>
                  <Text style={s.coordValue}>{formData.lat.toFixed(6)}</Text>
                </View>
                <View style={s.coord}>
                  <Text style={s.coordLabel}>Longitude:</Text>
                  <Text style={s.coordValue}>{formData.lng.toFixed(6)}</Text>
                </View>
              </View>
            ) : null}
          </View>

          <View style={s.pickup}>
            <View style={{ gap: 4, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.slate200 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Store size={17} color={colors.primary} />
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 }}>Courier Pickup Address</Text>
              </View>
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, lineHeight: 18 }}>Shiprocket couriers will pick up Pan-India customer parcels and return packages from this address.</Text>
              {profile?.shiprocketPickupLocation ? (
                <View style={s.srCode}>
                  <View style={[s.dot, { backgroundColor: "#6366F1" }]} />
                  <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#4338CA" }}>Shiprocket Code: {profile.shiprocketPickupLocation}</Text>
                </View>
              ) : null}
            </View>
            <Field label="Street Address *">
              <TextField value={formData.address} onChangeText={change("address")} editable={isEditing} placeholder="e.g. Shop No. 12, Commercial Complex, Main Road" style={dim} />
            </Field>
            <Field label="Locality / Landmark">
              <TextField value={formData.locality} onChangeText={change("locality")} editable={isEditing} placeholder="e.g. Near Bus Stand / Metro Station" style={dim} />
            </Field>
            <Field label="City *">
              <TextField value={formData.city} onChangeText={change("city")} editable={isEditing} placeholder="e.g. Indore" style={dim} />
            </Field>
            <Field label="State *">
              <TextField value={formData.state} onChangeText={change("state")} editable={isEditing} placeholder="e.g. Madhya Pradesh" style={dim} />
            </Field>
            <Field label="Postal Code (Pincode) *">
              <TextField keyboardType="number-pad" maxLength={6} value={formData.pincode} onChangeText={change("pincode")} editable={isEditing} placeholder="e.g. 452001" style={dim} />
            </Field>
          </View>
          <Note>Your store location and registered pincode determine local quick delivery availability. Pan-India customers across all other pincodes can still order via Shiprocket courier.</Note>
        </View>
      </Section>

      {/* security & trust */}
      <GradientBox colors={["#0B132B", "#1C2541", "#0A1128"]} radius={24} style={s.trust}>
        <View style={s.trustHead}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Shield size={18} color={colors.primary} />
            <Text style={s.trustTitle}>Security & Trust</Text>
          </View>
          <View style={s.secure}>
            <CheckCircle size={12} color="#34D399" />
            <Text style={s.secureText}>SECURE</Text>
          </View>
        </View>
        <TrustRow icon={Shield} grad={["#7777FF", "#6666FF"]} labelColor="#C7C7FF" label="Verification Status">
          {profile?.isVerified ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={[s.trustValue, { color: "#34D399" }]}>Verified Merchant</Text>
              <CheckCircle size={14} color="#34D399" />
            </View>
          ) : (
            <Text style={[s.trustValue, { color: "#FBBF24" }]}>Verification Pending</Text>
          )}
        </TrustRow>
        <TrustRow icon={Rocket} grad={["#2563EB", "#6366F1"]} labelColor="#93C5FD" label="Partner Tier">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={s.trustValue}>Standard Growth</Text>
            <Text style={s.pro}>PRO</Text>
          </View>
        </TrustRow>
        <TrustRow icon={Globe} grad={["#10B981", "#2DD4BF"]} labelColor="#6EE7B7" label="Coverage Region">
          <Text style={s.trustValue}>Pan India Reach</Text>
        </TrustRow>
        <View style={s.enc}>
          <Shield size={16} color={colors.primary} />
          <Text style={{ flex: 1, fontFamily: fonts.medium, fontSize: 11, color: colors.slate300, lineHeight: 16 }}>256-Bit Encrypted Data & Store Identity Verification Active</Text>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 }}>
          <Text onPress={() => router.push("/terms")} style={s.legalLink}>Seller Terms</Text>
          <Text style={{ color: colors.slate400 }}>•</Text>
          <Text onPress={() => router.push("/privacy")} style={s.legalLink}>Seller Privacy Policy</Text>
        </View>
      </GradientBox>

      <ShopLocationPicker
        visible={isMapOpen}
        onClose={() => setIsMapOpen(false)}
        onConfirm={(loc) => {
          handleLocationSelect(loc);
          setIsMapOpen(false);
        }}
        initial={formData.lat ? { lat: formData.lat, lng: formData.lng } : null}
        radius={formData.radius}
      />
    </Page>
  );
}

function TrustRow({ icon: Icon, grad, label, labelColor, children }) {
  return (
    <View style={s.trustRow}>
      <GradientBox colors={grad} radius={12} style={{ height: 44, width: 44, alignItems: "center", justifyContent: "center" }}>
        <Icon size={20} color={colors.white} />
      </GradientBox>
      <View style={{ flex: 1 }}>
        <Text style={[s.trustLabel, { color: labelColor }]}>{label}</Text>
        {children}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  card: { backgroundColor: colors.white, borderRadius: radius.xl, borderTopWidth: 4, padding: 20, gap: 16 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  cardIcon: { height: 40, width: 40, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.slate900 },
  cardSub: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  chipBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  chipBadgeText: { fontFamily: fonts.black, fontSize: 10, textTransform: "uppercase", letterSpacing: 0.8 },
  note: { flexDirection: "row", gap: 12, padding: 16, backgroundColor: "rgba(236,253,245,0.8)", borderRadius: radius.lg, borderWidth: 1, borderColor: "#D1FAE5" },
  noteText: { flex: 1, fontFamily: fonts.medium, fontSize: 12, color: "#064E3B", lineHeight: 18 },
  avatarRing: { alignItems: "center" },
  avatarGrad: { height: 112, width: 112, padding: 3, alignItems: "center", justifyContent: "center" },
  avatarIn: { height: "100%", width: "100%", borderRadius: 999, backgroundColor: colors.white, borderWidth: 4, borderColor: colors.white, alignItems: "center", justifyContent: "center" },
  avatarLetter: { fontFamily: fonts.black, fontSize: 44, color: colors.primary },
  rolePill: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: "rgba(102,102,255,0.2)", borderRadius: 999, borderWidth: 1, borderColor: "rgba(102,102,255,0.4)" },
  rolePillText: { fontFamily: fonts.black, fontSize: 10, color: colors.brand200, textTransform: "uppercase", letterSpacing: 2 },
  statusPill: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  statusText: { fontFamily: fonts.black, fontSize: 10, color: colors.white, textTransform: "uppercase", letterSpacing: 2 },
  dot: { height: 8, width: 8, borderRadius: 4 },
  name: { fontFamily: fonts.black, fontSize: 26, color: colors.white, textAlign: "center" },
  shopPill: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: "rgba(255,255,255,0.1)", borderRadius: radius.lg, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)", maxWidth: "100%" },
  shopPillText: { flexShrink: 1, fontFamily: fonts.extrabold, fontSize: 13, color: colors.brand200 },
  editBtn: { height: 52, borderRadius: radius.lg, backgroundColor: colors.primary, borderWidth: 1, borderColor: "rgba(102,102,255,0.4)", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  editBtnText: { fontFamily: fonts.black, fontSize: 12, color: colors.white, letterSpacing: 2 },
  cancelBtn: { height: 52, width: 52, borderRadius: radius.lg, backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", alignItems: "center", justifyContent: "center" },
  pinBox: { backgroundColor: colors.brand50, padding: 16, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.brand100, gap: 14 },
  pinIcon: { height: 44, width: 44, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  coordRow: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(226,232,240,0.6)" },
  coord: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(255,255,255,0.8)", paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, borderWidth: 1, borderColor: "rgba(226,232,240,0.6)" },
  coordLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1 },
  coordValue: { fontFamily: fonts.semibold, fontSize: 12, color: colors.slate700 },
  pickup: { backgroundColor: "rgba(248,250,252,0.7)", padding: 16, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, gap: 16 },
  srCode: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", backgroundColor: "#EEF2FF", borderWidth: 1, borderColor: "#C7D2FE", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginTop: 4 },
  trust: { padding: 20, borderTopWidth: 4, borderTopColor: colors.primary, gap: 14 },
  trustHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.1)" },
  trustTitle: { fontFamily: fonts.black, fontSize: 12, color: "#A5A5FF", textTransform: "uppercase", letterSpacing: 2 },
  secure: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(16,185,129,0.2)", borderWidth: 1, borderColor: "rgba(16,185,129,0.3)" },
  secureText: { fontFamily: fonts.black, fontSize: 10, color: "#34D399", letterSpacing: 1 },
  trustRow: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: radius.xl, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  trustLabel: { fontFamily: fonts.black, fontSize: 10, textTransform: "uppercase", letterSpacing: 1.5 },
  trustValue: { fontFamily: fonts.bold, fontSize: 14, color: colors.white, marginTop: 2 },
  pro: { fontFamily: fonts.bold, fontSize: 10, color: "#93C5FD", backgroundColor: "rgba(59,130,246,0.2)", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  enc: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: radius.lg, backgroundColor: "rgba(102,102,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.1)" },
  legalLink: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate400, textDecorationLine: "underline" },
});
