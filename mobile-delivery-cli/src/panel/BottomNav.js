import { Pressable, StyleSheet, Text, View } from "react-native";
import { usePathname, useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleDollarSign, ClipboardList, Home, User } from "lucide-react-native";
import { colors, fonts } from "../theme";

export const BOTTOM_NAV_HEIGHT = 64;

// Pages that do not show the bottom bar (web DeliveryLayout hideBottomNavRoutes).
const HIDE = ["/auth", "/order-details", "/confirm-delivery", "/navigation"];
export const showBottomNav = (pathname) => !HIDE.some((p) => pathname === p || pathname.startsWith(`${p}/`));

const ITEMS = [
  { path: "/", label: "Home", icon: Home, match: (p) => p === "/" || p === "/dashboard" },
  { path: "/history", label: "Orders", icon: ClipboardList, dot: true, match: (p) => p.startsWith("/history") || p.startsWith("/order-details") || p.startsWith("/confirm-delivery") },
  { path: "/earnings", label: "Earnings", icon: CircleDollarSign, match: (p) => p.startsWith("/earnings") || p.startsWith("/cod") },
  { path: "/profile", label: "Profile", icon: User, match: (p) => p.startsWith("/profile") || p.startsWith("/notifications") },
];

// The floating pill with Home / Orders / Earnings / Profile (web: components/BottomNav.jsx).
export default function BottomNav() {
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={[s.wrap, { bottom: 12 + insets.bottom }]}>
      <View style={s.pill}>
        {ITEMS.map((item) => {
          const on = item.match(pathname);
          const Icon = item.icon;
          return (
            <Pressable key={item.label} onPress={() => pathname !== item.path && router.navigate(item.path)} style={[s.tab, on && s.tabOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <View>
                <Icon size={18} strokeWidth={on ? 2.5 : 2} color={on ? colors.primary : "#334155"} />
                {item.dot ? <View style={s.dot} /> : null}
              </View>
              <Text style={[s.label, on ? { color: colors.white, fontFamily: fonts.black } : { color: "#1e293b", fontFamily: fonts.semibold }]}>{item.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: "absolute", left: 8, right: 8, alignItems: "center" },
  pill: { flexDirection: "row", alignItems: "center", justifyContent: "space-around", width: "100%", maxWidth: 448, backgroundColor: "rgba(255,255,255,0.92)", borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.7)", paddingHorizontal: 8, paddingVertical: 6, elevation: 8, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  tab: { flex: 1, minWidth: 50, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 16 },
  tabOn: { backgroundColor: "#0f172a" },
  label: { fontSize: 9.5, lineHeight: 12 },
  dot: { position: "absolute", top: -2, right: -4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primary, borderWidth: 1, borderColor: colors.white },
});
