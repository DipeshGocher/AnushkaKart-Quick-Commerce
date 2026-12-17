import { useEffect, useRef, useState } from "react";
import { Modal, View, Text, TextInput, Pressable, ScrollView, ActivityIndicator, KeyboardAvoidingView, StyleSheet } from "react-native";
import { X, Search, MapPin, Plus, Home, ChevronRight } from "lucide-react-native";
import { useLocation } from "./LocationContext";
import { customerApi } from "../api/customerApi";
import { getCachedGeocode, setCachedGeocode } from "../utils/geocodeCache";
import { usePlaceSearch, resolvePlace } from "./placeSearch";
import AddAddressModal from "./AddAddressModal";
import { fonts } from "../theme";

const MIN_QUERY_LENGTH = 4;

// Native port of customer/components/shared/LocationDrawer.jsx: "Select delivery location" bottom sheet.
export default function LocationDrawer({ isOpen, onClose }) {
  const [isAddAddressModalOpen, setIsAddAddressModalOpen] = useState(false);
  const { currentLocation, savedAddresses, updateLocation, refreshLocation, isFetchingLocation, locationError } = useLocation();
  const [searchQuery, setSearchQuery] = useState("");
  const addressSelectionRef = useRef(0);

  const { predictions: placePredictions, searching: isSearchingPlaces, error: placesError, reset } = usePlaceSearch({
    query: searchQuery,
    enabled: isOpen,
    minLength: MIN_QUERY_LENGTH,
    debounceMs: 450,
    location: currentLocation,
    geocodeOnly: true,
    max: 5,
  });

  // Close the drawer when the location was fetched successfully
  const prevFetching = useRef(isFetchingLocation);
  useEffect(() => {
    if (prevFetching.current && !isFetchingLocation && !locationError) onClose();
    prevFetching.current = isFetchingLocation;
  }, [isFetchingLocation, locationError, onClose]);

  useEffect(() => {
    if (isOpen) return;
    setSearchQuery("");
    reset();
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSelectCurrentLocation = () => {
    if (isFetchingLocation) return;
    refreshLocation(); // drawer stays open so the user sees "Detecting..."
  };

  const handleSelectAddress = (address) => {
    const selectionId = ++addressSelectionRef.current;
    const hasCoords = address?.location && typeof address.location.lat === "number" && typeof address.location.lng === "number" && Number.isFinite(address.location.lat) && Number.isFinite(address.location.lng);

    let resolvedCity = address.city;
    let resolvedState = address.state;
    const resolvedPincode = address.pincode || (String(address.address || "").match(/\b\d{6}\b/) || [""])[0];
    if (!resolvedCity && address.address) {
      const lower = address.address.toLowerCase();
      if (lower.includes("mauranipur") || lower.includes("jhansi")) {
        resolvedCity = "Jhansi";
        if (!resolvedState) resolvedState = "Uttar Pradesh";
      } else if (lower.includes("indore")) {
        resolvedCity = "Indore";
        if (!resolvedState) resolvedState = "Madhya Pradesh";
      } else {
        const parts = address.address.split(",").map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) resolvedCity = parts[parts.length - 2];
      }
    }

    const build = (coords) => ({
      name: address.address,
      address: address.address,
      formattedAddress: address.address,
      fullAddress: address.address,
      time: "20-35 mins",
      city: address.city || resolvedCity || "",
      state: address.state || resolvedState || "",
      pincode: resolvedPincode,
      addressId: address.id || address._id,
      receiverName: address.name,
      phone: address.phone,
      type: address.label || address.type || "Home",
      landmark: address.landmark || "",
      latitude: coords?.lat ?? null,
      longitude: coords?.lng ?? null,
      location: coords ? { lat: coords.lat, lng: coords.lng } : null,
    });

    if (hasCoords) {
      updateLocation(build({ lat: address.location.lat, lng: address.location.lng }), { persist: true, updateSavedHome: false });
      onClose();
      return;
    }
    // Older saved addresses may not have coordinates: use the server geocoder
    const addrText = address?.address || "";
    const cacheKey = `addr:${addrText}`;
    const cached = getCachedGeocode(cacheKey);
    if (cached?.location?.lat && cached?.location?.lng) {
      updateLocation(build(cached.location), { persist: true, updateSavedHome: false });
      onClose();
      return;
    }
    updateLocation(build(null), { persist: true, updateSavedHome: false });
    onClose();
    customerApi
      .geocodeAddress(addrText)
      .then((resp) => {
        const loc = resp.data?.result?.location;
        if (loc && typeof loc.lat === "number" && typeof loc.lng === "number") {
          setCachedGeocode(cacheKey, { location: { lat: loc.lat, lng: loc.lng } });
          if (selectionId === addressSelectionRef.current) updateLocation(build({ lat: loc.lat, lng: loc.lng }), { persist: true, updateSavedHome: false });
        }
      })
      .catch(() => {});
  };

  const handleSelectPlace = async (prediction) => {
    try {
      const r = await resolvePlace(prediction);
      if (r.lat == null || r.lng == null) return;
      const placeAddress = r.formatted || prediction.description;
      updateLocation(
        {
          name: placeAddress,
          address: placeAddress,
          formattedAddress: placeAddress,
          fullAddress: placeAddress,
          time: "20-35 mins",
          city: r.city || currentLocation.city,
          state: r.state || currentLocation.state,
          pincode: r.pincode || currentLocation.pincode,
          latitude: r.lat,
          longitude: r.lng,
          location: { lat: r.lat, lng: r.lng },
        },
        { persist: true, updateSavedHome: false },
      );
      setSearchQuery("");
      reset();
      onClose();
    } catch {
      // the list stays so the customer can try another suggestion
    }
  };

  const isSelectedAddr = (addr, idx) => {
    if (currentLocation?.addressId) return addr.id === currentLocation.addressId;
    if (currentLocation?.name && addr.address) {
      const cn = currentLocation.name.trim().toLowerCase();
      const an = addr.address.trim().toLowerCase();
      if (an === cn || cn.includes(an) || an.includes(cn)) return true;
    }
    const hasAnyMatch = savedAddresses.some((a) => {
      if (!a.address || !currentLocation?.name) return false;
      const an2 = a.address.trim().toLowerCase();
      const cn2 = currentLocation.name.trim().toLowerCase();
      return an2 === cn2 || cn2.includes(an2) || an2.includes(cn2);
    });
    return !hasAnyMatch && idx === 0;
  };

  return (
    <>
      <Modal visible={isOpen} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
        <KeyboardAvoidingView behavior="padding" style={styles.overlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View style={styles.sheet}>
            <View style={styles.head}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={styles.title}>Select delivery location</Text>
                <Pressable onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close">
                  <X size={20} color="#1A1A1A" />
                </Pressable>
              </View>
              <View style={{ justifyContent: "center", marginTop: 16 }}>
                <View style={styles.searchIcon} pointerEvents="none">
                  <Search size={20} color="rgba(26,26,26,0.4)" />
                </View>
                <TextInput style={styles.searchInput} placeholder="Search for area, street name.." placeholderTextColor="rgba(26,26,26,0.4)" value={searchQuery} onChangeText={setSearchQuery} />
              </View>
              <Text style={styles.minHint}>Type at least 4 characters</Text>
            </View>

            <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, rowGap: 12 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {searchQuery.trim().length >= MIN_QUERY_LENGTH && (
                <View style={styles.predBox}>
                  {isSearchingPlaces && placePredictions.length === 0 && <Text style={styles.predInfo}>Searching with Google...</Text>}
                  {placePredictions.map((p) => (
                    <Pressable key={p.place_id} onPress={() => handleSelectPlace(p)} style={styles.predRow}>
                      <MapPin size={16} color="#6666FF" style={{ marginTop: 2 }} />
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={styles.predMain}>
                          {p.structured_formatting?.main_text || p.description}
                        </Text>
                        <Text numberOfLines={1} style={styles.predSub}>
                          {p.structured_formatting?.secondary_text || p.description}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                  {!isSearchingPlaces && placePredictions.length === 0 && !placesError && <Text style={styles.predInfo}>No locations found</Text>}
                  {!!placesError && <Text style={[styles.predInfo, { color: "#B45309", backgroundColor: "#FFFBEB" }]}>{placesError}</Text>}
                </View>
              )}

              {/* Current location */}
              <Pressable onPress={handleSelectCurrentLocation} style={styles.optionRow}>
                <View style={styles.optionIcon}>{isFetchingLocation ? <ActivityIndicator size="small" color="#6666FF" /> : <MapPin size={24} color="#6666FF" />}</View>
                <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={styles.optionPrimary}>{isFetchingLocation ? "Detecting..." : "Use current location"}</Text>
                  <Text numberOfLines={1} style={styles.optionSub}>{`(${currentLocation.name})`}</Text>
                </View>
                <ChevronRight size={16} color="#CBD5E1" />
              </Pressable>
              {!!locationError && !isFetchingLocation && <Text style={styles.locErr}>{locationError}</Text>}

              {/* Add address */}
              <Pressable
                onPress={() => {
                  onClose();
                  setIsAddAddressModalOpen(true);
                }}
                style={styles.optionRow}
              >
                <View style={styles.optionIcon}>
                  <Plus size={24} color="#6666FF" />
                </View>
                <Text style={[styles.optionPrimary, { flex: 1, fontSize: 15 }]}>Add new address</Text>
                <ChevronRight size={20} color="#CBD5E1" />
              </Pressable>

              {/* Saved addresses */}
              <View style={{ marginTop: 16, paddingHorizontal: 8 }}>
                <Text style={styles.savedTitle}>YOUR SAVED ADDRESSES</Text>
                <View style={{ rowGap: 16 }}>
                  {savedAddresses.map((addr, idx) => {
                    const selected = isSelectedAddr(addr, idx);
                    return (
                      <Pressable key={addr.id} onPress={() => handleSelectAddress(addr)} style={styles.addrCard}>
                        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 16 }}>
                          <View style={styles.addrIcon}>{addr.label === "Home" ? <Home size={26} color="#EAB308" fill="#EAB308" /> : <MapPin size={26} color="#EAB308" fill="#EAB308" />}</View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 }}>
                              <Text style={styles.addrLabel}>{addr.label}</Text>
                              {selected && (
                                <View style={styles.defaultPill}>
                                  <Text style={styles.defaultPillText}>DEFAULT</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.addrText}>{addr.address}</Text>
                            <Text style={styles.addrPhone}>{`Phone number: ${addr.phone}`}</Text>
                          </View>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <AddAddressModal
        isOpen={isAddAddressModalOpen}
        onClose={() => setIsAddAddressModalOpen(false)}
        onAddressSaved={() => {
          setIsAddAddressModalOpen(false);
          onClose();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" },
  sheet: { maxHeight: "90%", backgroundColor: "#F3F4F6", borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: "hidden" },
  head: { backgroundColor: "#F3F4F6", paddingHorizontal: 24, paddingTop: 24, paddingBottom: 16 },
  title: { fontSize: 20, fontFamily: fonts.extrabold, color: "#1A1A1A" },
  closeBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(0,0,0,0.05)", alignItems: "center", justifyContent: "center" },
  searchIcon: { position: "absolute", left: 16, zIndex: 2 },
  searchInput: { backgroundColor: "#FFFFFF", borderRadius: 16, paddingVertical: 14, paddingLeft: 48, paddingRight: 16, fontSize: 14, fontFamily: fonts.semibold, color: "#1A1A1A", elevation: 1 },
  minHint: { fontSize: 11, fontFamily: fonts.semibold, color: "#94A3B8", paddingHorizontal: 4, marginTop: 8 },
  predBox: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", overflow: "hidden" },
  predInfo: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, fontFamily: fonts.semibold, color: "#64748B" },
  predRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  predMain: { fontSize: 13, fontFamily: fonts.bold, color: "#1E293B" },
  predSub: { fontSize: 12, fontFamily: fonts.regular, color: "#64748B" },
  optionRow: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: "#FFFFFF", padding: 12, borderRadius: 16, elevation: 1 },
  optionIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  optionPrimary: { fontSize: 14, fontFamily: fonts.bold, color: "#6666FF" },
  optionSub: { flex: 1, fontSize: 12, fontFamily: fonts.medium, color: "#94A3B8", opacity: 0.6 },
  locErr: { fontSize: 12, fontFamily: fonts.semibold, color: "#B45309", paddingHorizontal: 8 },
  savedTitle: { fontSize: 13, fontFamily: fonts.bold, color: "#64748B", letterSpacing: 1, marginBottom: 16 },
  addrCard: { backgroundColor: "#FFFFFF", padding: 12, borderRadius: 24, borderWidth: 1, borderColor: "#F1F5F9", elevation: 1 },
  addrIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: "#F8FAFC", alignItems: "center", justifyContent: "center" },
  addrLabel: { fontSize: 18, fontFamily: fonts.bold, color: "#1A1A1A" },
  defaultPill: { backgroundColor: "#ECFDF5", borderRadius: 999, borderWidth: 1, borderColor: "#A7F3D0", paddingHorizontal: 8, paddingVertical: 2 },
  defaultPillText: { fontSize: 10, fontFamily: fonts.bold, color: "#047857", letterSpacing: -0.2 },
  addrText: { fontSize: 13, fontFamily: fonts.medium, color: "#64748B", lineHeight: 20, marginBottom: 12 },
  addrPhone: { fontSize: 12, fontFamily: fonts.bold, color: "#94A3B8" },
});
