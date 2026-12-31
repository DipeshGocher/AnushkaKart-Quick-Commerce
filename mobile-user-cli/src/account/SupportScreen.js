import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ScrollView, Modal, StyleSheet, ActivityIndicator, KeyboardAvoidingView, Platform, Linking } from "react-native";
import TextInput from "../components/TextInput";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronDown, ChevronUp, X, Send } from "lucide-react-native";
import AccountHeader from "./AccountHeader";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { customerApi } from "../api/customerApi";
import client from "../api/client";
import { toast } from "../utils/toast";
import { fonts } from "../theme";
import useLiveRefresh from "../live/useLiveRefresh";

// Port of customer/pages/SupportPage.jsx (/support and /help). Public page; chat, ticket, call and e-mail need a login.
const FAQ_TTL_MS = 5 * 60 * 1000;
let faqCache = null; // { items, at } kept while the app is open (the web keeps it for the browser session)

const PRIORITIES = [["low", "Low"], ["medium", "Medium"], ["high", "High"], ["urgent", "Urgent"]];

function ContactCard({ emoji, tone, label, sub, onPress }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.contact, pressed && { backgroundColor: "rgba(248,250,252,0.8)" }]}>
      <View style={[styles.contactBadge, { backgroundColor: tone.bg, borderColor: tone.border }]}>
        <Text style={{ fontSize: 20 }}>{emoji}</Text>
      </View>
      <Text style={styles.contactLabel}>{label}</Text>
      <Text style={styles.contactSub} numberOfLines={1}>{sub}</Text>
    </Pressable>
  );
}

function FAQItem({ question, answer }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.faq}>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.faqHead}>
        <Text style={styles.faqQ}>{question}</Text>
        {open ? <ChevronUp size={18} color="#334155" /> : <ChevronDown size={18} color="#94A3B8" />}
      </Pressable>
      {open && (
        <View style={styles.faqBody}>
          <Text style={styles.faqA}>{answer}</Text>
        </View>
      )}
    </View>
  );
}

export default function SupportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { isAuthenticated } = useAuth();

  // Only the owner's own contact details from Settings; with nothing saved the option is not shown.
  const rawPhone = settings?.supportPhone || "";
  const supportPhoneShort = rawPhone.length > 13 ? rawPhone.slice(0, 13) + "..." : rawPhone;
  const supportEmail = settings?.supportEmail || "";
  const supportEmailShort = supportEmail.length > 12 ? supportEmail.slice(0, 12) + "..." : supportEmail;

  const [ticketOpen, setTicketOpen] = useState(false);
  const [ticketLoading, setTicketLoading] = useState(false);
  const [priorityOpen, setPriorityOpen] = useState(false);
  const [ticket, setTicket] = useState({ subject: "", description: "", priority: "medium" });
  const [faqs, setFaqs] = useState([]);
  const sending = useRef(false);

  const toLogin = (from) => router.push({ pathname: "/login", params: { from } });

  const loadFaqs = useCallback(() => {
    client
      .get("/public/faqs", { params: { category: "Customer", status: "published" } })
      .then((res) => {
        const data = res.data?.result ?? res.data;
        const list = Array.isArray(data?.items) ? data.items : Array.isArray(data?.results) ? data.results : [];
        faqCache = { items: list, at: Date.now() };
        setFaqs(list);
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (faqCache && Date.now() - faqCache.at < FAQ_TTL_MS) setFaqs(faqCache.items);
    else loadFaqs();
  }, [loadFaqs]);
  useLiveRefresh(loadFaqs, { topics: ["content"] });

  const onChat = () => (isAuthenticated ? router.push("/chat") : toLogin("/chat"));
  const onTicket = () => (isAuthenticated ? setTicketOpen(true) : toLogin("/support"));
  const onCall = () => {
    if (!isAuthenticated) return toLogin("/support");
    const cleaned = rawPhone.replace(/[^\d+]/g, "");
    if (cleaned) Linking.openURL(`tel:${cleaned}`).catch(() => toast.error("Could not open the phone app."));
  };
  const onEmail = () => {
    if (!isAuthenticated) return toLogin("/support");
    Linking.openURL(`mailto:${supportEmail}`).catch(() => toast.error("Could not open the mail app."));
  };

  const submitTicket = async () => {
    if (sending.current) return; // block double submit
    if (!ticket.subject.trim() || !ticket.description.trim()) {
      toast.error("Please fill the subject and the description.");
      return;
    }
    sending.current = true;
    setTicketLoading(true);
    try {
      const res = await customerApi.createTicket({ ...ticket, userType: "Customer" });
      if (res.data?.success) {
        toast.success("Ticket raised successfully");
        setTicketOpen(false);
        setTicket({ subject: "", description: "", priority: "medium" });
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || "Failed to create ticket");
    } finally {
      sending.current = false;
      setTicketLoading(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <AccountHeader title="Help & Support" fallback="/profile" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 110, gap: 20 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <View style={styles.grid}>
          <ContactCard emoji="💬" tone={{ bg: "rgba(236,253,245,0.8)", border: "#D1FAE5" }} label="Chat Us" sub="Instant Support" onPress={onChat} />
          <ContactCard emoji="🎫" tone={{ bg: "rgba(255,251,235,0.8)", border: "#FEF3C7" }} label="Raise Ticket" sub="Formal Request" onPress={onTicket} />
          {!!rawPhone && <ContactCard emoji="📞" tone={{ bg: "rgba(255,241,242,0.8)", border: "#FFE4E6" }} label="Call Us" sub={supportPhoneShort} onPress={onCall} />}
          {!!supportEmail && <ContactCard emoji="✉️" tone={{ bg: "rgba(250,245,255,0.8)", border: "#F3E8FF" }} label="Email Us" sub={supportEmailShort} onPress={onEmail} />}
        </View>

        <View>
          <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>
          <View style={{ gap: 12 }}>
            {faqs.length > 0 ? (
              faqs.map((faq, i) => <FAQItem key={faq._id || i} question={faq.question} answer={faq.answer} />)
            ) : (
              <View style={styles.noFaq}><Text style={styles.noFaqText}>No FAQs available right now.</Text></View>
            )}
          </View>
        </View>

        <View style={styles.legal}>
          <Text style={styles.legalTitle}>Legal & Policy</Text>
          <Pressable onPress={() => router.push("/terms-and-conditions")} style={styles.legalRow}>
            <View style={[styles.legalIcon, { backgroundColor: "rgba(238,242,255,0.8)", borderColor: "#E0E7FF" }]}><Text style={{ fontSize: 12 }}>📜</Text></View>
            <Text style={styles.legalText}>Terms & Conditions</Text>
          </Pressable>
          <Pressable onPress={() => router.push("/privacy")} style={styles.legalRow}>
            <View style={[styles.legalIcon, { backgroundColor: "rgba(250,245,255,0.8)", borderColor: "#F3E8FF" }]}><Text style={{ fontSize: 12 }}>🛡️</Text></View>
            <Text style={styles.legalText}>Privacy Policy</Text>
          </Pressable>
        </View>
      </ScrollView>

      <Modal visible={ticketOpen} transparent animationType="fade" onRequestClose={() => (priorityOpen ? setPriorityOpen(false) : !ticketLoading && setTicketOpen(false))} statusBarTranslucent>
        <KeyboardAvoidingView style={styles.overlay} behavior="padding">
          <View style={styles.dialog}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={styles.ticketIcon}><Text style={{ fontSize: 14 }}>🎫</Text></View>
                  <Text style={styles.dialogTitle}>Raise Support Ticket</Text>
                </View>
                <Pressable onPress={() => setTicketOpen(false)} hitSlop={8} style={{ padding: 8 }}><X size={20} color="#94A3B8" /></Pressable>
              </View>

              <Text style={styles.label}>Subject</Text>
              <TextInput
                style={styles.input}
                value={ticket.subject}
                onChangeText={(v) => setTicket((t) => ({ ...t, subject: v }))}
                placeholder="Brief title of your issue"
                placeholderTextColor="#94A3B8"
                returnKeyType="next"
              />

              <Text style={[styles.label, { marginTop: 16 }]}>Priority</Text>
              <Pressable onPress={() => setPriorityOpen((o) => !o)} style={[styles.input, { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }]}>
                <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" }}>{PRIORITIES.find(([v]) => v === ticket.priority)?.[1]}</Text>
                <ChevronDown size={16} color="#94A3B8" />
              </Pressable>
              {priorityOpen && (
                <View style={styles.options}>
                  {PRIORITIES.map(([v, label]) => (
                    <Pressable key={v} onPress={() => { setTicket((t) => ({ ...t, priority: v })); setPriorityOpen(false); }} style={[styles.option, ticket.priority === v && { backgroundColor: "#F5F5FF" }]}>
                      <Text style={styles.optionText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <Text style={[styles.label, { marginTop: 16 }]}>Description</Text>
              <TextInput
                style={[styles.input, { height: 100, textAlignVertical: "top", fontFamily: fonts.medium }]}
                value={ticket.description}
                onChangeText={(v) => setTicket((t) => ({ ...t, description: v }))}
                placeholder="Please explain your issue in detail..."
                placeholderTextColor="#94A3B8"
                multiline
              />

              <View style={{ flexDirection: "row", gap: 12, paddingTop: 16 }}>
                <Pressable onPress={() => setTicketOpen(false)} style={[styles.btn, { backgroundColor: "#F1F5F9" }]}>
                  <Text style={[styles.btnText, { color: "#334155" }]}>Cancel</Text>
                </Pressable>
                <Pressable onPress={submitTicket} disabled={ticketLoading} style={[styles.btn, { backgroundColor: "#6666FF", flexDirection: "row", gap: 8 }, ticketLoading && { opacity: 0.6 }]}>
                  {ticketLoading ? <ActivityIndicator size="small" color="#fff" /> : <><Send size={16} color="#fff" /><Text style={[styles.btnText, { color: "#fff" }]}>Submit Ticket</Text></>}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F4F8" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  contact: { width: "47.8%", backgroundColor: "#fff", padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center", gap: 8 },
  contactBadge: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  contactLabel: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" },
  contactSub: { fontFamily: fonts.semibold, fontSize: 10, color: "#64748B", maxWidth: 120, marginTop: -6 },
  sectionTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#1E293B", marginBottom: 12, paddingHorizontal: 4 },
  faq: { backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#E2E8F0", overflow: "hidden" },
  faqHead: { paddingHorizontal: 20, paddingVertical: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  faqQ: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: "#1E293B" },
  faqBody: { paddingHorizontal: 20, paddingBottom: 16, backgroundColor: "rgba(248,250,252,0.5)" },
  faqA: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 22, color: "#64748B" },
  noFaq: { backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", paddingHorizontal: 20, paddingVertical: 16 },
  noFaqText: { fontFamily: fonts.medium, fontSize: 14, color: "#94A3B8", textAlign: "center" },
  legal: { backgroundColor: "#fff", borderRadius: 16, padding: 16, borderWidth: 1, borderColor: "#F1F5F9", gap: 12 },
  legalTitle: { fontFamily: fonts.bold, fontSize: 11, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.8 },
  legalRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  legalIcon: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  legalText: { fontFamily: fonts.bold, fontSize: 14, color: "#334155" },
  overlay: { flex: 1, backgroundColor: "rgba(15,23,42,0.4)", alignItems: "center", justifyContent: "center", padding: 16 },
  dialog: { backgroundColor: "#fff", borderRadius: 24, padding: 24, width: "100%", maxWidth: 512, maxHeight: "92%", borderWidth: 1, borderColor: "#F1F5F9" },
  ticketIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FEF3C7", alignItems: "center", justifyContent: "center" },
  dialogTitle: { fontFamily: fonts.extrabold, fontSize: 18, color: "#0F172A" },
  label: { fontFamily: fonts.bold, fontSize: 12, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 },
  input: { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 12, fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" },
  options: { marginTop: 4, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 12, overflow: "hidden", backgroundColor: "#fff" },
  option: { paddingHorizontal: 16, paddingVertical: 12 },
  optionText: { fontFamily: fonts.bold, fontSize: 14, color: "#1E293B" },
  btn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  btnText: { fontFamily: fonts.bold, fontSize: 14 },
});
