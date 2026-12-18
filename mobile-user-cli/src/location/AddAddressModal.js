import { useEffect, useRef, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView, BackHandler, StyleSheet } from "react-native";
import TextInput from "../components/TextInput";
import { X, Search, MapPin, Building2, Check, Home, Briefcase, ArrowLeft, Contact } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { useLocation } from "./LocationContext";
import { customerApi } from "../api/customerApi";
import { apiErrorMessage } from "../api/client";
import { usePlaceSearch, resolvePlace } from "./placeSearch";
import { toast } from "../utils/toast";
import { fonts } from "../theme";
import SlideModal from "../components/SlideModal";

// Distance between two coordinates in km / m (same helper as the web modal)
function calculateDistance(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const d = R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  if (d < 1) return `${Math.round(d * 1000)} m`;
  return `${d.toFixed(1)} km`;
}

// Native port of customer/components/shared/AddAddressModal.jsx
export default function AddAddressModal({ isOpen, onClose, onAddressSaved, initialAddress = null }) {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { currentLocation, updateLocation, refreshAddresses } = useLocation();

  const [addressType, setAddressType] = useState("home"); // 'home' | 'work' | 'other'
  const [contactMode, setContactMode] = useState("myself"); // 'myself' | 'someone_else'
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [completeAddress, setCompleteAddress] = useState("");
  const [landmark, setLandmark] = useState("");

  const [selectedArea, setSelectedArea] = useState("");
  const [selectedCity, setSelectedCity] = useState("");
  const [selectedState, setSelectedState] = useState("");
  const [selectedPincode, setSelectedPincode] = useState("");
  const [selectedCoords, setSelectedCoords] = useState(null); // { lat, lng }
  const [selectedPlaceId, setSelectedPlaceId] = useState("");
  const [formattedAddress, setFormattedAddress] = useState("");

  const [isSearchSheetOpen, setIsSearchSheetOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [isResolvingPlace, setIsResolvingPlace] = useState(false);
  const [saving, setSaving] = useState(false);
  const searchInputRef = useRef(null);

  const { predictions: placePredictions, searching: isSearchingPlaces, error: placesError, reset: resetPredictions } = usePlaceSearch({
    query: searchQuery,
    enabled: isOpen && isSearchSheetOpen,
    minLength: 2,
    debounceMs: 350,
    location: currentLocation,
  });

  // Initialise the form when opening
  useEffect(() => {
    if (!isOpen) return;
    if (initialAddress) {
      setReceiverName(initialAddress.name || initialAddress.receiverName || "");
      const rawPhone = initialAddress.phone || initialAddress.receiverPhone || "";
      setReceiverPhone(rawPhone.replace(/^\+91/, "").trim());
      setContactMode("myself");
      let parsedCity = initialAddress.city || "";
      let parsedPin = initialAddress.pincode || "";
      const pinMatch = parsedCity.match(/\b\d{6}\b/);
      if (pinMatch) {
        if (!parsedPin) parsedPin = pinMatch[0];
        parsedCity = parsedCity.replace(/\b\d{6}\b/, "").trim();
      }
      setSelectedCity(parsedCity);
      setSelectedState(initialAddress.state || "");
      setSelectedPincode(parsedPin);
      setSelectedArea(initialAddress.area || initialAddress.street || initialAddress.areaName || initialAddress.address || "");
      setSelectedCoords(initialAddress.location || null);
      setSelectedPlaceId(initialAddress.placeId || "");
      setFormattedAddress(initialAddress.formattedAddress || initialAddress.address || "");
      setCompleteAddress(initialAddress.address || initialAddress.fullAddress || "");
      setLandmark(initialAddress.landmark || "");
      setAddressType((initialAddress.type || initialAddress.label || "home").toLowerCase());
    } else {
      // "+ Add new address" -> empty form, but "Myself" starts already filled with the user's own name and phone
      setReceiverName(user?.name || "");
      setReceiverPhone((user?.phone || "").replace(/^\+91/, "").trim());
      setContactMode("myself");
      setCompleteAddress("");
      setLandmark("");
      setSelectedArea("");
      setSelectedCity("");
      setSelectedState("");
      setSelectedPincode("");
      setSelectedCoords(null);
      setSelectedPlaceId("");
      setFormattedAddress("");
      setAddressType("home");
    }
    setIsSearchSheetOpen(false);
    setSearchQuery("");
    resetPredictions();
  }, [isOpen, initialAddress]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the profile finishes loading after the form opened, fill "Myself" then (only while the fields are still empty)
  useEffect(() => {
    if (!isOpen || initialAddress || contactMode !== "myself") return;
    if (!receiverName && user?.name) setReceiverName(user.name);
    if (!receiverPhone && user?.phone) setReceiverPhone(String(user.phone).replace(/^\+91/, "").trim());
  }, [user?.name, user?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  // Android back closes the search sheet first, then the form
  useEffect(() => {
    if (!isOpen) return undefined;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (isSearchSheetOpen) setIsSearchSheetOpen(false);
      else if (!saving) onClose();
      return true;
    });
    return () => sub.remove();
  }, [isOpen, isSearchSheetOpen, saving, onClose]);

  const handleContactModeChange = (mode) => {
    setContactMode(mode);
    if (mode === "myself") {
      setReceiverName(user?.name || "");
      setReceiverPhone((user?.phone || "").replace(/^\+91/, "").trim());
    } else {
      setReceiverName("");
      setReceiverPhone("");
    }
  };

  const handleSelectPlace = async (prediction) => {
    if (isResolvingPlace) return;
    setIsResolvingPlace(true);
    try {
      const r = await resolvePlace(prediction);
      setSelectedArea(r.area || prediction.structured_formatting?.main_text || prediction.description);
      if (r.city) setSelectedCity(r.city);
      if (r.state) setSelectedState(r.state);
      if (r.pincode) setSelectedPincode(r.pincode);
      if (r.lat != null && r.lng != null) setSelectedCoords({ lat: r.lat, lng: r.lng });
      setSelectedPlaceId(prediction.place_id || "");
      setFormattedAddress(r.formatted || prediction.description);
      setIsSearchSheetOpen(false);
      setSearchQuery("");
      resetPredictions();
    } catch {
      toast.error("Could not resolve location details. Please try again.");
    } finally {
      setIsResolvingPlace(false);
    }
  };

  const handleSaveAddress = async () => {
    if (saving) return; // never submit twice
    const trimmedAddress = completeAddress.trim();
    const trimmedName = receiverName.trim();
    const cleanPhone = receiverPhone.replace(/\D/g, "");
    if (!selectedArea && !selectedCity) return toast.error("Please click 'Select an area, street' to pick your location first");
    if (!trimmedAddress) return toast.error("Please enter complete address (Flat/House No., Building, etc.)");
    if (!trimmedName) return toast.error("Please enter receiver's name");
    if (cleanPhone.length < 10) return toast.error("Please enter a valid 10-digit mobile number");

    setSaving(true);
    try {
      const unifiedFullAddress = [trimmedAddress, selectedArea, landmark.trim(), selectedCity, selectedState, selectedPincode].filter(Boolean).join(", ");
      const newAddrObject = {
        label: addressType.toLowerCase(),
        fullAddress: unifiedFullAddress,
        formattedAddress: formattedAddress || unifiedFullAddress,
        landmark: landmark.trim() || undefined,
        city: selectedCity || undefined,
        state: selectedState || undefined,
        pincode: selectedPincode || undefined,
        location: selectedCoords || undefined,
        placeId: selectedPlaceId || undefined,
        receiverName: trimmedName,
        receiverPhone: cleanPhone.startsWith("91") && cleanPhone.length > 10 ? `+${cleanPhone}` : `+91${cleanPhone.slice(-10)}`,
      };

      // existing addresses of the profile
      let currentAddresses = [];
      try {
        const { data } = await customerApi.getProfile();
        const profile = data?.result ?? data?.data ?? data;
        if (Array.isArray(profile?.addresses)) currentAddresses = profile.addresses;
      } catch {
        // Never save over addresses we could not read: that would delete the ones already saved.
        toast.error("Could not load your saved addresses. Check your connection and try again.");
        return;
      }

      let updatedAddresses;
      const targetId = initialAddress?.id || initialAddress?._id;
      if (targetId) {
        let found = false;
        updatedAddresses = currentAddresses.map((a, i) => {
          if (a._id === targetId || a.id === targetId || String(i) === String(targetId)) {
            found = true;
            return { ...a, ...newAddrObject };
          }
          return a;
        });
        if (!found) updatedAddresses = [newAddrObject, ...currentAddresses];
      } else {
        updatedAddresses = [newAddrObject, ...currentAddresses];
      }

      await customerApi.updateProfile({ name: trimmedName, phone: newAddrObject.receiverPhone, addresses: updatedAddresses });

      // so the header, pincode and coordinates update everywhere at once
      updateLocation(
        {
          name: unifiedFullAddress,
          time: "20-35 mins",
          city: selectedCity,
          state: selectedState,
          pincode: selectedPincode,
          latitude: selectedCoords?.lat,
          longitude: selectedCoords?.lng,
          addressId: targetId || `addr-${Date.now()}`,
        },
        { persist: true, updateSavedHome: addressType === "home" },
      );
      await refreshAddresses?.();
      toast.success(initialAddress ? "Delivery address updated successfully!" : "Delivery address saved successfully!");
      onAddressSaved?.({ ...newAddrObject, id: targetId || `addr-${Date.now()}`, phone: newAddrObject.receiverPhone, name: trimmedName, address: unifiedFullAddress });
      onClose();
    } catch (err) {
      toast.error(apiErrorMessage(err, "Failed to save address"));
    } finally {
      setSaving(false);
    }
  };

  const typeBtn = (key, label, Icon) => {
    const on = addressType === key;
    return (
      <Pressable key={key} onPress={() => setAddressType(key)} style={[styles.typeBtn, on ? { borderColor: "#059669", backgroundColor: "#ECFDF5" } : { borderColor: "#E2E8F0" }]}>
        <Icon size={14} color={on ? "#047857" : "#475569"} />
        <Text style={[styles.typeText, { color: on ? "#047857" : "#475569" }]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <SlideModal dim="rgba(0,0,0,0.6)" visible={isOpen} transparent onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => !saving && onClose()} />
        <View style={[styles.sheet, { maxHeight: "92%" }]}>
          <View style={styles.head}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <Pressable onPress={onClose} hitSlop={8} style={styles.headBtn} accessibilityLabel="Back">
                <ArrowLeft size={20} color="#334155" />
              </Pressable>
              <Text style={styles.headTitle}>{initialAddress ? "Edit address details" : "Add address details"}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={styles.headBtn} accessibilityLabel="Close">
              <X size={18} color="#94A3B8" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, rowGap: 16 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Address details</Text>

              <View style={[styles.rowCard, { borderColor: "rgba(226,232,240,0.9)", backgroundColor: "rgba(248,250,252,0.7)" }]}>
                <View style={[styles.iconBox, { backgroundColor: "#FFFBEB", borderColor: "#FEF3C7" }]}>
                  <Building2 size={20} color="#D97706" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.smallLabel}>City</Text>
                  <Text numberOfLines={1} style={styles.rowValue}>
                    {selectedCity || "Auto-detected when area is selected"}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => {
                  setIsSearchSheetOpen(true);
                  setTimeout(() => searchInputRef.current?.focus(), 200);
                }}
                style={[styles.rowCard, { borderColor: "rgba(16,185,129,0.8)", borderWidth: 2, backgroundColor: "rgba(236,253,245,0.3)", justifyContent: "space-between" }]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 14, flex: 1 }}>
                  <View style={[styles.iconBox, { backgroundColor: "rgba(254,243,199,0.7)", borderColor: "#FDE68A" }]}>
                    <MapPin size={22} color="#D97706" fill="#F59E0B" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.smallLabel, { color: "#047857", fontFamily: fonts.semibold }]}>Area / Street location</Text>
                    <Text numberOfLines={1} style={[styles.rowValue, { color: "#0F172A" }]}>
                      {selectedArea || "Select an area, street"}
                    </Text>
                  </View>
                </View>
                <View style={styles.selectPill}>
                  <Text style={styles.selectPillText}>{selectedArea ? "Change" : "Select"}</Text>
                </View>
              </Pressable>

              {Boolean(selectedArea && (selectedPincode || selectedCity || selectedState)) && (
                <View style={styles.detected}>
                  <Check size={14} color="#059669" strokeWidth={3} />
                  <Text numberOfLines={1} style={styles.detectedText}>
                    {"Auto-detected: "}
                    <Text style={{ fontFamily: fonts.bold }}>{[selectedPincode && `PIN ${selectedPincode}`, selectedCity, selectedState].filter(Boolean).join(", ")}</Text>
                  </Text>
                </View>
              )}

              <TextInput style={[styles.input, { height: 48 }]} placeholder="Enter complete address* (Flat No., Building, Floor)" placeholderTextColor="#94A3B8" value={completeAddress} onChangeText={setCompleteAddress} />
              <TextInput style={[styles.input, { height: 44 }]} placeholder="Nearest Landmark (optional) / Google maps note" placeholderTextColor="#94A3B8" value={landmark} onChangeText={setLandmark} />
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Contact details</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 24 }}>
                {[
                  ["myself", "Myself"],
                  ["someone_else", "Someone else"],
                ].map(([key, label]) => (
                  <Pressable key={key} onPress={() => handleContactModeChange(key)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }} hitSlop={6}>
                    <View style={[styles.radio, contactMode === key && { borderColor: "#059669" }]}>{contactMode === key && <View style={styles.radioDot} />}</View>
                    <Text style={styles.radioLabel}>{label}</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput style={[styles.input, { height: 44 }]} placeholder="Receiver's name*" placeholderTextColor="#94A3B8" value={receiverName} onChangeText={setReceiverName} autoComplete="name" />
              <View style={{ justifyContent: "center" }}>
                <Text style={styles.plus91}>+91</Text>
                <TextInput style={[styles.input, { height: 44, paddingLeft: 48, paddingRight: 40 }]} keyboardType="phone-pad" maxLength={10} placeholder="Receiver's phone number*" placeholderTextColor="#94A3B8" value={receiverPhone} onChangeText={(t) => setReceiverPhone(t.replace(/\D/g, ""))} autoComplete="tel" />
                <View style={styles.contactIcon} pointerEvents="none">
                  <Contact size={18} color="#94A3B8" />
                </View>
              </View>
              <View>
                <Text style={[styles.smallLabel, { marginBottom: 8, color: "#64748B", fontFamily: fonts.medium }]}>Save as address (optional)</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {typeBtn("home", "Home", Home)}
                  {typeBtn("work", "Work", Briefcase)}
                  {typeBtn("other", "Other", MapPin)}
                </View>
              </View>
            </View>
          </ScrollView>

          <View style={[styles.footer, { paddingBottom: 16 + insets.bottom }]}>
            <Pressable onPress={handleSaveAddress} disabled={saving} style={[styles.saveBtn, saving && { opacity: 0.5 }]}>
              {saving && <ActivityIndicator size="small" color="#FFFFFF" />}
              <Text style={styles.saveText}>{saving ? (initialAddress ? "Updating Address..." : "Saving Address...") : initialAddress ? "Update Address & Deliver Here" : "Save Address & Deliver Here"}</Text>
            </Pressable>
          </View>

          {/* Sub-sheet: Select an area, street */}
          {isSearchSheetOpen && (
            <View style={styles.searchSheet}>
              <View style={styles.searchHead}>
                <Text style={styles.headTitle}>Select an area, street</Text>
                <Pressable onPress={() => setIsSearchSheetOpen(false)} style={styles.darkClose} accessibilityLabel="Close search">
                  <X size={16} color="#FFFFFF" />
                </Pressable>
              </View>
              <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" }}>
                <View style={{ justifyContent: "center" }}>
                  <View style={styles.searchIcon} pointerEvents="none">
                    <Search size={18} color="#059669" />
                  </View>
                  <TextInput ref={searchInputRef} style={styles.searchInput} placeholder="Search for area, street name.." placeholderTextColor="#94A3B8" value={searchQuery} onChangeText={setSearchQuery} returnKeyType="search" />
                  {!!searchQuery && (
                    <Pressable
                      onPress={() => {
                        setSearchQuery("");
                        resetPredictions();
                        searchInputRef.current?.focus();
                      }}
                      style={styles.clearBtn}
                      hitSlop={8}
                    >
                      <X size={12} color="#475569" />
                    </Pressable>
                  )}
                </View>
              </View>
              <ScrollView contentContainerStyle={{ padding: 12, rowGap: 10 }} keyboardShouldPersistTaps="handled">
                {isSearchingPlaces && placePredictions.length === 0 && (
                  <View style={{ padding: 24, alignItems: "center", gap: 8 }}>
                    <ActivityIndicator size="small" color="#059669" />
                    <Text style={styles.searchHint}>Searching locations with Google Maps...</Text>
                  </View>
                )}
                {isResolvingPlace && (
                  <View style={styles.resolving}>
                    <ActivityIndicator size="small" color="#047857" />
                    <Text style={styles.resolvingText}>Resolving location details & pincode...</Text>
                  </View>
                )}
                {placePredictions.map((item) => {
                  const dist = currentLocation?.latitude && currentLocation?.longitude ? calculateDistance(currentLocation.latitude, currentLocation.longitude, item._fallbackLocation?.lat, item._fallbackLocation?.lng) : null;
                  const title = item.structured_formatting?.main_text || item.description;
                  const subtitle = item.structured_formatting?.secondary_text || item.description;
                  return (
                    <Pressable key={item.place_id || item.description} onPress={() => handleSelectPlace(item)} style={styles.predRow}>
                      <View style={styles.pinBox}>
                        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                          <MapPin size={20} color="#F59E0B" fill="#FBBF24" />
                        </View>
                        <View style={styles.pinFoot}>
                          <Text style={styles.pinFootText}>{dist || "Location"}</Text>
                        </View>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={styles.predTitle}>
                          {title}
                        </Text>
                        <Text numberOfLines={1} style={styles.predSub}>
                          {subtitle}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
                {!isSearchingPlaces && placePredictions.length === 0 && searchQuery.trim().length >= 2 && (
                  <Text style={[styles.searchHint, { padding: 32, textAlign: "center" }]}>{placesError || `No locations found for "${searchQuery}". Try typing an area name or landmark.`}</Text>
                )}
                {!searchQuery && (
                  <View style={{ padding: 32, alignItems: "center", gap: 4 }}>
                    <Text style={[styles.searchHint, { fontFamily: fonts.bold, color: "#475569" }]}>Search for your locality</Text>
                    <Text style={[styles.searchHint, { textAlign: "center" }]}>{'Type area name, colony, landmark or pincode (e.g. "aranya nagar" or "161")'}</Text>
                  </View>
                )}
              </ScrollView>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SlideModal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "transparent" },
  sheet: { backgroundColor: "#F8F9FB", borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  head: { backgroundColor: "#FFFFFF", paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: "#F1F5F9", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headBtn: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  headTitle: { fontSize: 16, fontFamily: fonts.bold, color: "#1E293B" },
  section: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#F1F5F9", rowGap: 12 },
  sectionTitle: { fontSize: 14, fontFamily: fonts.bold, color: "#1E293B" },
  rowCard: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: 12, borderWidth: 1 },
  iconBox: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  smallLabel: { fontSize: 12, fontFamily: fonts.medium, color: "#94A3B8" },
  rowValue: { fontSize: 14, fontFamily: fonts.bold, color: "#1E293B" },
  selectPill: { backgroundColor: "#059669", borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  selectPillText: { color: "#FFFFFF", fontSize: 12, fontFamily: fonts.bold },
  detected: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#F1F5F9" },
  detectedText: { flex: 1, fontSize: 11.5, fontFamily: fonts.medium, color: "#475569" },
  input: { borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 12, paddingHorizontal: 14, fontSize: 14, fontFamily: fonts.medium, color: "#0F172A", backgroundColor: "#FFFFFF" },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  radioDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#059669" },
  radioLabel: { fontSize: 12, fontFamily: fonts.bold, color: "#334155" },
  plus91: { position: "absolute", left: 14, zIndex: 2, fontSize: 12, fontFamily: fonts.bold, color: "#64748B" },
  contactIcon: { position: "absolute", right: 14 },
  typeBtn: { flex: 1, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  typeText: { fontSize: 12, fontFamily: fonts.bold },
  footer: { backgroundColor: "#FFFFFF", paddingHorizontal: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  saveBtn: { height: 48, borderRadius: 12, backgroundColor: "#059669", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  saveText: { color: "#FFFFFF", fontSize: 14, fontFamily: fonts.bold },
  searchSheet: { ...StyleSheet.absoluteFillObject, zIndex: 50, backgroundColor: "#FFFFFF", borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: "hidden" },
  searchHead: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  darkClose: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#1E293B", alignItems: "center", justifyContent: "center" },
  searchIcon: { position: "absolute", left: 14, zIndex: 2 },
  searchInput: { height: 44, borderRadius: 16, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#E2E8F0", paddingLeft: 40, paddingRight: 36, fontSize: 14, fontFamily: fonts.semibold, color: "#1E293B" },
  clearBtn: { position: "absolute", right: 12, width: 20, height: 20, borderRadius: 10, backgroundColor: "#CBD5E1", alignItems: "center", justifyContent: "center" },
  searchHint: { fontSize: 12, fontFamily: fonts.semibold, color: "#94A3B8" },
  resolving: { padding: 16, borderRadius: 12, backgroundColor: "#ECFDF5", borderWidth: 1, borderColor: "#D1FAE5", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  resolvingText: { fontSize: 12, fontFamily: fonts.bold, color: "#047857" },
  predRow: { flexDirection: "row", alignItems: "center", gap: 14, padding: 12, borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", backgroundColor: "#FFFFFF" },
  pinBox: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#F8FAFC", overflow: "hidden" },
  pinFoot: { width: "100%", backgroundColor: "#334155", paddingVertical: 2 },
  pinFootText: { color: "#FFFFFF", fontSize: 8.5, fontFamily: fonts.bold, textAlign: "center" },
  predTitle: { fontSize: 13.5, fontFamily: fonts.bold, color: "#0F172A" },
  predSub: { fontSize: 12, fontFamily: fonts.medium, color: "#64748B", marginTop: 2 },
});
