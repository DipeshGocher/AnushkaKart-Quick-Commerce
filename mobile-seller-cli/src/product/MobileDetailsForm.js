import { Pressable, StyleSheet, Text, View } from "react-native";
import { Plus, Trash2 } from "lucide-react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { REFURBISHED_GRADES, TEMPLATES, getSpec, orderMobileSpecs, setSpec } from "../utils/productTemplates";
import { iconForSpec } from "../utils/specIcons";

const FIXED_KEYS = new Set(TEMPLATES.mobile.specFields.map((f) => f.key.toLowerCase()));
const GRADE_OPTIONS = [{ value: "", label: "Select the condition" }, ...REFURBISHED_GRADES.map((g) => ({ value: g.value, label: `${g.label} - ${g.hint}` }))];

/**
 * Key details of a mobile phone (display, camera, battery ...) and, for a refurbished phone, its condition
 * (port of shared/components/MobileDetailsForm.jsx). Works on formData.specifications / conditionType / refurbishedDetails.
 */
export default function MobileDetailsForm({ formData, setFormData }) {
  const refurbished = formData.conditionType === "refurbished";
  const details = formData.refurbishedDetails || {};
  const setDetail = (patch) => setFormData((prev) => ({ ...prev, refurbishedDetails: { ...(prev.refurbishedDetails || {}), ...patch } }));

  // Details the seller added by hand = every detail that is not one of the fixed boxes above.
  const specs = Array.isArray(formData.specifications) ? formData.specifications : [];
  const seenFixed = new Set();
  const extras = [];
  specs.forEach((spec, index) => {
    const k = String(spec?.key || "").trim().toLowerCase();
    if (FIXED_KEYS.has(k) && !seenFixed.has(k)) seenFixed.add(k);
    else extras.push({ spec, index });
  });
  const changeExtra = (index, patch) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).map((sp, i) => (i === index ? { ...sp, ...patch } : sp)) }));
  const removeExtra = (index) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).filter((_, i) => i !== index) }));
  const addExtra = () => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }));

  return (
    <View style={{ gap: 20 }}>
      <View style={s.card}>
        <View>
          <Text style={s.h4}>Key details of the mobile</Text>
          <Text style={s.sub}>Customers read these first. Fields with * are needed.</Text>
        </View>
        {TEMPLATES.mobile.specFields.map((f) => {
          const Icon = iconForSpec(f.key);
          return (
            <View key={f.key} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon size={14} color={colors.primary} />
                <Text style={s.label}>
                  {f.label}
                  {f.required ? <Text style={{ color: colors.rose500 }}> *</Text> : null}
                </Text>
              </View>
              <TextField
                value={getSpec(formData.specifications, f.key)}
                onChangeText={(t) => setFormData((prev) => ({ ...prev, specifications: orderMobileSpecs(setSpec(prev.specifications, f.key, t)) }))}
                placeholder={f.placeholder}
                maxLength={200}
              />
            </View>
          );
        })}

        <View style={s.extraBox}>
          <View>
            <Text style={[s.h4, { fontSize: 12 }]}>More key details (optional)</Text>
            <Text style={[s.sub, { fontSize: 11 }]}>Want to tell more? Add your own detail, for example Fingerprint sensor: Yes.</Text>
          </View>
          {extras.map(({ spec, index }, n) => {
            const Icon = iconForSpec(spec.key);
            const clash = FIXED_KEYS.has(String(spec.key || "").trim().toLowerCase());
            return (
              <View key={index} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={s.extraIcon}>
                    <Icon size={16} color={colors.primary} />
                  </View>
                  <TextField style={{ flex: 1 }} value={spec.key ?? ""} onChangeText={(t) => changeExtra(index, { key: t })} placeholder="Detail name, e.g. Fingerprint" maxLength={60} />
                  <Pressable onPress={() => removeExtra(index)} style={s.trash} accessibilityLabel="Remove this detail">
                    <Trash2 size={16} color={colors.slate400} />
                  </Pressable>
                </View>
                <TextField value={spec.value ?? ""} onChangeText={(t) => changeExtra(index, { value: t })} placeholder="Value, e.g. In-display" maxLength={200} />
                {clash ? <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.rose600 }}>This detail is already filled above. Please use a different name.</Text> : null}
                {n < extras.length - 1 ? <View style={{ height: 1, backgroundColor: colors.slate100 }} /> : null}
              </View>
            );
          })}
          <Pressable onPress={addExtra} style={s.addBtn}>
            <Plus size={14} color={colors.primary} />
            <Text style={s.addText}>Add key detail</Text>
          </Pressable>
        </View>
      </View>

      {refurbished ? (
        <View style={[s.card, { borderColor: "#FDE68A", backgroundColor: "rgba(255,251,235,0.5)" }]}>
          <View>
            <Text style={s.h4}>Refurbished mobile</Text>
            <Text style={s.sub}>Tell the customer the truth about the phone. It builds trust.</Text>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>
              Condition <Text style={{ color: colors.rose500 }}>*</Text>
            </Text>
            <SelectField value={details.grade || ""} options={GRADE_OPTIONS} onChange={(v) => setDetail({ grade: v })} placeholder="Select the condition" label="Condition" />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>
              Warranty (months) <Text style={{ color: colors.rose500 }}>*</Text>
            </Text>
            <TextField keyboardType="number-pad" value={String(details.warrantyMonths ?? "")} onChangeText={(t) => setDetail({ warrantyMonths: t.replace(/\D/g, "").slice(0, 2) })} placeholder="6" />
            <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: colors.slate500 }}>Write 0 if there is no warranty.</Text>
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>Battery health (%)</Text>
            <TextField keyboardType="number-pad" value={String(details.batteryHealth ?? "")} onChangeText={(t) => setDetail({ batteryHealth: t.replace(/\D/g, "").slice(0, 3) })} placeholder="89 (optional)" />
          </View>
          <View style={{ gap: 6 }}>
            <Text style={s.label}>IMEI number</Text>
            <TextField keyboardType="number-pad" value={details.imeiNumber ?? ""} onChangeText={(t) => setDetail({ imeiNumber: t.replace(/\D/g, "").slice(0, 15) })} placeholder="15 digits (optional)" />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 16, gap: 16 },
  h4: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, marginTop: 2 },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  extraBox: { borderTopWidth: 1, borderTopColor: colors.slate200, borderStyle: "dashed", paddingTop: 16, gap: 12 },
  extraIcon: { height: 36, width: 36, borderRadius: radius.md, backgroundColor: "#F0F9FF", alignItems: "center", justifyContent: "center" },
  trash: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(102,102,255,0.5)", backgroundColor: "rgba(102,102,255,0.05)", paddingHorizontal: 14, paddingVertical: 8 },
  addText: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.primary },
});
