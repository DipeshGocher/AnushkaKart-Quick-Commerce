import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, StyleSheet, useWindowDimensions } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Image } from "../Img";
import { useRouter } from "../../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MapPin, ChevronRight, Search, Mic, Bell } from "lucide-react-native";
import CategoryIcon from "../CategoryIcon";
import VoiceSearchModal from "../VoiceSearchModal";
import { useLocation } from "../../location/LocationContext";
import { useSettings } from "../../settings/SettingsContext";
import { fonts } from "../../theme";

const HEADER_GRADIENT = ["#0A24AC", "#3023C0", "#681FD6"]; // web: FLIPKART_BLUE_PURPLE_GRADIENT
const DEFAULT_BADGE_BG = ["#ff9f43", "#ff793f"];

function truncateName(name, max = 12) {
  const t = String(name || "").trim();
  if (t.length <= max) return t;
  const limit = t.toLowerCase().startsWith("home appli") ? 10 : max - 1;
  return `${t.slice(0, limit).trimEnd()}...`;
}

// "linear-gradient(135deg, #ec4899 0%, #be185d 100%)" -> ["#ec4899", "#be185d"]
function gradientColors(css, fallback) {
  const found = String(css || "").match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/g);
  return found && found.length >= 2 ? found : fallback;
}

// The search box types the names of the categories one after another (web SearchPlaceholderTypewriter).
function useTypewriter(categories) {
  const phrases = useMemo(() => {
    const names = (categories || [])
      .map((c) => (typeof c === "string" ? c : c?.name))
      .filter((n) => n && String(n).trim().toLowerCase() !== "all");
    return names.length ? names.map((n) => `"${String(n).trim()}"`) : ['"Mobile"', '"Grocery"', '"Electronics"', '"Home Appliances"', '"Fashion"'];
  }, [categories]);
  const [text, setText] = useState('Search "Mobile"');
  const state = useRef({ i: 0, c: 0, del: false });
  useEffect(() => {
    let timer;
    const tick = () => {
      const s = state.current;
      const phrase = phrases[s.i % phrases.length];
      let delay = s.del ? 40 : 80;
      if (!s.del) {
        if (s.c < phrase.length) {
          s.c += 1;
          setText(`Search ${phrase.slice(0, s.c)}`);
        } else {
          s.del = true;
          delay = 3200;
        }
      } else if (s.c > 0) {
        s.c -= 1;
        setText(`Search ${phrase.slice(0, s.c)}`);
      } else {
        s.del = false;
        s.i = (s.i + 1) % phrases.length;
      }
      timer = setTimeout(tick, delay);
    };
    timer = setTimeout(tick, 80);
    return () => clearTimeout(timer);
  }, [phrases]);
  return text || 'Search "Mobile"';
}

// showTabs=false: the header ends at the search bar (new home design); the header categories are a grid on the page instead.
export default function MainHeader({ categories, activeCategory, onCategorySelect, unreadCount = 0, showTabs = true }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // web CSS: every tab is (screen width - 32 - 40) / 6 wide, so long names are cut with "..."
  const tabWidth = (width - 32 - 40) / 6;
  const router = useRouter();
  const { currentLocation, isFetchingLocation } = useLocation();
  const { settings } = useSettings();
  const placeholder = useTypewriter(categories);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);

  const badgeOn = settings?.deliveryBadgeEnabled !== false;
  const badgeText = (typeof settings?.deliveryBadgeText === "string" && settings.deliveryBadgeText.trim()) || "30 min";
  const badgeColors = gradientColors(settings?.deliveryBadgeBg, DEFAULT_BADGE_BG);
  const activeId = String(activeCategory?._id || activeCategory?.id || "");

  return (
    <LinearGradient colors={HEADER_GRADIENT} locations={[0, 0.45, 1]} style={[styles.header, { paddingTop: insets.top + 2 }]}>
      <View style={styles.topRow}>
        <Pressable onPress={() => router.navigate("/")} style={styles.logoCard}>
          <Image source={require("../../../assets/icon.png")} style={styles.logo} contentFit="contain" />
        </Pressable>
        <Pressable onPress={() => router.push("/notifications")} style={styles.bell} accessibilityLabel="Notifications">
          <Bell size={24} color="#FFFFFF" strokeWidth={1.8} />
          {unreadCount > 0 && (
            <View style={styles.bellBadge}>
              <Text style={styles.bellBadgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
            </View>
          )}
        </Pressable>
      </View>

      <View style={styles.locRow}>
        <Pressable onPress={() => router.push("/location")} style={styles.locCard}>
          <MapPin size={14} color="#FFFFFF" />
          <Text style={styles.locLabel}>{String(currentLocation?.type || currentLocation?.label || "HOME").toUpperCase()}</Text>
          <Text style={styles.locAddress} numberOfLines={1}>
            {isFetchingLocation ? "Detecting location..." : currentLocation?.address || currentLocation?.name || currentLocation?.city || "Select address"}
          </Text>
          <ChevronRight size={12} color="rgba(255,255,255,0.8)" />
        </Pressable>
        {badgeOn && (
          <LinearGradient colors={badgeColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.badge}>
            <Text style={styles.badgeText}>{badgeText}</Text>
          </LinearGradient>
        )}
      </View>

      <Pressable onPress={() => router.push("/search")} style={styles.search}>
        <Search size={20} color="#000000" />
        <Text style={styles.searchText} numberOfLines={1}>{placeholder}</Text>
        <Pressable onPress={() => setIsVoiceOpen(true)} hitSlop={8} style={styles.mic} accessibilityLabel="Voice Search">
          <Mic size={20} color="#000000" />
        </Pressable>
      </Pressable>

      {showTabs && (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} style={{ height: 48, marginTop: -4 }}>
        {categories.map((cat) => {
          const id = String(cat._id || cat.id || "");
          const active = id === activeId;
          const isAll = id === "all" || String(cat.slug || "").toLowerCase() === "all" || String(cat.name || "").toLowerCase() === "all";
          return (
            <Pressable key={id} onPress={() => onCategorySelect?.(cat)} style={[styles.tab, { width: tabWidth }]}>
              <View style={{ opacity: active ? 1 : 0.85, transform: [{ scale: active ? 1.05 : 1 }] }}>
                <CategoryIcon iconId={cat.iconId} isAll={isAll} size={19} />
              </View>
              <Text style={[styles.tabLabel, { fontFamily: active ? fonts.bold : fonts.medium, color: active ? "#FFFFFF" : "rgba(255,255,255,0.88)" }]} numberOfLines={1} ellipsizeMode="tail">
                {truncateName(cat.name)}
              </Text>
              {active && <View style={styles.indicator} />}
            </Pressable>
          );
        })}
      </ScrollView>
      )}
      <VoiceSearchModal isOpen={isVoiceOpen} onClose={() => setIsVoiceOpen(false)} />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 14, paddingBottom: 8, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, gap: 8, overflow: "hidden", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  logoCard: { height: 42, backgroundColor: "#FFFFFF", borderRadius: 12, paddingHorizontal: 6, paddingVertical: 2, justifyContent: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.8)" },
  logo: { height: 38, width: 36 },
  bell: { height: 36, width: 36, alignItems: "center", justifyContent: "center" },
  bellBadge: { position: "absolute", right: 0, top: 0, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: "#F97316", alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
  bellBadgeText: { color: "#FFFFFF", fontSize: 9, fontFamily: fonts.black },
  locRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  locCard: { flex: 1, height: 36, flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.3)", backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 10 },
  locLabel: { fontFamily: fonts.black, fontSize: 11, color: "#FFFFFF" },
  locAddress: { flex: 1, fontFamily: fonts.medium, fontSize: 10.5, color: "rgba(255,255,255,0.95)" },
  badge: { height: 36, paddingHorizontal: 10, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  badgeText: { fontFamily: fonts.black, fontSize: 11.5, color: "#FFFFFF" },
  search: { height: 40, backgroundColor: "#FFFFFF", borderWidth: 2, borderColor: "#FFFFFF", borderRadius: 16, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  searchText: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, color: "#000000" },
  mic: { borderLeftWidth: 1, borderLeftColor: "#CBD5E1", paddingLeft: 12, height: 22, justifyContent: "center" },
  tabs: { alignItems: "center", gap: 8, paddingHorizontal: 4 },
  tab: { height: 46, alignItems: "center", justifyContent: "center", gap: 1.5, paddingHorizontal: 2, paddingBottom: 4, paddingTop: 2 },
  tabLabel: { fontSize: 10, marginTop: 2, width: "100%", textAlign: "center" },
  indicator: { position: "absolute", bottom: 0, left: 6, right: 6, height: 2.5, borderRadius: 2, backgroundColor: "#FFFFFF" },
});
