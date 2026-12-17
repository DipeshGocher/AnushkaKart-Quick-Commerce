// One theme file for all design tokens. Values come from the web app (frontend/src/index.css) and the seller panel
// layout (shared/layout/*): warm grey page background, brand #6666FF, Poppins font.
export const colors = {
  primary: "#6666FF",
  primaryHover: "#5555EE",
  primaryDark: "#4F4FDD",
  primaryLight: "#EEEEFF",
  primarySoft: "#F5F5FF",
  brand50: "#F5F5FF",
  brand100: "#EEEEFF",
  brand200: "#D8D8FF",
  brand500: "#6666FF",
  brand600: "#5555EE",
  brand700: "#4F4FDD",
  white: "#FFFFFF",
  page: "#F2F0EF",
  ink: "#060606",
  foreground: "#0F172A",
  muted: "#F1F5F9",
  border: "#E2E8F0",
  destructive: "#EF4444",
  success: "#16A34A",
  warning: "#F59E0B",
  slate50: "#F8FAFC",
  slate100: "#F1F5F9",
  slate200: "#E2E8F0",
  slate300: "#CBD5E1",
  slate400: "#94A3B8",
  slate500: "#64748B",
  slate600: "#475569",
  slate700: "#334155",
  slate800: "#1E293B",
  slate900: "#0F172A",
  rose500: "#F43F5E",
  rose600: "#E11D48",
  amber500: "#F59E0B",
  emerald500: "#10B981",
  emerald600: "#059669",
};

export const radius = { sm: 6, md: 8, lg: 12, xl: 16, xxl: 24, full: 999 };

// The web loads Poppins 300-800 (index.html). Weights are bundled in app/_layout.js.
export const fonts = {
  regular: "Poppins_400Regular",
  medium: "Poppins_500Medium",
  semibold: "Poppins_600SemiBold",
  bold: "Poppins_700Bold",
  extrabold: "Poppins_800ExtraBold",
  black: "Poppins_800ExtraBold", // the web asks for 900 but only loads up to 800
};

export const shadow = {
  card: { shadowColor: "#0F172A", shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
};
