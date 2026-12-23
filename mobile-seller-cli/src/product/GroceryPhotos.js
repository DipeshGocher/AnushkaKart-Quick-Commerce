import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import { Plus, X } from "lucide-react-native";
import { colors, fonts, radius } from "../theme";
import { pickImages } from "../utils/pickImages";
import { toast } from "../utils/toast";

export const MAX_GROCERY_PHOTOS = 8;

let photoCounter = 0;
const newId = () => `ph${Date.now().toString(36)}${(photoCounter += 1)}`;

/** Photos saved earlier (main + gallery links) as the list this component works on. */
export function photosFromProduct(mainImage, galleryImages) {
  const urls = [];
  const add = (u) => {
    if (typeof u === "string" && /^https?:\/\//i.test(u) && !urls.includes(u)) urls.push(u);
  };
  add(mainImage);
  (Array.isArray(galleryImages) ? galleryImages : []).forEach(add);
  const items = urls.map((url) => ({ id: newId(), url, preview: url }));
  return { items, mainId: items[0]?.id || null };
}

/** What the server gets: the main photo and the rest, as new files and as saved links. */
export function splitPhotos({ items = [], mainId }) {
  const main = items.find((p) => p.id === mainId) || items[0] || null;
  const rest = items.filter((p) => p !== main);
  return {
    mainFile: main?.file || null,
    mainUrl: main && !main.file ? main.url : "",
    galleryFiles: rest.filter((p) => p.file).map((p) => p.file),
    galleryUrls: rest.filter((p) => !p.file).map((p) => p.url),
  };
}

/**
 * ONE common set of photos for the whole grocery product (the pack sizes share it; port of
 * shared/components/GroceryPhotos.jsx). Select many photos at once, tick the one for the front (main photo).
 * Controlled: value = { items: [{ id, file?, url?, preview }], mainId }, onChange(nextValue).
 */
export default function GroceryPhotos({ value, onChange }) {
  const items = value?.items || [];
  const mainId = items.some((p) => p.id === value?.mainId) ? value.mainId : items[0]?.id || null;

  const addPhotos = async () => {
    const room = MAX_GROCERY_PHOTOS - items.length;
    if (room <= 0) return toast.error(`Maximum ${MAX_GROCERY_PHOTOS} photos.`);
    let picked = [];
    try {
      picked = await pickImages({ limit: room });
    } catch {
      toast.error("Could not open the gallery. Please try again.");
      return;
    }
    if (picked.tooBig?.length) toast.error("A photo is bigger than 10 MB and was skipped.");
    if (!picked.length) return;
    const fresh = picked.map((file) => ({ id: newId(), file, preview: file.uri }));
    onChange({ items: [...items, ...fresh], mainId: mainId || fresh[0].id });
  };
  const remove = (id) => {
    const next = items.filter((p) => p.id !== id);
    onChange({ items: next, mainId: id === mainId ? next[0]?.id || null : mainId });
  };

  return (
    <View style={s.card}>
      <View style={{ gap: 4 }}>
        <Text style={s.h4}>
          Product photos <Text style={{ color: colors.rose500 }}>*</Text>
        </Text>
        <Text style={s.sub}>These photos are for all pack sizes. You can select many photos at once (up to {MAX_GROCERY_PHOTOS}). Tick ✓ the photo to show on the front (home screen and product list).</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {items.map((p) => {
          const isMain = p.id === mainId;
          return (
            <View key={p.id} style={[s.thumb, isMain && s.thumbMain]}>
              <Image source={{ uri: p.preview }} style={{ height: "100%", width: "100%" }} contentFit="contain" />
              <Pressable onPress={() => remove(p.id)} style={s.thumbX} accessibilityLabel="Remove photo" hitSlop={6}>
                <X size={12} color={colors.white} />
              </Pressable>
              {isMain ? (
                <View pointerEvents="none" style={s.frontOn}>
                  <Text style={s.frontOnText}>✓ Front</Text>
                </View>
              ) : (
                <Pressable onPress={() => onChange({ items, mainId: p.id })} style={s.frontOff} accessibilityLabel="Show this photo on the front" hitSlop={6} />
              )}
            </View>
          );
        })}
        {items.length < MAX_GROCERY_PHOTOS ? (
          <Pressable onPress={addPhotos} style={s.addThumb} accessibilityLabel="Add photos">
            <Plus size={22} color={colors.slate400} />
            <Text style={s.addText}>Add photos</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { gap: 12, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white, padding: 14 },
  h4: { fontFamily: fonts.black, fontSize: 14, color: colors.slate900 },
  sub: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500 },
  thumb: { height: 84, width: 84, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, borderColor: colors.slate200, backgroundColor: colors.white },
  thumbMain: { borderColor: colors.emerald500, borderWidth: 2 },
  thumbX: { position: "absolute", right: 3, top: 3, height: 20, width: 20, borderRadius: 10, backgroundColor: colors.rose500, alignItems: "center", justifyContent: "center" },
  frontOn: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "#059669", paddingVertical: 2 },
  frontOnText: { textAlign: "center", fontFamily: fonts.black, fontSize: 9, color: colors.white, textTransform: "uppercase" },
  frontOff: { position: "absolute", left: 4, bottom: 4, height: 22, width: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.slate300, backgroundColor: "rgba(255,255,255,0.9)" },
  addThumb: { height: 84, width: 84, borderRadius: radius.lg, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate300, backgroundColor: colors.slate50, alignItems: "center", justifyContent: "center", gap: 2 },
  addText: { fontFamily: fonts.bold, fontSize: 10, color: colors.slate400 },
});
