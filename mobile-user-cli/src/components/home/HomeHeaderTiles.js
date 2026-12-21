import { View, Text, Pressable, StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import CategoryIcon from "../CategoryIcon";
import { applyCloudinaryTransform, IMAGE_PRESETS } from "../../utils/imageUtils";
import { fonts } from "../../theme";

// Header categories as a grid on the home page (they used to be the tabs in the blue header):
// the first two are big tiles, the others are small tiles, three in a row.
const PASTELS = ["#F1F7FF", "#F3F1FF", "#FEF7EE", "#EFFAF3", "#FEF3F5", "#EFF9FB", "#FFFAE8", "#F6F8FB"];

// "#2563eb" -> a very light version of it (mixed with white)
function tint(hex, strength = 0.94) {
  if (typeof hex !== "string" || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return null;
  const v = hex.length === 4 ? hex.slice(1).split("").map((c) => c + c).join("") : hex.slice(1);
  const mix = (i) => Math.round(parseInt(v.slice(i, i + 2), 16) * (1 - strength) + 255 * strength);
  return `#${[0, 2, 4].map((i) => mix(i).toString(16).padStart(2, "0")).join("")}`;
}

export const isAllHeader = (h) => String(h?.slug || h?.name || "").toLowerCase() === "all" || h?._id === "all" || h?.id === "all";

// the header category page (a real screen, so the phone's back button returns to Home)
export function openHeaderPage(router, header) {
  const slug = header?.slug || header?._id || header?.id;
  if (!slug) return;
  router.push({ pathname: "/header/[slug]", params: { slug: String(slug) } });
}

function Tile({ header, index, big, width, onPress }) {
  const bg = tint(header.headerColor) || PASTELS[index % PASTELS.length];
  const hasImage = !!(header.image && !String(header.image).includes("placeholder"));
  return (
    <Pressable onPress={onPress} style={[styles.tile, big ? styles.tileBig : styles.tileSmall, { width, backgroundColor: bg }]} accessibilityLabel={header.name}>
      <Text numberOfLines={2} style={[styles.name, big ? styles.nameBig : styles.nameSmall]}>{header.name}</Text>
      <View style={styles.imgWrap}>
        {hasImage ? (
          <Image source={{ uri: applyCloudinaryTransform(header.image, IMAGE_PRESETS.CATEGORY_TILE) }} style={{ width: "100%", height: "100%" }} contentFit="contain" transition={120} />
        ) : (
          <CategoryIcon iconId={header.iconId} size={big ? 64 : 40} color="#475569" />
        )}
      </View>
    </Pressable>
  );
}

export default function HomeHeaderTiles({ headers }) {
  const router = useRouter();
  const { width: screenW } = useWindowDimensions();
  const list = (headers || []).filter((h) => h && !isAllHeader(h) && h.name).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (list.length === 0) return null;

  const gap = 10;
  const inner = screenW - 32;
  const bigs = list.slice(0, 2);
  const rest = list.slice(2);
  const bigW = bigs.length === 1 ? inner : Math.floor((inner - gap) / 2);
  const smallW = Math.floor((inner - gap * 2) / 3);

  const rows = [];
  for (let i = 0; i < rest.length; i += 3) rows.push(rest.slice(i, i + 3));

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {bigs.map((h, i) => (
          <Tile key={String(h._id || h.id)} header={h} index={i} big width={bigW} onPress={() => openHeaderPage(router, h)} />
        ))}
      </View>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((h, i) => (
            <Tile key={String(h._id || h.id)} header={h} index={r * 3 + i + 2} width={smallW} onPress={() => openHeaderPage(router, h)} />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, marginTop: 16, rowGap: 10 },
  row: { flexDirection: "row", columnGap: 10 },
  tile: { borderRadius: 18, overflow: "hidden", alignItems: "center", paddingHorizontal: 8 },
  tileBig: { height: 168, paddingTop: 12 },
  tileSmall: { height: 128, paddingTop: 10 },
  name: { fontFamily: fonts.bold, color: "#0F172A", textAlign: "center" },
  nameBig: { fontSize: 17, lineHeight: 22 },
  nameSmall: { fontSize: 12, lineHeight: 16 },
  imgWrap: { flex: 1, width: "100%", alignItems: "center", justifyContent: "center", paddingVertical: 6 },
});
