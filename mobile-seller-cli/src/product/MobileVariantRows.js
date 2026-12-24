import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { Plus, X } from "lucide-react-native";
import { SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { pickImages } from "../utils/pickImages";
import { toast } from "../utils/toast";
import { OPTION_PRESETS, resolveFrontPhoto, variantLabel } from "../utils/variantMatrix";

const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const keyOf = (v) => clean(v).toLowerCase();

const MAX_PHOTOS = 5;
const NICE_LABEL = { ram: "RAM", storage: "Storage (ROM)", color: "Color" };
const OTHER = "__other__";

let rowCounter = 0;
const newRow = (axes) => ({
  id: `m${Date.now().toString(36)}${(rowCounter += 1)}`,
  name: "",
  options: Object.fromEntries((axes || []).map((a) => [a.name, ""])),
  price: "",
  salePrice: "",
  stock: "",
  sku: "",
  images: [],
});

// The tick on a photo: "show THIS photo on the front (home screen / product list)". One for the whole product.
function FrontTick({ selected, onPick }) {
  if (selected) {
    return (
      <View pointerEvents="none" style={s.frontOn}>
        <Text style={s.frontOnText}>✓ Front</Text>
      </View>
    );
  }
  return (
    <Pressable onPress={onPick} style={s.frontOff} accessibilityLabel="Show this photo on the front" hitSlop={6}>
      <Text style={s.frontOffText}>✓</Text>
    </Pressable>
  );
}

/**
 * Mobile variants as plain cards - one card = one variant: RAM, Storage, Color (lists), actual price,
 * selling price, stock, and the photos of that colour (port of shared/components/MobileVariantRows.jsx).
 * The option lists and the colour photo groups are worked out from the cards - the seller never sees them.
 * Controlled: axes + variants in, onChange({ variantOptions, variants }) out.
 * groupFiles = { [colour]: [{ uri, name, type }] } are the NEW photos still to upload.
 */
export default function MobileVariantRows({ axes, variants, onChange, groupFiles = {}, setGroupFiles, mainImage = "", mainPhoto = null, onFrontChange, priceLabel = "Actual price (MRP)", saleLabel = "Selling price", suggestions = null }) {
  const [other, setOther] = useState({}); // "<rowId>|<axis>" -> true while the "type your own" box is open
  const [otherText, setOtherText] = useState({});

  // from the cards to the option lists + the photos of each colour
  const commit = (rows) => {
    const nextAxes = axes.map((a) => {
      const values = [];
      const seen = new Set();
      for (const r of rows) {
        const val = clean(r.options?.[a.name]);
        if (val && !seen.has(keyOf(val))) {
          seen.add(keyOf(val));
          values.push(val);
        }
      }
      return { ...a, values };
    });
    // every card of one colour shows the same saved photos
    const photoAxis = nextAxes.find((a) => a.hasImages);
    let list = rows;
    if (photoAxis) {
      const byColour = new Map();
      for (const r of rows) {
        const k = keyOf(r.options?.[photoAxis.name]);
        if (!k) continue;
        const saved = (r.images || []).filter((u) => typeof u === "string");
        if (saved.length && !byColour.has(k)) byColour.set(k, saved);
      }
      list = rows.map((r) => {
        const k = keyOf(r.options?.[photoAxis.name]);
        return k ? { ...r, images: [...(byColour.get(k) || [])] } : { ...r, images: [] };
      });
    }
    onChange({
      variantOptions: nextAxes,
      variants: list.map((r) => ({ ...r, name: variantLabel(r.options, nextAxes) })),
    });
  };

  // always start with one card to fill
  useEffect(() => {
    if (axes.length && variants.length === 0) commit([newRow(axes)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variants.length, axes.length]);

  const patch = (i, changes) => commit(variants.map((r, idx) => (idx === i ? { ...r, ...changes } : r)));

  const setOption = (i, axis, raw) => {
    let value = clean(raw);
    // a value that already exists keeps its first spelling (so "8gb" and "8 GB" do not become two values)
    const known = variants.map((r) => clean(r.options?.[axis.name])).find((x) => x && keyOf(x) === keyOf(value));
    if (known) value = known;
    const row = variants[i];
    const colourChanged = axis.hasImages && keyOf(row.options?.[axis.name]) !== keyOf(value);
    patch(i, {
      options: { ...(row.options || {}), [axis.name]: value },
      // the old colour's photos do not belong to the new colour
      ...(colourChanged ? { images: [] } : {}),
    });
  };

  const closeOther = (i, axis) => setOther((o) => ({ ...o, [`${variants[i]?.id}|${axis.name}`]: false }));
  const commitOther = (i, axis) => {
    const k = `${variants[i]?.id}|${axis.name}`;
    const typed = otherText[k];
    setOtherText((t) => ({ ...t, [k]: "" }));
    closeOther(i, axis);
    if (clean(typed)) setOption(i, axis, typed);
  };

  const addVariant = () => commit([...variants, newRow(axes)]);
  const removeVariant = (i) => {
    const rest = variants.filter((_, idx) => idx !== i);
    commit(rest.length ? rest : [newRow(axes)]);
  };

  // ---- photos: one set per colour, shown inside every card of that colour
  const photoAxis = axes.find((a) => a.hasImages);
  const savedPhotos = (v) => (v.images || []).filter((u) => typeof u === "string");
  const freshPhotos = (colour) => groupFiles[colour] || [];
  const addPhotos = async (colour, saved) => {
    const room = MAX_PHOTOS - saved.length - freshPhotos(colour).length;
    if (room <= 0) return toast.error(`Maximum ${MAX_PHOTOS} photos for one ${(photoAxis?.name || "color").toLowerCase()}.`);
    let picked = [];
    try {
      picked = await pickImages({ limit: room });
    } catch {
      return toast.error("Could not open your photos.");
    }
    if (picked.tooBig?.length) toast.error("A photo must be smaller than 10 MB.");
    if (!picked.length) return;
    setGroupFiles?.({ ...groupFiles, [colour]: [...freshPhotos(colour), ...picked] });
  };
  // which photo is the front photo right now (what the seller ticked, or what the server will pick)
  const front = resolveFrontPhoto({ axes, variants, groupFiles, mainImage, mainPhoto });
  const canPickFront = typeof onFrontChange === "function";
  const pickSaved = (url) => onFrontChange?.({ mainImage: url, mainPhoto: null });
  const pickFresh = (colour, n) => onFrontChange?.({ mainImage: null, mainPhoto: { colour, n } });

  const removeNewPhoto = (colour, n) => {
    setGroupFiles?.({ ...groupFiles, [colour]: freshPhotos(colour).filter((_, i) => i !== n) });
    // keep the tick on the same photo when the ones before it move up
    if (mainPhoto && keyOf(mainPhoto.colour) === keyOf(colour)) {
      if (mainPhoto.n === n) onFrontChange?.({ mainPhoto: null });
      else if (n < mainPhoto.n) onFrontChange?.({ mainPhoto: { ...mainPhoto, n: mainPhoto.n - 1 } });
    }
  };
  const removeSavedPhoto = (colour, url) => {
    commit(variants.map((r) => (keyOf(r.options?.[photoAxis.name]) === keyOf(colour) ? { ...r, images: (r.images || []).filter((u) => u !== url) } : r)));
    if (url === mainImage) onFrontChange?.({ mainImage: null }); // the server then picks the first photo again
  };

  // two cards with the same RAM + Storage + Color
  const comboOf = (r) => axes.map((a) => keyOf(r.options?.[a.name])).join("|");
  const sameAs = (i) => {
    const mine = comboOf(variants[i]);
    if (axes.some((a) => !clean(variants[i].options?.[a.name]))) return -1;
    return variants.findIndex((r, idx) => idx < i && comboOf(r) === mine);
  };

  return (
    <View style={{ gap: 16 }}>
      {variants.map((v, i) => {
        const dup = sameAs(i);
        return (
          <View key={v.id || i} style={s.card}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={s.cardTitle}>Variant {i + 1}</Text>
              {variants.length > 1 ? (
                <Pressable onPress={() => removeVariant(i)} style={s.removeBtn} accessibilityLabel={`Remove variant ${i + 1}`}>
                  <X size={20} color={colors.rose500} />
                </Pressable>
              ) : null}
            </View>

            {axes.map((a) => {
              const key = keyOf(a.name);
              const current = clean(v.options?.[a.name]);
              // a form built by the admin brings its own values; the mobile uses the ready lists
              const singles = suggestions ? suggestions[a.name] || [] : OPTION_PRESETS[key]?.singles || [];
              const custom = current && !singles.some((x) => keyOf(x) === keyOf(current)) ? [current] : [];
              const otherKey = `${v.id}|${a.name}`;
              const options = [{ value: "", label: "Select" }, ...[...singles, ...custom].map((x) => ({ value: x, label: x })), { value: OTHER, label: "Other (type your own)" }];
              return (
                <View key={a.name} style={{ gap: 6 }}>
                  <Text style={s.label}>{NICE_LABEL[key] || a.name}</Text>
                  <SelectField
                    value={current}
                    options={options}
                    placeholder="Select"
                    label={NICE_LABEL[key] || a.name}
                    onChange={(val) => {
                      if (val === OTHER) setOther((o) => ({ ...o, [otherKey]: true }));
                      else setOption(i, a, val);
                    }}
                  />
                  {other[otherKey] ? (
                    <TextField
                      autoFocus
                      value={otherText[otherKey] || ""}
                      onChangeText={(t) => setOtherText((o) => ({ ...o, [otherKey]: t }))}
                      onSubmitEditing={() => commitOther(i, a)}
                      onBlur={() => commitOther(i, a)}
                      returnKeyType="done"
                      placeholder={`Type your ${NICE_LABEL[key] || a.name} and press Done`}
                    />
                  ) : null}
                </View>
              );
            })}

            <View style={{ flexDirection: "row", gap: 8 }}>
              {[
                ["price", priceLabel],
                ["salePrice", saleLabel],
                ["stock", "Stock"],
              ].map(([k, label]) => (
                <View key={k} style={{ flex: 1, minWidth: 0, gap: 6 }}>
                  <Text style={[s.label, { minHeight: 34 }]} numberOfLines={2}>{label}</Text>
                  <TextField keyboardType="number-pad" value={String(v[k] ?? "")} onChangeText={(t) => patch(i, { [k]: t.replace(/[^0-9]/g, "") })} inputStyle={{ paddingHorizontal: 10 }} />
                </View>
              ))}
            </View>

            {photoAxis && clean(v.options?.[photoAxis.name])
              ? (() => {
                  const colour = clean(v.options[photoAxis.name]);
                  const saved = savedPhotos(v);
                  const fresh = freshPhotos(colour);
                  const savedFront = (u) => front?.kind === "saved" && front.url === u;
                  const freshFront = (n) => front?.kind === "fresh" && keyOf(front.colour) === keyOf(colour) && front.n === n;
                  return (
                    <View style={s.photos}>
                      <Text style={s.photosTitle}>
                        Photos of {colour} <Text style={{ fontFamily: fonts.medium, color: colors.slate400 }}>(all {colour} variants use these, up to {MAX_PHOTOS}). You can select many photos at once.</Text>
                      </Text>
                      {canPickFront ? <Text style={s.frontHint}>Tick ✓ the photo to show on the front (home screen and product list).</Text> : null}
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                        {saved.map((u) => (
                          <View key={u} style={[s.thumb, savedFront(u) && s.thumbFront]}>
                            <Image source={{ uri: u }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                            <Pressable onPress={() => removeSavedPhoto(colour, u)} style={s.thumbX} accessibilityLabel="Remove photo" hitSlop={6}>
                              <X size={12} color={colors.white} />
                            </Pressable>
                            {canPickFront ? <FrontTick selected={savedFront(u)} onPick={() => pickSaved(u)} /> : null}
                          </View>
                        ))}
                        {fresh.map((f, n) => (
                          <View key={`${f.uri}-${n}`} style={[s.thumb, freshFront(n) && s.thumbFront]}>
                            <Image source={{ uri: f.uri }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                            <Pressable onPress={() => removeNewPhoto(colour, n)} style={s.thumbX} accessibilityLabel="Remove photo" hitSlop={6}>
                              <X size={12} color={colors.white} />
                            </Pressable>
                            {canPickFront ? <FrontTick selected={freshFront(n)} onPick={() => pickFresh(colour, n)} /> : null}
                          </View>
                        ))}
                        {saved.length + fresh.length < MAX_PHOTOS ? (
                          <Pressable onPress={() => addPhotos(colour, saved)} style={s.addThumb} accessibilityLabel="Add photos">
                            <Plus size={22} color={colors.slate400} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })()
              : null}

            {dup >= 0 ? <Text style={s.dup}>Same {axes.map((a) => a.name).join(", ").replace(/, ([^,]*)$/, " and $1")} as Variant {dup + 1}. Please change one of them.</Text> : null}
          </View>
        );
      })}

      <Pressable onPress={addVariant} style={s.addVariant}>
        <Text style={s.addVariantText}>+ Add another variant</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 14, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 14 },
  cardTitle: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  removeBtn: { padding: 6 },
  label: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  photos: { gap: 8, borderRadius: radius.lg, backgroundColor: colors.slate50, padding: 10 },
  photosTitle: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600, lineHeight: 16 },
  frontHint: { fontFamily: fonts.bold, fontSize: 11, color: "#047857" },
  thumb: { height: 64, width: 64, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white },
  thumbFront: { borderColor: colors.emerald500, borderWidth: 2 },
  thumbX: { position: "absolute", right: 2, top: 2, height: 20, width: 20, borderRadius: 10, backgroundColor: colors.rose500, alignItems: "center", justifyContent: "center" },
  addThumb: { height: 64, width: 64, borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate300, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
  frontOn: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#059669", paddingVertical: 2 },
  frontOnText: { textAlign: "center", fontFamily: fonts.black, fontSize: 9, color: colors.white, textTransform: "uppercase" },
  frontOff: { position: "absolute", left: 2, bottom: 2, height: 20, width: 20, borderRadius: 10, borderWidth: 2, borderColor: colors.slate300, backgroundColor: "rgba(255,255,255,0.9)", alignItems: "center", justifyContent: "center" },
  frontOffText: { fontSize: 11, lineHeight: 14, color: "transparent" },
  dup: { fontFamily: fonts.bold, fontSize: 11, color: colors.rose600 },
  addVariant: { borderWidth: 2, borderStyle: "dashed", borderColor: "rgba(102,102,255,0.4)", backgroundColor: "rgba(102,102,255,0.05)", borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 14, alignItems: "center" },
  addVariantText: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
});
