import { Pressable, StyleSheet, Text, View } from "react-native";
import { Calendar, FileBadge, Globe, Plus, Trash2 } from "lucide-react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { GROCERY_FIXED_KEYS, TEMPLATES, getSpec, setSpec } from "../utils/productTemplates";
import { iconForSpec } from "../utils/specIcons";

function Label({ icon: Icon, children }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Icon size={14} color={colors.primary} />
      <Text style={s.label}>{children}</Text>
    </View>
  );
}

/**
 * Key details of a grocery product (port of shared/components/GroceryDetailsForm.jsx). They show in "More Details" on the
 * product page, each with a picture chosen from its name. All optional; below them the seller can add details of their own.
 * Works on formData.specifications, formData.shelfLife, formData.countryOfOrigin and formData.fssaiLicense.
 */
export default function GroceryDetailsForm({ formData, setFormData }) {
  const setSpecValue = (key, value) => setFormData((prev) => ({ ...prev, specifications: setSpec(prev.specifications, key, value) }));
  const setPlain = (key, value) => setFormData((prev) => ({ ...prev, [key]: value }));

  const specs = Array.isArray(formData.specifications) ? formData.specifications : [];
  const seenFixed = new Set();
  const extras = [];
  specs.forEach((spec, index) => {
    const k = String(spec?.key || "").trim().toLowerCase();
    if (GROCERY_FIXED_KEYS.has(k) && !seenFixed.has(k)) seenFixed.add(k);
    else extras.push({ spec, index });
  });
  const changeExtra = (index, patch) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).map((sp, i) => (i === index ? { ...sp, ...patch } : sp)) }));
  const removeExtra = (index) => setFormData((prev) => ({ ...prev, specifications: (prev.specifications || []).filter((_, i) => i !== index) }));
  const addExtra = () => setFormData((prev) => ({ ...prev, specifications: [...(prev.specifications || []), { key: "", value: "" }] }));

  const shelfOptions = TEMPLATES.grocery.shelfLifeOptions;
  const shelf = String(formData.shelfLife || "");
  const shelfList = [{ value: "", label: "Not said" }, ...(shelf && !shelfOptions.includes(shelf) ? [{ value: shelf, label: shelf }] : []), ...shelfOptions.map((o) => ({ value: o, label: o }))];

  return (
    <View style={s.card}>
      <View>
        <Text style={s.h4}>Key details of the product</Text>
        <Text style={s.sub}>Customers read these on the product page. All are optional, fill what you know.</Text>
      </View>

      {TEMPLATES.grocery.specFields.map((f) => (
        <View key={f.key} style={{ gap: 6 }}>
          <Label icon={iconForSpec(f.key)}>{f.label}</Label>
          {f.kind === "choice" ? (
            <SelectField
              value={getSpec(formData.specifications, f.key)}
              options={[{ value: "", label: "Not said" }, ...f.choices.map((c) => ({ value: c, label: c }))]}
              onChange={(v) => setSpecValue(f.key, v)}
              placeholder="Not said"
              label={f.label}
            />
          ) : (
            <TextField value={getSpec(formData.specifications, f.key)} onChangeText={(t) => setSpecValue(f.key, t)} placeholder={f.placeholder} maxLength={200} />
          )}
        </View>
      ))}

      <View style={{ gap: 6 }}>
        <Label icon={Calendar}>Shelf life (how long it stays good)</Label>
        <SelectField value={shelf} options={shelfList} onChange={(v) => setPlain("shelfLife", v)} placeholder="Not said" label="Shelf life" />
      </View>
      <View style={{ gap: 6 }}>
        <Label icon={Globe}>Country of origin</Label>
        <TextField value={formData.countryOfOrigin || ""} onChangeText={(t) => setPlain("countryOfOrigin", t)} placeholder="e.g. India" maxLength={60} />
      </View>
      <View style={{ gap: 6 }}>
        <Label icon={FileBadge}>FSSAI license number</Label>
        <TextField value={formData.fssaiLicense || ""} onChangeText={(t) => setPlain("fssaiLicense", t)} placeholder="14 digit number, e.g. 10012345678901" maxLength={30} autoCapitalize="none" />
      </View>

      <View style={s.extraBox}>
        <View>
          <Text style={s.h5}>More details (optional)</Text>
          <Text style={s.sub}>Want to tell more? Add your own detail, for example Flavour: Masala.</Text>
        </View>
        {extras.map(({ spec, index }, n) => {
          const Icon = iconForSpec(spec.key);
          const clash = GROCERY_FIXED_KEYS.has(String(spec.key || "").trim().toLowerCase());
          return (
            <View key={index} style={{ gap: 6 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={s.extraIcon}>
                  <Icon size={16} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <TextField value={spec.key ?? ""} onChangeText={(t) => changeExtra(index, { key: t })} placeholder="Detail name, e.g. Flavour" maxLength={60} />
                </View>
                <Pressable onPress={() => removeExtra(index)} style={s.trash} accessibilityLabel="Remove this detail" hitSlop={6}>
                  <Trash2 size={16} color={colors.slate400} />
                </Pressable>
              </View>
              <TextField value={spec.value ?? ""} onChangeText={(t) => changeExtra(index, { value: t })} placeholder="Value, e.g. Masala" maxLength={200} />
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
  extraBox: { borderTopWidth: 1, borderTopColor: colors.slate200, borderStyle: "dashed", paddingTop: 16, gap: 12 },
  extraIcon: { height: 36, width: 36, borderRadius: radius.md, backgroundColor: "#F0F9FF", alignItems: "center", justifyContent: "center" },
  trash: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  clash: { fontFamily: fonts.regular, fontSize: 11, color: colors.rose600 },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderRadius: radius.lg, borderWidth: 1, borderStyle: "dashed", borderColor: "rgba(102,102,255,0.5)", backgroundColor: "rgba(102,102,255,0.05)", paddingHorizontal: 14, paddingVertical: 8 },
  addText: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.primary },
});
