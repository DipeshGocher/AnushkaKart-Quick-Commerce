import { View, Text, Pressable, StyleSheet } from "react-native";
import { useRouter } from "./router";
import LinearGradient from "react-native-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HomeIcon, CategoriesIcon, ProductsIcon, ProfileIcon, CartGlyph } from "../components/NavIcons";
import { useCart } from "../cart/CartContext";
import { fonts } from "../theme";

// Bottom bar of the web app (components/layout/BottomNav.jsx): Home, Categories, Cart (middle), Products, Profile.
const ITEMS = {
  index: { label: "Home", Icon: HomeIcon },
  categories: { label: "Categories", Icon: CategoriesIcon },
  cart: { label: "Cart", middle: true },
  products: { label: "Products", Icon: ProductsIcon },
  profile: { label: "Profile", Icon: ProfileIcon },
};

// The web hides the bottom bar on /cart, so Cart is a normal screen (app/cart.js); the middle button only opens it.
const ORDER = ["index", "categories", "cart", "products", "profile"];

// Pages that live inside the tab group (the web shows the bottom bar on them) highlight the tab the web BottomNav highlights.
const HIGHLIGHT = [
  [/^category/, "categories"],
  [/^header\//, "index"], // the header-category page belongs to Home
  [/^(profile|orders|wishlist|addresses|settings)/, "profile"],
];
const highlightOf = (routeName) => {
  const hit = HIGHLIGHT.find(([re]) => re.test(routeName));
  return hit ? hit[1] : routeName;
};

export default function TabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { cartCount } = useCart();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(10.4, insets.bottom) }]}>
      {ORDER.map((name) => {
        const item = ITEMS[name];
        const index = state.routes.findIndex((r) => r.name === name);
        const route = index >= 0 ? state.routes[index] : { key: name, name };
        const focused = highlightOf(state.routes[state.index]?.name || "") === name;
        const onPress = () => {
          if (item.middle) {
            router.push("/cart");
            return;
          }
          const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
          if (state.routes[state.index]?.name !== route.name && !event.defaultPrevented) navigation.navigate(route.name);
        };
        if (item.middle) {
          return (
            <Pressable key={route.key} onPress={onPress} accessibilityLabel="Cart" style={styles.middleWrap}>
              <LinearGradient colors={["#8B3DF0", "#6D28D9", "#5B21B6"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.fab}>
                <LinearGradient colors={["rgba(255,255,255,0.45)", "rgba(255,255,255,0.08)", "rgba(0,0,0,0.1)"]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
                <CartGlyph />
                <Text style={styles.fabText}>CART</Text>
              </LinearGradient>
              {/* Outside the gradient: the round button clips (overflow hidden), which cut the badge in half. */}
              {cartCount > 0 && (
                <View style={styles.count} pointerEvents="none">
                  <Text style={styles.countText}>{cartCount > 99 ? "99+" : cartCount}</Text>
                </View>
              )}
            </Pressable>
          );
        }
        const { Icon } = item;
        return (
          <Pressable key={route.key} onPress={onPress} style={styles.item} accessibilityState={{ selected: focused }}>
            {focused ? (
              <LinearGradient colors={["rgba(239,246,255,0.9)", "rgba(219,234,254,0.6)"]} style={styles.capsule}>
                <Icon active />
              </LinearGradient>
            ) : (
              <View style={styles.capsule}>
                <Icon active={false} />
              </View>
            )}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.label, focused ? { fontFamily: fonts.bold, color: "#1D4ED8" } : { fontFamily: fonts.semibold, color: "#475569" }]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, paddingTop: 10, backgroundColor: "rgba(255,255,255,0.98)", borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderColor: "rgba(255,255,255,0.85)", shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -6 }, elevation: 12 },
  item: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 4, paddingVertical: 4 },
  capsule: { width: 44, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 11, lineHeight: 11 },
  middleWrap: { paddingHorizontal: 8, alignItems: "center", justifyContent: "center", marginTop: -20 },
  fab: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", overflow: "hidden", shadowColor: "#6D28D9", shadowOpacity: 0.38, shadowRadius: 10, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  fabText: { fontFamily: fonts.black, fontSize: 9, letterSpacing: 0.9, color: "#FFFFFF", marginTop: 2 },
  count: { position: "absolute", top: -6, right: 2, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: "#EF4444", borderWidth: 2, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 4, zIndex: 5, elevation: 10 },
  countText: { fontFamily: fonts.black, fontSize: 11, lineHeight: 14, color: "#FFFFFF", includeFontPadding: false },
});
