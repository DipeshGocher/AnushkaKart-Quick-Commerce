import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";

const OTHER = "__other__";

/**
 * Brand choice of the product form (port of shared/components/BrandPicker.jsx): a list of the brands the admin
 * made for this header category. A mobile MUST use one of them. Other products may choose "Other brand" and type a name.
 *
 *   brands    : [{ _id, name, logo, storeName }]
 *   brandId   : the chosen brand's id ("" = none)
 *   brandText : the typed brand (only when no listed brand is used)
 *   onChange  : ({ brandId, brand }) => void
 */
export default function BrandPicker({ brands = [], brandId = "", brandText = "", onChange, mustPickFromList = false, loading = false }) {
  const [otherOpen, setOtherOpen] = useState(false);
  const otherSelected = !brandId && (otherOpen || Boolean(brandText));

  if (loading) return <Text style={s.loading}>Loading brands…</Text>;

  if (brands.length === 0) {
    if (mustPickFromList) {
      return <Text style={s.warn}>No brand is added for this category yet. Please ask the admin to add your brand in “Brands”, then come back.</Text>;
    }
    return <TextField value={brandText} onChangeText={(t) => onChange({ brandId: "", brand: t })} placeholder="Brand name (optional), e.g. Amul" maxLength={100} />;
  }

  const chosen = brands.find((b) => String(b._id) === String(brandId));
  const value = chosen ? String(chosen._id) : otherSelected ? OTHER : "";

  const choose = (next) => {
    if (next === OTHER) {
      setOtherOpen(true);
      onChange({ brandId: "", brand: brandText });
      return;
    }
    setOtherOpen(false);
    const hit = brands.find((b) => String(b._id) === next);
    onChange(hit ? { brandId: hit._id, brand: hit.name } : { brandId: "", brand: "" });
  };

  const options = [
    { value: "", label: mustPickFromList ? "Select the brand" : "Select brand (optional)" },
    ...brands.map((b) => ({ value: String(b._id), label: b.name })),
    ...(mustPickFromList ? [] : [{ value: OTHER, label: "Other brand (type the name)" }]),
  ];

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {chosen?.logo ? (
          <View style={s.logo}>
            <Image source={{ uri: chosen.logo }} style={{ height: "100%", width: "100%" }} contentFit="contain" />
          </View>
        ) : null}
        <SelectField style={{ flex: 1 }} value={value} options={options} onChange={choose} placeholder="Select the brand" label="Brand" />
      </View>
      {otherSelected && !mustPickFromList ? (
        <TextField value={brandText} onChangeText={(t) => onChange({ brandId: "", brand: t })} placeholder="Type the brand name (optional)" maxLength={100} />
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  loading: { fontFamily: fonts.medium, fontSize: 14, color: colors.slate500 },
  warn: { fontFamily: fonts.semibold, fontSize: 14, color: "#92400E", backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FDE68A", borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 12, lineHeight: 20 },
  logo: { height: 44, width: 56, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 4 },
});
