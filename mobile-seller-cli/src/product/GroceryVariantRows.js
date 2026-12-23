import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Plus, Trash2 } from "lucide-react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { PACK_UNITS, packSizeLabel, parsePackSize } from "../utils/productTemplates";

const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const AXIS = "Quantity";
const decimal = (t) => t.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");

let rowCounter = 0;
const newRow = () => ({
  id: `g${Date.now().toString(36)}${(rowCounter += 1)}`,
  name: "",
  options: { [AXIS]: "" },
  price: "",
  salePrice: "",
  stock: "",
  sku: "",
  images: [],
});
const keyOfRow = (v, i) => v.id || v.sku || `i${i}`;

/**
 * Grocery pack sizes as plain cards - one card = one pack size (250 g, 500 g, 1 kg ...): size (number + unit),
 * actual price (MRP), selling price, stock. Port of shared/components/GroceryVariantRows.jsx.
 * The only option is "Quantity"; its values are worked out from the cards. The photos are the product's own photos.
 * Controlled: variants in, onChange({ variantOptions, variants }) out.
 */
export default function GroceryVariantRows({ variants, onChange, priceLabel = "Actual price (MRP)", saleLabel = "Selling price" }) {
  const [edit, setEdit] = useState({}); // row key -> { amount, unit } while typing ("1." is not a size yet)

  const partsOf = (v, i) => edit[keyOfRow(v, i)] || parsePackSize(v.options?.[AXIS]) || { amount: "", unit: "g" };

  const commit = (rows) => {
    const values = [];
    const seen = new Set();
    for (const r of rows) {
      const val = clean(r.options?.[AXIS]);
      if (val && !seen.has(val.toLowerCase())) {
        seen.add(val.toLowerCase());
        values.push(val);
      }
    }
    onChange({ variantOptions: [{ name: AXIS, values, hasImages: false }], variants: rows });
  };

  const patchRow = (i, patch) => commit(variants.map((v, idx) => (idx === i ? { ...v, ...patch } : v)));

  const setParts = (i, next) => {
    const v = variants[i];
    setEdit((e) => ({ ...e, [keyOfRow(v, i)]: next }));
    const label = packSizeLabel(next.amount, next.unit);
    patchRow(i, { name: label, options: { ...(v.options || {}), [AXIS]: label } });
  };

  const addRow = () => commit([...variants, newRow()]);
  const removeRow = (i) => commit(variants.filter((_, idx) => idx !== i));

  // a new product starts with one empty card
  useEffect(() => {
    if (!variants.length) commit([newRow()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variants.length]);

  return (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <Text style={s.h4}>Pack sizes</Text>
        <Text style={s.sub}>Fill one card for each pack you sell (for example 500 g and 1 kg). Every pack has its own price and stock. For another size, press Add another pack size.</Text>
      </View>

      {variants.map((v, i) => {
        const parts = partsOf(v, i);
        const mrp = Number(v.price);
        const sell = Number(v.salePrice);
        const off = mrp > 0 && sell > 0 && sell < mrp ? Math.round(((mrp - sell) / mrp) * 100) : 0;
        const title = packSizeLabel(parts.amount, parts.unit) || `Pack ${i + 1}`;
        return (
          <View key={keyOfRow(v, i)} style={s.card}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={s.cardTitle}>{title}</Text>
              {variants.length > 1 ? (
                <Pressable onPress={() => removeRow(i)} style={s.removeBtn} accessibilityLabel="Remove this pack size" hitSlop={6}>
                  <Trash2 size={18} color={colors.slate400} />
                </Pressable>
              ) : null}
            </View>

            <View style={{ gap: 6 }}>
              <Text style={s.label}>
                Pack size <Text style={{ color: colors.rose500 }}>*</Text>
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <TextField keyboardType="decimal-pad" value={String(parts.amount ?? "")} onChangeText={(t) => setParts(i, { ...parts, amount: decimal(t) })} placeholder="500" />
                </View>
                <View style={{ width: 110 }}>
                  <SelectField value={parts.unit} options={PACK_UNITS} onChange={(u) => setParts(i, { ...parts, unit: u })} label="Unit" />
                </View>
              </View>
            </View>

            <View style={{ flexDirection: "row", gap: 8 }}>
              {[
                ["price", priceLabel, true],
                ["salePrice", saleLabel, true],
                ["stock", "Stock", false],
              ].map(([k, label, dec]) => (
                <View key={k} style={{ flex: 1, minWidth: 0, gap: 6 }}>
                  <Text style={[s.label, { minHeight: 34 }]} numberOfLines={2}>
                    {label} <Text style={{ color: colors.rose500 }}>*</Text>
                  </Text>
                  <TextField
                    keyboardType={dec ? "decimal-pad" : "number-pad"}
                    value={String(v[k] ?? "")}
                    onChangeText={(t) => patchRow(i, { [k]: dec ? decimal(t) : t.replace(/[^0-9]/g, "") })}
                    inputStyle={{ paddingHorizontal: 10 }}
                  />
                </View>
              ))}
            </View>
            {off > 0 ? <Text style={s.off}>{off}% off</Text> : null}
          </View>
        );
      })}

      <Pressable onPress={addRow} style={s.addBtn}>
        <Plus size={14} color={colors.primary} />
        <Text style={s.addText}>Add another pack size</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  h4: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 },
  card: { gap: 14, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 14 },
  cardTitle: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  removeBtn: { padding: 6 },
  label: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  off: { fontFamily: fonts.bold, fontSize: 11, color: "#059669" },
  addBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(102,102,255,0.4)", backgroundColor: "rgba(102,102,255,0.05)", borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 14 },
  addText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
});
