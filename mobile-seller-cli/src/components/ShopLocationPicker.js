import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as Location from "../native/location";
import { MapPin, Navigation, Search } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { colors, fonts, radius } from "../theme";
import { usePlaceSearch, resolvePlace } from "../utils/placeSearch";
import { toast } from "../utils/toast";
import { Button, Sheet, TextField } from "./ui";

// "Select Shop Location" (web: shared/components/MapPicker.jsx, a Google map you tap).
// Native version without a map SDK: the seller uses the phone's GPS (while standing in the shop) or searches the
// address; the address and coordinates are read back and confirmed. Result shape is the same as the web:
// { lat, lng, radius, address, locality, pincode, city, state }.
export default function ShopLocationPicker({ visible, onClose, onConfirm, initial, radius = 5 }) {
  const [point, setPoint] = useState(null); // { lat, lng }
  const [details, setDetails] = useState(null); // { address, locality, pincode, city, state }
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [near, setNear] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setDetails(null);
    setPoint(initial && initial.lat ? { lat: Number(initial.lat), lng: Number(initial.lng) } : null);
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const { predictions, searching, error } = usePlaceSearch({ query, enabled: visible, location: near });

  const readAddress = async (lat, lng) => {
    try {
      const r = await sellerApi.reverseGeocode({ lat, lng });
      const d = r?.data?.result || r?.data || {};
      return {
        address: d.formattedAddress || d.address || "",
        locality: String(d.friendlyName || "").split(",")[0].trim(),
        pincode: d.pincode || d.postalCode || "",
        city: d.city || "",
        state: d.state || "",
      };
    } catch {
      return null;
    }
  };

  const useMyLocation = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        toast.info("Location permission is needed. You can also search your shop address.");
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      setNear({ latitude: lat, longitude: lng });
      setPoint({ lat, lng });
      setDetails(await readAddress(lat, lng));
    } catch {
      toast.info("Unable to retrieve your location. Please search the address.");
    } finally {
      setBusy(false);
    }
  };

  const pick = async (prediction) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await resolvePlace(prediction);
      if (r.lat == null || r.lng == null) {
        toast.info("Could not read this place. Try another search.");
        return;
      }
      setPoint({ lat: r.lat, lng: r.lng });
      setDetails({ address: r.formatted, locality: r.area, pincode: r.pincode, city: r.city, state: r.state });
      setQuery("");
    } catch {
      toast.info("Could not read this place. Try another search.");
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!point) {
      toast.info("Please select a location.");
      return;
    }
    onConfirm({ ...point, radius, address: details?.address || "Custom Location", ...(details || {}) });
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Select Shop Location">
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ padding: 20, paddingTop: 4, gap: 12 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <TextField style={{ flex: 1 }} icon={Search} placeholder="Search for your shop area..." value={query} onChangeText={setQuery} autoCorrect={false} />
          <Pressable onPress={useMyLocation} style={s.gps} accessibilityLabel="Use current location">
            {busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Navigation size={20} color={colors.primary} />}
          </Pressable>
        </View>

        {query.trim().length >= 2 ? (
          <View style={s.list}>
            {searching ? <Text style={s.hint}>Searching...</Text> : null}
            {!searching && !predictions.length ? <Text style={s.hint}>{error || "No place found"}</Text> : null}
            {predictions.map((p) => (
              <Pressable key={p.place_id} style={s.row} onPress={() => pick(p)}>
                <MapPin size={16} color={colors.slate400} />
                <View style={{ flex: 1 }}>
                  <Text style={s.main} numberOfLines={1}>{p.structured_formatting?.main_text || p.description}</Text>
                  <Text style={s.sub} numberOfLines={2}>{p.structured_formatting?.secondary_text || p.description}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={s.card}>
          <MapPin size={22} color={point ? colors.primary : colors.slate300} />
          <View style={{ flex: 1 }}>
            <Text style={s.main}>{point ? "Shop location selected" : "No location selected"}</Text>
            <Text style={s.sub}>
              {point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : "Stand in your shop and tap the arrow button, or search the address."}
            </Text>
            {details?.address ? <Text style={[s.sub, { marginTop: 4, color: colors.slate700 }]}>{details.address}</Text> : null}
          </View>
        </View>
        <Text style={s.hint}>The address boxes of the form are filled from this place. Please check them afterwards.</Text>
      </ScrollView>
      <View style={s.footer}>
        <Button title="Cancel" variant="soft" onPress={onClose} style={{ flex: 1 }} />
        <Button title="Confirm Location" onPress={confirm} disabled={!point || busy} style={{ flex: 1.6 }} />
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  gps: { width: 52, height: 52, borderRadius: radius.md, borderWidth: 2, borderColor: colors.slate200, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  list: { borderWidth: 1, borderColor: colors.slate200, borderRadius: radius.lg, overflow: "hidden" },
  row: { flexDirection: "row", gap: 10, padding: 12, alignItems: "center", borderBottomWidth: 1, borderBottomColor: colors.slate100 },
  main: { fontFamily: fonts.semibold, fontSize: 13, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 },
  hint: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500, padding: 10 },
  card: { flexDirection: "row", gap: 12, padding: 14, borderRadius: radius.lg, backgroundColor: colors.slate50, borderWidth: 1, borderColor: colors.slate200 },
  footer: { flexDirection: "row", gap: 10, paddingHorizontal: 20, paddingTop: 8 },
});
