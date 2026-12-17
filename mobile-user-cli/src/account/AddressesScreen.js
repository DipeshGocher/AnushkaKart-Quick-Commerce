import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, Modal, StyleSheet, KeyboardAvoidingView, Platform } from "react-native";
import { useLocalSearchParams, useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Plus, Trash2, Edit2 } from "lucide-react-native";
import AccountHeader from "./AccountHeader";
import AddAddressModal from "../location/AddAddressModal";
import { useLocation } from "../location/LocationContext";
import { customerApi } from "../api/customerApi";
import { toast } from "../utils/toast";
import { fonts } from "../theme";

// Port of customer/pages/AddressesPage.jsx (mobile view). Login required: wrap with RequireAuth in the route file.
const TYPE_TONE = {
  Home: { bg: "rgba(255,247,237,0.8)", border: "#FFEDD5", emoji: "🏠" },
  Work: { bg: "rgba(250,245,255,0.8)", border: "#F3E8FF", emoji: "💼" },
  Other: { bg: "rgba(236,253,245,0.8)", border: "#D1FAE5", emoji: "📍" },
};

const emptyForm = { type: "home", name: "", phone: "", address: "", landmark: "", city: "", state: "", pincode: "" };

function TypePicker({ value, onChange }) {
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {["home", "work", "other"].map((t) => (
        <Pressable key={t} onPress={() => onChange(t)} style={[styles.typeBtn, value === t && styles.typeBtnOn]}>
          <Text style={[styles.typeText, value === t && { color: "#6666FF" }]}>{t.charAt(0).toUpperCase() + t.slice(1)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Labeled({ label, children }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

export default function AddressesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { refreshAddresses } = useLocation();
  const [addresses, setAddresses] = useState([]);
  const [rawAddresses, setRawAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [editForm, setEditForm] = useState(emptyForm);
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const busy = useRef(false);

  const fetchAddresses = useCallback(async () => {
    try {
      setLoadFailed(false);
      const { data } = await customerApi.getProfile();
      const profile = data?.result ?? data?.data ?? data;
      const raw = Array.isArray(profile?.addresses) ? profile.addresses : [];
      setRawAddresses(raw);
      setAddresses(
        raw.map((addr, idx) => ({
          id: addr._id ?? idx,
          type: (addr.label || "home").charAt(0).toUpperCase() + (addr.label || "home").slice(1),
          name: profile?.name ?? "",
          address: addr.fullAddress || [addr.landmark, addr.city, addr.state, addr.pincode].filter(Boolean).join(", ") || "",
          landmark: addr.landmark,
          city: addr.city,
          state: addr.state,
          pincode: addr.pincode,
          phone: profile?.phone ?? "",
          isDefault: idx === 0,
        })),
      );
    } catch {
      // Do not pretend the list is empty: show an error with Retry and keep Add/Edit/Delete off until it loads.
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAddresses();
  }, [fetchAddresses]);

  // /addresses?add=1 (from the location drawer) opens the Add form straight away
  useEffect(() => {
    if (params?.add === "1" && !loading) {
      router.setParams({ add: undefined });
      setIsAddOpen(true);
    }
  }, [params?.add, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const indexOf = (a) => addresses.findIndex((x) => x.id === a.id || (x.address === a.address && x.type === a.type));

  const handleEdit = (addr) => {
    setSelected(addr);
    setEditForm({
      type: (addr.type || "Home").toLowerCase(),
      name: addr.name ?? "",
      phone: addr.phone ?? "",
      address: addr.address ?? "",
      landmark: addr.landmark ?? "",
      city: addr.city ?? "",
      state: addr.state ?? "",
      pincode: addr.pincode ?? "",
    });
    setIsEditOpen(true);
  };

  const handleUpdate = async () => {
    if (!selected || busy.current) return;
    const address = editForm.address?.trim();
    if (!address) return toast.error("Please enter the address");
    const idx = indexOf(selected);
    if (idx < 0) return setIsEditOpen(false);
    busy.current = true;
    setUpdating(true);
    try {
      const updatedRaw = {
        ...(rawAddresses[idx] && typeof rawAddresses[idx] === "object" ? rawAddresses[idx] : {}),
        label: editForm.type.toLowerCase(),
        fullAddress: address,
        ...(editForm.landmark?.trim() && { landmark: editForm.landmark.trim() }),
        ...(editForm.city?.trim() && { city: editForm.city.trim() }),
        ...(editForm.state?.trim() && { state: editForm.state.trim() }),
        ...(editForm.pincode?.trim() && { pincode: editForm.pincode.trim() }),
      };
      // Best effort: refresh coordinates + placeId so delivery fees stay right.
      try {
        const query = [address, editForm.landmark?.trim(), editForm.city?.trim(), editForm.state?.trim(), editForm.pincode?.trim()].filter(Boolean).join(", ");
        const geo = await customerApi.geocodeAddress(query);
        const loc = geo.data?.result?.location;
        if (loc && typeof loc.lat === "number" && typeof loc.lng === "number") {
          updatedRaw.location = { lat: loc.lat, lng: loc.lng };
          if (geo.data?.result?.placeId) updatedRaw.placeId = geo.data.result.placeId;
          if (geo.data?.result?.formattedAddress) updatedRaw.formattedAddress = geo.data.result.formattedAddress;
        }
      } catch (e) {
        toast.error(e?.response?.data?.message || "Could not refresh coordinates for this address. Delivery fees may be inaccurate.");
      }
      await customerApi.updateProfile({
        ...(editForm.name?.trim() && { name: editForm.name.trim() }),
        ...(editForm.phone?.trim() && { phone: editForm.phone.trim() }),
        addresses: rawAddresses.map((raw, i) => (i === idx ? updatedRaw : raw)),
      });
      toast.success("Address updated successfully");
      setIsEditOpen(false);
      setSelected(null);
      setLoading(true);
      await fetchAddresses();
      await refreshAddresses?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to update address");
    } finally {
      busy.current = false;
      setUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!selected || busy.current) return;
    const idx = indexOf(selected);
    if (idx < 0) return setIsDeleteOpen(false);
    busy.current = true;
    setDeleting(true);
    try {
      await customerApi.updateProfile({ addresses: rawAddresses.filter((_, i) => i !== idx) });
      toast.success("Address deleted successfully");
      setIsDeleteOpen(false);
      setSelected(null);
      setLoading(true);
      await fetchAddresses();
      await refreshAddresses?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Failed to delete address");
    } finally {
      busy.current = false;
      setDeleting(false);
    }
  };

  const setEdit = (patch) => setEditForm((f) => ({ ...f, ...patch }));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AccountHeader title="Saved Addresses" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110, gap: 16 }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => !loading && !loadFailed && setIsAddOpen(true)} style={[styles.addBtn, (loading || loadFailed) && { opacity: 0.5 }]}>
          <View style={styles.addIcon}><Plus size={18} color="#6666FF" strokeWidth={2.5} /></View>
          <Text style={styles.addText}>Add New Address</Text>
        </Pressable>

        {loading ? (
          [0, 1, 2].map((i) => (
            <View key={i} style={[styles.card, { gap: 12, padding: 20 }]}>
              <View style={[styles.skel, { width: 128, height: 20 }]} />
              <View style={[styles.skel, { width: "80%" }]} />
              <View style={[styles.skel, { width: "66%" }]} />
            </View>
          ))
        ) : loadFailed ? (
          <View style={[styles.card, { padding: 24, alignItems: "center" }]}>
            <Text style={styles.emptyTitle}>Could not load your addresses</Text>
            <Text style={styles.emptySub}>Check your connection and try again.</Text>
            <Pressable
              onPress={() => {
                setLoading(true);
                fetchAddresses();
              }}
              style={[styles.addBtn, { marginTop: 16, paddingHorizontal: 24 }]}
              accessibilityRole="button"
            >
              <Text style={styles.addText}>Retry</Text>
            </Pressable>
          </View>
        ) : addresses.length === 0 ? (
          <View style={[styles.card, { padding: 24, alignItems: "center" }]}>
            <View style={styles.emptyIcon}><Text style={{ fontSize: 20 }}>📍</Text></View>
            <Text style={styles.emptyTitle}>No saved addresses</Text>
            <Text style={styles.emptySub}>Add your first delivery address above</Text>
          </View>
        ) : (
          addresses.map((addr) => {
            const tone = TYPE_TONE[addr.type] || TYPE_TONE.Other;
            return (
              <View key={String(addr.id)} style={[styles.card, { overflow: "hidden" }]}>
                {addr.isDefault && (
                  <View style={styles.defaultTag}><Text style={styles.defaultText}>DEFAULT</Text></View>
                )}
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 14 }}>
                  <View style={[styles.typeCircle, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                    <Text style={{ fontSize: 18 }}>{tone.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addrType}>{addr.type}</Text>
                    <Text style={styles.addrName}>{addr.name}</Text>
                    <Text style={styles.addrLine}>{addr.address}</Text>
                    <Text style={[styles.addrLine, { marginBottom: 8 }]}>{[addr.city, addr.state, addr.pincode].filter(Boolean).join(", ")}</Text>
                    <Text style={styles.addrPhone}>Phone: {addr.phone}</Text>
                  </View>
                </View>
                <View style={styles.actions}>
                  <Pressable onPress={() => handleEdit(addr)} style={styles.actBtn}>
                    <Edit2 size={14} color="#334155" />
                    <Text style={styles.actText}>Edit</Text>
                  </Pressable>
                  <Pressable onPress={() => { setSelected(addr); setIsDeleteOpen(true); }} style={styles.actBtn}>
                    <Trash2 size={14} color="#334155" />
                    <Text style={styles.actText}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            );
          })
        )}
      </ScrollView>

      <AddAddressModal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} onAddressSaved={fetchAddresses} />

      <Modal visible={isEditOpen} transparent animationType="fade" onRequestClose={() => !updating && setIsEditOpen(false)} statusBarTranslucent>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={styles.dialog}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
              <View>
                <Text style={styles.dialogTitle}>Edit Address</Text>
                <Text style={styles.dialogSub}>Update your delivery details.</Text>
              </View>
              <Labeled label="Address Type"><TypePicker value={editForm.type} onChange={(t) => setEdit({ type: t })} /></Labeled>
              <Labeled label="Full Name"><TextInput style={styles.input} value={editForm.name} onChangeText={(v) => setEdit({ name: v })} autoCapitalize="words" /></Labeled>
              <Labeled label="Phone Number"><TextInput style={styles.input} value={editForm.phone} onChangeText={(v) => setEdit({ phone: v })} keyboardType="phone-pad" /></Labeled>
              <Labeled label="Address">
                <TextInput style={[styles.input, { height: 76, textAlignVertical: "top" }]} value={editForm.address} onChangeText={(v) => setEdit({ address: v })} multiline />
              </Labeled>
              <Labeled label="Nearest Landmark (optional)">
                <TextInput style={styles.input} value={editForm.landmark} onChangeText={(v) => setEdit({ landmark: v })} placeholder="Near City Mall, Opp. Temple" placeholderTextColor="#94A3B8" />
              </Labeled>
              <View style={{ flexDirection: "row", gap: 16 }}>
                <View style={{ flex: 1 }}><Labeled label="City"><TextInput style={styles.input} value={editForm.city} onChangeText={(v) => setEdit({ city: v })} placeholder="New Delhi" placeholderTextColor="#94A3B8" /></Labeled></View>
                <View style={{ flex: 1 }}><Labeled label="State"><TextInput style={styles.input} value={editForm.state} onChangeText={(v) => setEdit({ state: v })} placeholder="Delhi" placeholderTextColor="#94A3B8" /></Labeled></View>
              </View>
              <Labeled label="Pincode">
                <TextInput style={styles.input} value={editForm.pincode} onChangeText={(v) => setEdit({ pincode: v.replace(/[^0-9]/g, "") })} keyboardType="number-pad" maxLength={6} placeholder="110075" placeholderTextColor="#94A3B8" />
              </Labeled>
              <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
                <Pressable disabled={updating} onPress={() => setIsEditOpen(false)} style={[styles.dBtn, styles.dOutline, updating && { opacity: 0.5 }]}>
                  <Text style={[styles.dText, { color: "#0F172A" }]}>Cancel</Text>
                </Pressable>
                <Pressable disabled={updating} onPress={handleUpdate} style={[styles.dBtn, { backgroundColor: "#6666FF" }, updating && { opacity: 0.5 }]}>
                  <Text style={[styles.dText, { color: "#fff" }]}>{updating ? "Updating..." : "Update Address"}</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={isDeleteOpen} transparent animationType="fade" onRequestClose={() => !deleting && setIsDeleteOpen(false)} statusBarTranslucent>
        <View style={styles.overlay}>
          <View style={[styles.dialog, { gap: 12 }]}>
            <Text style={[styles.dialogTitle, { color: "#DC2626" }]}>Delete Address?</Text>
            <Text style={styles.dialogSub}>Are you sure you want to delete this address? This action cannot be undone.</Text>
            {selected && (
              <View style={styles.delBox}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#1E293B", marginBottom: 4 }}>{selected.type}</Text>
                <Text style={{ fontFamily: fonts.regular, fontSize: 14, color: "#475569" }}>{selected.address}</Text>
              </View>
            )}
            <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
              <Pressable disabled={deleting} onPress={() => setIsDeleteOpen(false)} style={[styles.dBtn, styles.dOutline, deleting && { opacity: 0.5 }]}>
                <Text style={[styles.dText, { color: "#0F172A" }]}>Cancel</Text>
              </Pressable>
              <Pressable disabled={deleting} onPress={handleConfirmDelete} style={[styles.dBtn, { backgroundColor: "#EF4444" }, deleting && { opacity: 0.5 }]}>
                <Text style={[styles.dText, { color: "#fff" }]}>{deleting ? "Deleting..." : "Delete"}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  addBtn: { backgroundColor: "#fff", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  addIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#F5F5FF", borderWidth: 1, borderColor: "#EEEEFF", alignItems: "center", justifyContent: "center" },
  addText: { fontFamily: fonts.bold, fontSize: 14, color: "#334155" },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#F1F5F9" },
  skel: { height: 16, borderRadius: 4, backgroundColor: "#E2E8F0" },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(255,247,237,0.8)", borderWidth: 1, borderColor: "#FFEDD5", alignItems: "center", justifyContent: "center", marginBottom: 12 },
  emptyTitle: { fontFamily: fonts.semibold, fontSize: 15, color: "#334155", marginBottom: 4 },
  emptySub: { fontFamily: fonts.regular, fontSize: 14, color: "#64748B" },
  defaultTag: { position: "absolute", top: 0, right: 0, backgroundColor: "#6666FF", paddingHorizontal: 12, paddingVertical: 4, borderBottomLeftRadius: 12 },
  defaultText: { fontFamily: fonts.bold, fontSize: 10, color: "#fff", letterSpacing: 0.5 },
  typeCircle: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  addrType: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B", marginBottom: 2 },
  addrName: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B", marginBottom: 4 },
  addrLine: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 19, color: "#64748B", marginBottom: 4 },
  addrPhone: { fontFamily: fonts.bold, fontSize: 12, color: "#334155" },
  actions: { marginTop: 16, flexDirection: "row", gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  actBtn: { flex: 1, paddingVertical: 8, borderRadius: 8, backgroundColor: "#F1F5F9", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  actText: { fontFamily: fonts.medium, fontSize: 12, color: "#334155" },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", padding: 16 },
  dialog: { backgroundColor: "#fff", borderRadius: 12, padding: 24, width: "100%", maxWidth: 425, maxHeight: "92%", borderWidth: 1, borderColor: "#E2E8F0" },
  dialogTitle: { fontFamily: fonts.semibold, fontSize: 18, color: "#0F172A" },
  dialogSub: { fontFamily: fonts.regular, fontSize: 14, color: "#64748B", marginTop: 6 },
  label: { fontFamily: fonts.medium, fontSize: 14, color: "#0F172A" },
  input: { paddingHorizontal: 12, paddingVertical: 8, minHeight: 40, borderRadius: 6, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff", fontFamily: fonts.regular, fontSize: 14, color: "#0F172A" },
  typeBtn: { flex: 1, height: 40, borderRadius: 6, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  typeBtnOn: { borderColor: "#6666FF", backgroundColor: "#F5F5FF" },
  typeText: { fontFamily: fonts.medium, fontSize: 14, color: "#0F172A" },
  dBtn: { height: 40, paddingHorizontal: 16, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  dOutline: { borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff" },
  dText: { fontFamily: fonts.medium, fontSize: 14 },
  delBox: { backgroundColor: "#F8FAFC", padding: 16, borderRadius: 12, borderWidth: 1, borderColor: "#F1F5F9", marginVertical: 8 },
});
