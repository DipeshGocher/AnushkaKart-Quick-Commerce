import { StyleSheet, Text, View } from "react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { TEMPLATES, getSpec, setSpec } from "../utils/productTemplates";

/**
 * Small key details of a grocery product (type, pack of, veg / non-veg, organic, perishable, ingredients).
 * All optional; they show as "Product highlights" on the product page. Port of shared/components/GroceryDetailsForm.jsx.
 * Works on formData.specifications (other details of the product are left as they are).
 */
export default function GroceryDetailsForm({ formData, setFormData }) {
  const set = (key, value) => setFormData((prev) => ({ ...prev, specifications: setSpec(prev.specifications, key, value) }));
  return (
    <View style={s.card}>
      <View>
        <Text style={s.h4}>Product highlights</Text>
        <Text style={s.sub}>Optional. Customers read these on the product page.</Text>
      </View>
      {TEMPLATES.grocery.specFields.map((f) => (
        <View key={f.key} style={{ gap: 6 }}>
          <Text style={s.label}>{f.label}</Text>
          {f.kind === "choice" ? (
            <SelectField
              value={getSpec(formData.specifications, f.key)}
              options={[{ value: "", label: "Not said" }, ...f.choices.map((c) => ({ value: c, label: c }))]}
              onChange={(v) => set(f.key, v)}
              placeholder="Not said"
              label={f.label}
            />
          ) : (
            <TextField value={getSpec(formData.specifications, f.key)} onChangeText={(t) => set(f.key, t)} placeholder={f.placeholder} maxLength={200} />
          )}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 16, gap: 16 },
  h4: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 2 },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
});
