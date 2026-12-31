import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet, Linking } from "react-native";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Print from "../native/print";
import * as Sharing from "../native/sharing";
import { ChevronLeft, ScrollText, Shield, Printer } from "lucide-react-native";
import client from "../api/client";
import HtmlText from "../legal/HtmlText";
import { useSettings } from "../settings/SettingsContext";
import { DEFAULT_LEGAL_PAGES } from "./../legal/defaultLegalPages";
import { toast } from "../utils/toast";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

// Port of shared/components/DynamicLegalPage.jsx for the customer app (type "terms" | "privacy", audience "customer").
// The owner can save the text in the admin panel (GET /legal); otherwise the built-in text is shown.
export default function LegalScreen({ type = "terms", audience = "customer" }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const appName = settings?.general?.storeName || "Anushka Connect";
  const [page, setPage] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    client
      .get("/legal", { params: { type, audience } })
      .then((res) => {
        const result = res.data?.result || res.data?.data;
        if (alive) setPage(result && result.content ? result : null);
      })
      .catch(() => alive && setPage(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [type, audience]);

  // the admin edited this page while it was open
  useLiveRefresh(
    () => {
      client
        .get("/legal", { params: { type, audience } })
        .then((res) => {
          const result = res.data?.result || res.data?.data;
          setPage(result && result.content ? result : null);
        })
        .catch(() => {});
    },
    { topics: ["content"] },
  );

  const defaults = DEFAULT_LEGAL_PAGES[type]?.[audience] || DEFAULT_LEGAL_PAGES[type]?.customer || DEFAULT_LEGAL_PAGES.terms.customer;
  const title = page?.title || defaults.title;
  const supportEmail = settings?.supportEmail || "";
  const content = useMemo(
    () => String(page?.content || defaults.content).split("{{SUPPORT_EMAIL}}").join(supportEmail || "our support team"),
    [page, defaults, supportEmail],
  );
  const badge = defaults.badge || (type === "privacy" ? "DATA PRIVACY POLICY" : "TERMS & CONDITIONS");
  const subtitle = defaults.subtitle || `Applicable to ${appName}.`;
  const lastUpdated = page?.updatedAt
    ? new Date(page.updatedAt).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
    : "October 2026";
  const Icon = type === "privacy" ? Shield : ScrollText;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/"));

  // The web's "Print or Save PDF" button: make a PDF and open the share sheet.
  const sharePdf = async () => {
    try {
      const html = `<html><head><meta name="viewport" content="width=device-width"/><style>body{font-family:sans-serif;color:#334155;padding:24px;font-size:14px;line-height:1.6}h1{font-size:20px;color:#0F172A}h3{font-size:16px;color:#0F172A;margin:16px 0 4px}</style></head><body><h1>${title}</h1>${String(content).replace(/<script[\s\S]*?<\/script>/gi, "")}</body></html>`;
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", dialogTitle: title });
      else toast.error("Sharing is not available on this device.");
    } catch {
      toast.error("Could not make the PDF.");
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={6} style={styles.back} accessibilityLabel="Go back">
          <ChevronLeft size={20} color="#334155" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.legalCenter} numberOfLines={1}>{appName.toUpperCase()} LEGAL CENTER</Text>
          <Text style={styles.headTitle} numberOfLines={1}>{title}</Text>
        </View>
        <Pressable onPress={sharePdf} style={styles.print} accessibilityLabel="Print or Save PDF">
          <Printer size={15} color="#475569" />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 110, gap: 16 }} showsVerticalScrollIndicator={false}>
        <View style={styles.banner}>
          <View style={styles.bannerIcon}><Icon size={24} color="#fff" strokeWidth={2} /></View>
          <View style={{ flex: 1 }}>
            <View style={styles.badge}><Text style={styles.badgeText}>{badge}</Text></View>
            <Text style={styles.bannerTitle}>{title}</Text>
            <Text style={styles.bannerSub}>{subtitle}</Text>
            <View style={styles.updated}>
              <View style={styles.dot} />
              <Text style={styles.updatedText}>Last updated: {lastUpdated}</Text>
            </View>
          </View>
        </View>

        <View style={styles.article}>
          {loading ? (
            <View style={{ paddingVertical: 48, alignItems: "center" }}>
              <ActivityIndicator size="large" color="#6666FF" />
              <Text style={styles.loading}>Loading guidelines...</Text>
            </View>
          ) : (
            <HtmlText html={content} />
          )}

          {!!supportEmail && (
            <View style={styles.contact}>
              <View style={{ flex: 1 }}>
                <Text style={styles.contactTitle}>Official Grievance Desk</Text>
                <Text style={styles.contactSub}>For inquiries or compliance requests</Text>
              </View>
              <Text style={styles.email} onPress={() => Linking.openURL(`mailto:${supportEmail}`).catch(() => {})}>{supportEmail}</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F5F9" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, height: 56, paddingHorizontal: 16, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#E2E8F0" },
  back: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, marginLeft: -6 },
  legalCenter: { fontFamily: fonts.black, fontSize: 10, color: "#94A3B8", letterSpacing: 1.5 },
  headTitle: { fontFamily: fonts.black, fontSize: 14, color: "#0F172A" },
  print: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  banner: { backgroundColor: "#10172A", borderRadius: 16, padding: 20, flexDirection: "row", gap: 16, alignItems: "flex-start" },
  bannerIcon: { width: 48, height: 48, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.1)", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center", marginTop: 2 },
  badge: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 2, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.15)", marginBottom: 6 },
  badgeText: { fontFamily: fonts.extrabold, fontSize: 10, color: "#E2E8F0", letterSpacing: 0.8 },
  bannerTitle: { fontFamily: fonts.black, fontSize: 20, color: "#fff", lineHeight: 26 },
  bannerSub: { fontFamily: fonts.medium, fontSize: 12, color: "#CBD5E1", marginTop: 4, lineHeight: 18 },
  updated: { marginTop: 14, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#34D399" },
  updatedText: { fontFamily: fonts.bold, fontSize: 11, color: "#E2E8F0" },
  article: { backgroundColor: "#fff", borderRadius: 16, padding: 20, borderWidth: 1, borderColor: "rgba(226,232,240,0.8)" },
  loading: { fontFamily: fonts.bold, fontSize: 12, color: "#64748B", marginTop: 12 },
  contact: { marginTop: 32, paddingTop: 24, borderTopWidth: 1, borderTopColor: "#F1F5F9", gap: 12 },
  contactTitle: { fontFamily: fonts.bold, fontSize: 12, color: "#334155" },
  contactSub: { fontFamily: fonts.regular, fontSize: 11, color: "#94A3B8" },
  email: { fontFamily: fonts.bold, fontSize: 12, color: "#6666FF" },
});
