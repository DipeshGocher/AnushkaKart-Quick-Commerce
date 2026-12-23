import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Plus, Trash2, X } from "lucide-react-native";
import { Image } from "../components/Img";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { pickImages } from "../utils/pickImages";
import { toast } from "../utils/toast";
import { MAX_PACK_PHOTOS, PACK_UNITS, newPackPhotoId, packPhotosOf, packSizeLabel, parsePackSize } from "../utils/productTemplates";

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
  photos: [],
});
const keyOfRow = (v, i) => v.id || v.sku || `i${i}`;

/**
 * Grocery pack sizes as plain cards - one card = one pack size (250 g, 500 g, 1 kg ...): size (number + unit),
 * actual price (MRP), selling price, stock. Port of shared/components/GroceryVariantRows.jsx.
 * The only option is "Quantity"; its values are worked out from the cards. Every pack has its own photos (select many at
 * once); tick one photo of all packs for the front. Photos live in variant.photos = [{ id, file?, url?, preview }].
 * Controlled: variants in, onChange({ variantOptions, variants }) out; frontId / onFrontChange(id) for the front photo.
 */
export default function GroceryVariantRows({ variants, onChange, frontId = null, onFrontChange, priceLabel = "Actual price (MRP)", saleLabel = "Selling price" }) {
  const [edit, setEdit] = useState({}); // row key -> { amount, unit } while typing ("1." is not a size yet)
  const allPhotos = variants.flatMap((v) => packPhotosOf(v));
  const shownFront = allPhotos.some((p) => p.id === frontId) ? frontId : allPhotos[0]?.id || null;

  const addPhotos = async (i) => {
    const have = packPhotosOf(variants[i]);
    const room = MAX_PACK_PHOTOS - have.length;
    if (room <= 0) return toast.error(`Maximum ${MAX_PACK_PHOTOS} photos for one pack.`);
    let picked = [];
    try {
      picked = await pickImages({ limit: room });
    } catch {
      toast.error("Could not open the gallery. Please try again.");
      return;
    }
    if (picked.tooBig?.length) toast.error("A photo is bigger than 10 MB and was skipped.");
    if (!picked.length) return;
    const fresh = picked.map((file) => ({ id: newPackPhotoId(), file, preview: file.uri }));
    patchRow(i, { photos: [...have, ...fresh] });
    if (!allPhotos.length && onFrontChange) onFrontChange(fresh[0].id);
  };
  const removePhoto = (i, id) => {
    patchRow(i, { photos: packPhotosOf(variants[i]).filter((p) => p.id !== id) });
    if (id === frontId && onFrontChange) onFrontChange(null);
  };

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
  const removeRow = (i) => {
    if (packPhotosOf(variants[i]).some((p) => p.id === frontId) && onFrontChange) onFrontChange(null);
    commit(variants.filter((_, idx) => idx !== i));
  };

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

            <View style={s.photoBox}>
              <Text style={s.photoTitle}>Photos of this pack</Text>
              <Text style={s.sub}>Select many photos at once (up to {MAX_PACK_PHOTOS}). Tick the photo to show on the front (home screen and product list). Customers see these photos when they choose this pack.</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {packPhotosOf(v).map((p) => {
                  const isFront = p.id === shownFront;
                  return (
                    <View key={p.id} style={[s.thumb, isFront && s.thumbMain]}>
                      <Image source={{ uri: p.preview }} style={{ height: "100%", width: "100%" }} contentFit="contain" />
                      <Pressable onPress={() => removePhoto(i, p.id)} style={s.thumbX} accessibilityLabel="Remove photo" hitSlop={6}>
                        <X size={12} color={colors.white} />
                      </Pressable>
                      {isFront ? (
                        <View pointerEvents="none" style={s.frontOn}>
                          <Text style={s.frontOnText}>✓ Front</Text>
                        </View>
                      ) : (
                        <Pressable onPress={() => onFrontChange && onFrontChange(p.id)} style={s.frontOff} accessibilityLabel="Show this photo on the front" hitSlop={6} />
                      )}
                    </View>
                  );
                })}
                {packPhotosOf(v).length < MAX_PACK_PHOTOS ? (
                  <Pressable onPress={() => addPhotos(i)} style={s.addThumb} accessibilityLabel="Add photos">
                    <Plus size={22} color={colors.slate400} />
                    <Text style={s.addThumbText}>Add photos</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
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
  photoBox: { gap: 8, borderTopWidth: 1, borderTopColor: colors.slate200, borderStyle: "dashed", paddingTop: 12 },
  photoTitle: { fontFamily: fonts.black, fontSize: 12, color: colors.slate900 },
  thumb: { height: 84, width: 84, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white },
  thumbMain: { borderColor: colors.emerald500, borderWidth: 2 },
  thumbX: { position: "absolute", right: 3, top: 3, height: 20, width: 20, borderRadius: 10, backgroundColor: colors.rose500, alignItems: "center", justifyContent: "center" },
  frontOn: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#059669", paddingVertical: 2 },
  frontOnText: { textAlign: "center", fontFamily: fonts.black, fontSize: 9, color: colors.white, textTransform: "uppercase" },
  frontOff: { position: "absolute", left: 4, bottom: 4, height: 22, width: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.slate300, backgroundColor: "rgba(255,255,255,0.9)" },
  addThumb: { height: 84, width: 84, borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate300, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center", gap: 2 },
  addThumbText: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 },
  label: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  off: { fontFamily: fonts.bold, fontSize: 11, color: "#059669" },
  addBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(102,102,255,0.4)", backgroundColor: "rgba(102,102,255,0.05)", borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 14 },
  addText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
});
