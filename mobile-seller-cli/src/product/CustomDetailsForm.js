import { Pressable, StyleSheet, Text, View } from "react-native";
import { Plus, Trash2 } from "lucide-react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { getSpec, setSpec } from "../utils/productTemplates";
import { iconForSpec } from "../utils/specIcons";

const keyOf = (v) => String(v == null ? "" : v).trim().toLowerCase();

/**
 * Details of a product of a header whose form was built by the admin in the Form Builder
 * (port of shared/components/CustomDetailsForm.jsx). `template.customFields` = [{ label, type: text | dropdown | yesno, options, required }].
 * The answers are saved in formData.specifications (name = the field name). Below the fields the seller can add details of his own.
 */
export default function CustomDetailsForm({ template, formData, setFormData }) {
  const fields = template?.customFields || [];
  const fixed = new Set(fields.map((f) => keyOf(f.label)));
  const setValue = (name, value) => setFormData((prev) => ({ ...prev, specifications: setSpec(prev.specifications, name, value) }));

  const specs = Array.isArray(formData.specifications) ? formData.specifications : [];
  const seen = new Set();
  const extras = [];
  specs.forEach((spec, index) => {
    const k = keyOf(spec?.key);
    if (fixed.has(k) && !seen.has(k)) seen.add(k);
    else extras.push({ spec, index });
  });
  const changeExtra = (index, patch) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).map((sp, i) => (i === index ? { ...sp, ...patch } : sp)) }));
  const removeExtra = (index) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).filter((_, i) => i !== index) }));
  const addExtra = () => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }));

  return (
    <View style={{ gap: 16 }}>
      {fields.length > 0 ? (
        <View style={s.card}>
          <View>
            <Text style={s.h4}>Key details of the product</Text>
            <Text style={s.sub}>Customers read these on the product page. Fields with * are needed.</Text>
          </View>
          {fields.map((f) => {
            const Icon = iconForSpec(f.label);
            const value = getSpec(formData.specifications, f.label);
            const choices = f.type === "yesno" ? ["Yes", "No"] : f.options;
            return (
              <View key={f.label} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <Icon size={14} color={colors.primary} />
                  <Text style={s.label}>
                    {f.label}
                    {f.required ? <Text style={{ color: colors.rose600 }}> *</Text> : null}
                  </Text>
                </View>
                {f.type === "dropdown" || f.type === "yesno" ? (
                  <SelectField
                    value={value}
                    options={[{ value: "", label: f.required ? "Select" : "Not said" }, ...choices.map((c) => ({ value: c, label: c }))]}
                    onChange={(v) => setValue(f.label, v)}
                    placeholder={f.required ? "Select" : "Not said"}
                    label={f.label}
                  />
                ) : (
                  <TextField value={value} onChangeText={(t) => setValue(f.label, t)} maxLength={200} />
                )}
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={s.card}>
        <View>
          <Text style={s.h5}>More details (optional)</Text>
          <Text style={s.sub}>Want to tell more? Add your own detail, for example Warranty: 1 year.</Text>
        </View>
        {extras.map(({ spec, index }) => {
          const Icon = iconForSpec(spec.key);
          const clash = fixed.has(keyOf(spec.key));
          return (
            <View key={index} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={s.extraIcon}>
                  <Icon size={16} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField value={spec.key ?? ""} onChangeText={(t) => changeExtra(index, { key: t })} placeholder="Detail name" maxLength={60} />
                </View>
                <Pressable onPress={() => removeExtra(index)} style={s.trash} accessibilityLabel="Remove this detail" hitSlop={6}>
                  <Trash2 size={16} color={colors.slate400} />
                </Pressable>
              </View>
              <TextField value={spec.value ?? ""} onChangeText={(t) => changeExtra(index, { value: t })} placeholder="Value" maxLength={200} />
              {clash ? <Text style={s.clash}>This detail is already filled above. Please use a different name.</Text> : null}
            </View>
          );
        })}
        <Pressable onPress={addExtra} style={s.addBtn}>
          <Plus size={14} color={colors.primary} />
          <Text style={s.addText}>Add detail</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 16, gap: 16 },
  h4: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  h5: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 2 },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  extraIcon: { height: 36, width: 36, borderRadius: radius.md, backgroundColor: "#F0F9FF", alignItems: "center", justifyContent: "center" },
  trash: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  clash: { fontFamily: fonts.regular, fontSize: 11, color: colors.rose600 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(102,102,255,0.5)", backgroundColor: "rgba(102,102,255,0.05)", paddingHorizontal: 14, paddingVertical: 8 },
  addText: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.primary },
});
