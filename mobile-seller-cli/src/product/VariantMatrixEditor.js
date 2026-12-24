import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { Plus, X } from "lucide-react-native";
import { Button, SelectField, TextField } from "../components/ui";
import { colors, fonts, radius } from "../theme";
import { pickImages } from "../utils/pickImages";
import { toast } from "../utils/toast";
import { MAX_OPTIONS, OPTION_PRESETS, applyAxesChange, cartesian, imageAxisOf, imageGroups, swatchOf, syncVariants } from "../utils/variantMatrix";
import MobileVariantRows from "./MobileVariantRows";

const MAX_COMBINATIONS = 150;
const MAX_VALUES = 30;
const MAX_PHOTOS = 5;

const clean = (v) => String(v == null ? "" : v).trim().replace(/\s+/g, " ");
const keyOf = (v) => clean(v).toLowerCase();
const isColorName = (n) => /^colou?rs?$/i.test(clean(n));

// One-tap option names and ready-made values, so the seller types as little as possible.
const OPTION_BUTTONS = ["Size", "Color", "Storage", "RAM"];
const presetFor = (name) => OPTION_PRESETS[keyOf(name)] || null;

// Axes that really make combinations (named and with at least one value).
const activeOf = (axes) => (axes || []).filter((a) => clean(a.name) && (a.values || []).length);

function Swatch({ value }) {
  const c = swatchOf(value);
  if (!c) return null;
  return <View style={{ height: 10, width: 10, borderRadius: 5, borderWidth: 1, borderColor: colors.slate300, backgroundColor: c }} />;
}

/**
 * Size / Color style variants for the seller product form (port of shared/components/VariantMatrixEditor.jsx):
 *  1. tap the options (Size, Color...) and add their values   -> combinations appear straight away
 *  2. set price / sale price / stock for all rows at once, then change only the odd ones
 *  3. photos once per colour
 * A locked editor (a mobile phone) shows the plain variant cards instead.
 * Controlled: `axes` + `variants` come from the form, onChange({ variantOptions, variants }).
 * groupFiles / setGroupFiles hold the NEW photos per colour: { [colourValue]: [{ uri, name, type }] }.
 */
export default function VariantMatrixEditor({
  axes,
  variants,
  onChange,
  groupFiles,
  setGroupFiles,
  mainImage = "",
  mainPhoto = null,
  onFrontChange,
  onSwitchToSimple,
  locked = false,
  suggestions = null, // locked mode of an admin-built form: { optionName: [values to pick from] }
  priceLabel = "Price",
  saleLabel = "Sale price",
  title = "Product Options",
  subtitle = "Tap what changes (Size, Color...), add the values, then fill price and stock. Combinations appear by themselves.",
}) {
  const committed = useMemo(() => axes || [], [axes]);
  const [valueText, setValueText] = useState({});
  const [nameText, setNameText] = useState({});
  const [fill, setFill] = useState({ price: "", salePrice: "", stock: "" });
  const [showSku, setShowSku] = useState(false);

  const active = useMemo(() => activeOf(committed), [committed]);
  const live = active.length > 0 && variants.length > 0 && variants.every((v) => v.options);
  const imageAxis = live ? imageAxisOf(active) : null;
  const groups = useMemo(() => (live ? imageGroups(active, variants) : []), [live, active, variants]);
  const missingCount = useMemo(() => {
    if (!live) return 0;
    const have = new Set(variants.map((v) => active.map((a) => keyOf(v.options?.[a.name])).join("|")));
    return cartesian(active).filter((o) => !have.has(active.map((a) => keyOf(o[a.name])).join("|"))).length;
  }, [live, active, variants]);

  // ---------------------------------------------------------------- options -> combinations (live)
  const apply = (next) => {
    const oldA = activeOf(committed);
    const newA = activeOf(next);
    let rows = variants;
    if (!newA.length) {
      if (oldA.length) {
        const tpl = variants.find((r) => r.options) || variants[0] || {};
        rows = [{ name: "Default", price: tpl.price ?? "", salePrice: tpl.salePrice ?? "", stock: tpl.stock ?? 0, sku: "", images: [] }];
      }
    } else {
      rows = applyAxesChange(oldA, newA, variants);
    }
    onChange({ variantOptions: next, variants: rows });
  };

  const totalFor = (list) => activeOf(list).reduce((n, a) => n * a.values.length, 1);

  const addAxis = (name) => {
    if (committed.length >= MAX_OPTIONS) return toast.error(`At most ${MAX_OPTIONS} options are allowed.`);
    const photos = isColorName(name) && !committed.some((a) => a.hasImages);
    apply([...committed, { name, values: [], hasImages: photos }]);
  };

  const removeAxis = (i) => {
    let next = committed.filter((_, idx) => idx !== i);
    if (!next.some((a) => a.hasImages)) {
      const c = next.findIndex((a) => isColorName(a.name));
      if (c >= 0) next = next.map((a, idx) => ({ ...a, hasImages: idx === c }));
    }
    setValueText({});
    setNameText({});
    apply(next);
  };

  const addValues = (i, input) => {
    const parts = (Array.isArray(input) ? input : String(input || "").split(/[,\n]/)).map(clean).filter(Boolean);
    setValueText((t) => ({ ...t, [i]: "" }));
    if (!parts.length) return;
    const a = committed[i];
    const seen = new Set(a.values.map(keyOf));
    const values = [...a.values];
    for (const p of parts)
      if (!seen.has(keyOf(p))) {
        seen.add(keyOf(p));
        values.push(p);
      }
    if (values.length === a.values.length) return;
    if (values.length > MAX_VALUES) return toast.error(`At most ${MAX_VALUES} values per option.`);
    const next = committed.map((x, idx) => (idx === i ? { ...x, values } : x));
    if (clean(a.name) && totalFor(next) > MAX_COMBINATIONS) return toast.error(`That makes ${totalFor(next)} combinations. Keep it under ${MAX_COMBINATIONS}.`);
    apply(next);
  };

  const removeValue = (i, value) => apply(committed.map((a, idx) => (idx === i ? { ...a, values: a.values.filter((x) => x !== value) } : a)));

  const commitName = (i) => {
    const typed = nameText[i];
    if (typed === undefined) return;
    setNameText((t) => {
      const c = { ...t };
      delete c[i];
      return c;
    });
    const a = committed[i];
    const name = clean(typed);
    if (name === a.name) return;
    if (name && /[.$]/.test(name)) return toast.error(`Option name "${name}" cannot contain "." or "$".`);
    if (name && committed.some((x, idx) => idx !== i && keyOf(x.name) === keyOf(name))) return toast.error(`Option "${name}" is added twice.`);
    const next = committed.map((x, idx) => (idx === i ? { ...x, name } : x));
    if (clean(a.name) && name && a.values.length) {
      // plain rename: keep every row, only the option key changes
      const rows = variants.map((v) => {
        if (!v.options || !(a.name in v.options)) return v;
        const options = {};
        for (const [k, val] of Object.entries(v.options)) options[k === a.name ? name : k] = val;
        return { ...v, options };
      });
      onChange({ variantOptions: next, variants: rows });
    } else {
      apply(next);
    }
  };

  const setPhotoAxis = (name) => onChange({ variantOptions: committed.map((a) => ({ ...a, hasImages: Boolean(name) && a.name === name })), variants });

  // ---------------------------------------------------------------- rows
  const patchRow = (i, patch) => onChange({ variantOptions: committed, variants: variants.map((v, idx) => (idx === i ? { ...v, ...patch } : v)) });
  const removeRow = (i) => onChange({ variantOptions: committed, variants: variants.filter((_, idx) => idx !== i) });
  const addMissing = () => onChange({ variantOptions: committed, variants: syncVariants(active, variants, { addMissing: true }) });

  const applyToAll = () => {
    const patch = {};
    if (fill.price !== "") patch.price = fill.price;
    if (fill.salePrice !== "") patch.salePrice = fill.salePrice;
    if (fill.stock !== "") patch.stock = fill.stock;
    if (!Object.keys(patch).length) return toast.error(`Type the ${priceLabel.toLowerCase()}, ${saleLabel.toLowerCase()} or stock first.`);
    if (patch.price !== undefined && patch.salePrice !== undefined && Number(patch.salePrice) > Number(patch.price)) {
      return toast.error(`${saleLabel} cannot be more than the ${priceLabel.toLowerCase()}.`);
    }
    onChange({ variantOptions: committed, variants: variants.map((v) => ({ ...v, ...patch })) });
    toast.success(`Applied to all ${variants.length} rows. Change only the ones that are different.`);
  };

  // ---------------------------------------------------------------- photos (per colour)
  const groupUrls = (g) => {
    const at = g.indexes.find((i) => (variants[i]?.images || []).length > 0) ?? g.indexes[0];
    return (variants[at]?.images || []).filter((u) => typeof u === "string");
  };
  const removeSavedPhoto = (g, url) => {
    const idxs = new Set(g.indexes);
    onChange({ variantOptions: committed, variants: variants.map((v, i) => (idxs.has(i) ? { ...v, images: (v.images || []).filter((u) => u !== url) } : v)) });
  };
  const addPhotos = async (g) => {
    const current = groupFiles[g.value] || [];
    const room = MAX_PHOTOS - groupUrls(g).length - current.length;
    if (room <= 0) return toast.error(`Maximum ${MAX_PHOTOS} photos per ${imageAxis?.name || "colour"}.`);
    let picked = [];
    try {
      picked = await pickImages({ limit: room });
    } catch {
      return toast.error("Could not open your photos.");
    }
    if (picked.tooBig?.length) toast.error("A photo must be smaller than 10 MB.");
    if (!picked.length) return;
    setGroupFiles({ ...groupFiles, [g.value]: [...current, ...picked] });
  };
  const removeNewPhoto = (g, n) => setGroupFiles({ ...groupFiles, [g.value]: (groupFiles[g.value] || []).filter((_, i) => i !== n) });

  const unusedButtons = OPTION_BUTTONS.filter((n) => !committed.some((a) => keyOf(a.name) === keyOf(n)));
  const namedAxes = committed.filter((a) => clean(a.name));
  const photoAxisOptions = [{ value: "", label: "Nothing (same photos)" }, ...namedAxes.map((a) => ({ value: a.name, label: a.name }))];

  // ================================================================ render
  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 6 }}>
        <Text style={s.h4}>{title}</Text>
        <Text style={s.sub}>{subtitle}</Text>
        {onSwitchToSimple && !locked ? (
          <Text onPress={onSwitchToSimple} style={s.link}>Use simple variants instead</Text>
        ) : null}
      </View>

      {locked ? (
        <MobileVariantRows axes={committed} variants={variants} onChange={onChange} groupFiles={groupFiles} setGroupFiles={setGroupFiles} mainImage={mainImage} mainPhoto={mainPhoto} onFrontChange={onFrontChange} priceLabel={priceLabel} saleLabel={saleLabel} suggestions={suggestions} />
      ) : (
        <>
          {/* ------------------------------------------------ 1. options and values */}
          <View style={{ gap: 12 }}>
            {committed.map((a, i) => {
              const preset = presetFor(a.name);
              const have = new Set(a.values.map(keyOf));
              const singles = (preset?.singles || []).filter((x) => !have.has(keyOf(x)));
              const sets = (preset?.sets || []).filter((x) => x.values.some((v) => !have.has(keyOf(v))));
              return (
                <View key={i} style={s.card}>
                  <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
                    <View style={{ flex: 1, gap: 6 }}>
                      <Text style={s.label}>Option name</Text>
                      <TextField value={nameText[i] ?? a.name} onChangeText={(t) => setNameText((p) => ({ ...p, [i]: t }))} onBlur={() => commitName(i)} onSubmitEditing={() => commitName(i)} returnKeyType="done" placeholder="Size, Color, Storage..." />
                    </View>
                    <Pressable onPress={() => removeAxis(i)} style={s.removeLink}>
                      <Text style={s.removeText}>Remove</Text>
                    </Pressable>
                  </View>

                  <View style={s.valuesBox}>
                    {a.values.map((value) => (
                      <View key={value} style={s.chip}>
                        {isColorName(a.name) ? <Swatch value={value} /> : null}
                        <Text style={s.chipText}>{value}</Text>
                        <Pressable onPress={() => removeValue(i, value)} hitSlop={8} accessibilityLabel={`Remove ${value}`}>
                          <X size={13} color={colors.slate400} />
                        </Pressable>
                      </View>
                    ))}
                    <TextField
                      style={{ minWidth: 150, flexGrow: 1 }}
                      value={valueText[i] || ""}
                      onChangeText={(t) => {
                        if (t.endsWith(",")) addValues(i, t);
                        else setValueText((p) => ({ ...p, [i]: t }));
                      }}
                      onSubmitEditing={() => addValues(i, valueText[i])}
                      onBlur={() => addValues(i, valueText[i])}
                      blurOnSubmit={false}
                      returnKeyType="done"
                      placeholder={a.values.length ? "Add another" : clean(a.name) ? "Type a value and press Done" : "Give the option a name first"}
                    />
                  </View>

                  {sets.length > 0 || singles.length > 0 ? (
                    <View style={{ gap: 6 }}>
                      <Text style={s.quickLabel}>Quick add</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                        {sets.map((x) => (
                          <Pressable key={x.label} onPress={() => addValues(i, x.values)} style={s.quickDark}>
                            <Text style={s.quickDarkText}>+ {x.label}</Text>
                          </Pressable>
                        ))}
                        {singles.map((x) => (
                          <Pressable key={x} onPress={() => addValues(i, [x])} style={s.quick}>
                            {isColorName(a.name) ? <Swatch value={x} /> : null}
                            <Text style={s.quickText}>{x}</Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })}

            {committed.length < MAX_OPTIONS ? (
              <View style={{ gap: 8 }}>
                <Text style={s.addLabel}>{committed.length ? "Add another option:" : "What changes in this product?"}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {unusedButtons.map((n) => (
                    <Pressable key={n} onPress={() => addAxis(n)} style={s.addAxis}>
                      <Text style={s.addAxisText}>+ {n}</Text>
                    </Pressable>
                  ))}
                  <Pressable onPress={() => addAxis("")} style={[s.addAxis, { backgroundColor: colors.slate100 }]}>
                    <Text style={[s.addAxisText, { color: colors.slate600 }]}>+ Other</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {namedAxes.length > 0 ? (
              <View style={{ gap: 6 }}>
                <Text style={s.label}>Photos change with</Text>
                <SelectField value={namedAxes.find((a) => a.hasImages)?.name || ""} options={photoAxisOptions} onChange={setPhotoAxis} placeholder="Nothing (same photos)" label="Photos change with" />
              </View>
            ) : null}
          </View>

          {/* ------------------------------------------------ 2. price and stock */}
          {live ? (
            <View style={{ gap: 12 }}>
              <Text style={s.h4}>
                Price and stock ({variants.length} combination{variants.length > 1 ? "s" : ""})
              </Text>
              <View style={{ flexDirection: "row", gap: 16 }}>
                {missingCount > 0 ? (
                  <Text onPress={addMissing} style={s.link}>
                    Add {missingCount} missing combination{missingCount > 1 ? "s" : ""}
                  </Text>
                ) : null}
                <Text onPress={() => setShowSku((x) => !x)} style={[s.link, { color: colors.slate400 }]}>
                  {showSku ? "Hide SKU" : "Show SKU"}
                </Text>
              </View>

              <View style={s.fill}>
                <Text style={s.fillTitle}>Same for all rows? Fill once, then change only the odd ones.</Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {[
                    ["price", priceLabel],
                    ["salePrice", saleLabel],
                    ["stock", "Stock"],
                  ].map(([k, label]) => (
                    <View key={k} style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <Text style={s.label} numberOfLines={2}>{label}</Text>
                      <TextField keyboardType="number-pad" value={fill[k]} onChangeText={(t) => setFill((f) => ({ ...f, [k]: t.replace(/[^0-9]/g, "") }))} inputStyle={{ paddingHorizontal: 10 }} />
                    </View>
                  ))}
                </View>
                <Button title="APPLY TO ALL" variant="dark" small onPress={applyToAll} />
              </View>

              <Text style={s.sub}>Do not sell a combination (for example L / Red)? Remove its row with ×. Customers will not see it.</Text>

              {variants.map((v, i) => (
                <View key={v.id || i} style={s.card}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <Text style={[s.h4, { flex: 1 }]} numberOfLines={2}>{v.name}</Text>
                    <Pressable onPress={() => removeRow(i)} style={{ padding: 6 }} accessibilityLabel={`Remove ${v.name}`}>
                      <X size={20} color={colors.rose500} />
                    </Pressable>
                  </View>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {[
                      ["price", priceLabel],
                      ["salePrice", saleLabel],
                      ["stock", "Stock"],
                    ].map(([k, label]) => (
                      <View key={k} style={{ flex: 1, minWidth: 0, gap: 4 }}>
                        <Text style={s.label} numberOfLines={2}>{label}</Text>
                        <TextField
                          keyboardType="number-pad"
                          value={String(v[k] ?? "")}
                          onChangeText={(t) => patchRow(i, { [k]: t.replace(/[^0-9]/g, "") })}
                          inputStyle={[{ paddingHorizontal: 10 }, k === "stock" && Number(v.stock) === 0 && v.stock !== "" ? { backgroundColor: "#FFFBEB" } : null]}
                        />
                      </View>
                    ))}
                  </View>
                  {showSku ? <TextField value={v.sku || ""} onChangeText={(t) => patchRow(i, { sku: t })} placeholder="SKU (auto)" autoCapitalize="none" /> : null}
                </View>
              ))}
              {variants.some((v) => Number(v.stock) === 0) ? <Text style={{ fontFamily: fonts.semibold, fontSize: 11, color: "#B45309" }}>Rows with stock 0 are shown as sold out to customers.</Text> : null}
            </View>
          ) : null}

          {/* ------------------------------------------------ 3. photos per colour */}
          {live && imageAxis && groups.filter((g) => clean(g.value)).length > 0 ? (
            <View style={{ gap: 12 }}>
              <Text style={s.h4}>Photos for each {imageAxis.name}</Text>
              <Text style={s.sub}>
                Upload once. Every {active.filter((a) => a !== imageAxis).map((a) => (a.name === a.name.toUpperCase() ? a.name : a.name.toLowerCase())).join(" / ") || "row"} of that {imageAxis.name.toLowerCase()} shows these photos (up to {MAX_PHOTOS}).
              </Text>
              {groups
                .filter((g) => clean(g.value))
                .map((g) => {
                  const saved = groupUrls(g);
                  const fresh = groupFiles[g.value] || [];
                  return (
                    <View key={g.value} style={s.photoGroup}>
                      <Text style={s.photoGroupTitle}>{g.value}</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                        {saved.map((u) => (
                          <View key={u} style={s.thumb}>
                            <Image source={{ uri: u }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                            <Pressable onPress={() => removeSavedPhoto(g, u)} style={s.thumbX} accessibilityLabel="Remove photo" hitSlop={6}>
                              <X size={12} color={colors.white} />
                            </Pressable>
                          </View>
                        ))}
                        {fresh.map((f, n) => (
                          <View key={`${f.uri}-${n}`} style={s.thumb}>
                            <Image source={{ uri: f.uri }} style={{ height: "100%", width: "100%" }} contentFit="cover" />
                            <Pressable onPress={() => removeNewPhoto(g, n)} style={s.thumbX} accessibilityLabel="Remove photo" hitSlop={6}>
                              <X size={12} color={colors.white} />
                            </Pressable>
                          </View>
                        ))}
                        {saved.length + fresh.length < MAX_PHOTOS ? (
                          <Pressable onPress={() => addPhotos(g)} style={s.addThumb} accessibilityLabel="Add photos">
                            <Plus size={22} color={colors.slate300} />
                          </Pressable>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  h4: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, lineHeight: 18 },
  link: { fontFamily: fonts.bold, fontSize: 11, color: colors.primary, textDecorationLine: "underline" },
  label: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, textTransform: "uppercase", letterSpacing: 0.8 },
  card: { gap: 10, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 12 },
  removeLink: { paddingHorizontal: 10, paddingVertical: 12 },
  removeText: { fontFamily: fonts.bold, fontSize: 12, color: colors.rose500 },
  valuesBox: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.slate200, padding: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.slate100, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  quickLabel: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1 },
  quickDark: { backgroundColor: colors.slate900, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 },
  quickDarkText: { fontFamily: fonts.bold, fontSize: 11, color: colors.white },
  quick: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.slate200, borderRadius: radius.md, paddingHorizontal: 10, paddingVertical: 6 },
  quickText: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  addLabel: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate500 },
  addAxis: { backgroundColor: "#FFF1F2", borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10 },
  addAxisText: { fontFamily: fonts.bold, fontSize: 10, color: "#E11D48", textTransform: "uppercase", letterSpacing: 1 },
  fill: { gap: 10, borderRadius: radius.xl, borderWidth: 1, borderColor: "rgba(102,102,255,0.2)", backgroundColor: "rgba(102,102,255,0.05)", padding: 12 },
  fillTitle: { fontFamily: fonts.bold, fontSize: 11, color: colors.slate600 },
  photoGroup: { borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, backgroundColor: "rgba(248,250,252,0.8)", padding: 12, gap: 8 },
  photoGroupTitle: { fontFamily: fonts.black, fontSize: 12, color: colors.slate800 },
  thumb: { height: 64, width: 64, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white },
  thumbX: { position: "absolute", right: 2, top: 2, height: 20, width: 20, borderRadius: 10, backgroundColor: colors.rose500, alignItems: "center", justifyContent: "center" },
  addThumb: { height: 64, width: 64, borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate200, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
});
