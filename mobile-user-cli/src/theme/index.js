// One theme file for all design tokens. Values come from the web app
// (frontend/src/index.css and styles/customer-theme.css).
export const colors = {
  primary: "#6666FF",
  primaryHover: "#5555EE",
  primaryDark: "#4F4FDD",
  primaryLight: "#EEEEFF",
  primarySoft: "#F5F5FF",
  primaryBorder: "rgba(102,102,255,0.20)",
  secondary: "#0047AB",
  brand50: "#F5F5FF",
  brand100: "#EEEEFF",
  brand200: "#D8D8FF",
  brand300: "#B8B8FF",
  brand400: "#8F8FFF",
  brand500: "#6666FF",
  brand600: "#5555EE",
  brand700: "#4F4FDD",
  brand800: "#3E3ECC",
  brand900: "#2E2EAA",
  miniCart: "#2875e8",
  white: "#FFFFFF",
  background: "#FFFFFF",
  foreground: "#0F172A",
  muted: "#F1F5F9",
  mutedForeground: "#64748B",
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
};

export const radius = { sm: 6, md: 8, lg: 12, xl: 16, xxl: 24, full: 999 };
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 };

// Inter is the customer font of the web app (styles/customer-typography.css). Weights are bundled (see app/_layout.js).
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extrabold: "Inter_800ExtraBold",
  black: "Inter_900Black",
};

export const fontSize = { base: 13 };

export const shadow = {
  card: { shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
};
