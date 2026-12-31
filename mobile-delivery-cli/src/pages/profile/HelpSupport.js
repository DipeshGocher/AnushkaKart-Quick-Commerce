import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import TextInput from "../../components/TextInput";
import { useRouter } from "../../navigation/router";
import { AlertCircle, ArrowLeft, ChevronDown, ChevronUp, Headphones, HelpCircle, MessageSquare, PhoneCall, RefreshCw, Search, Send, X } from "lucide-react-native";
import Page from "../../components/Page";
import SubHeader from "../../components/SubHeader";
import { Card } from "../../components/ui";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { useSettings } from "../../settings/SettingsContext";
import { joinTicketRoom, leaveTicketRoom, onTicketMessage } from "../../realtime/orderSocket";
import { toast } from "../../utils/toast";
import { apiMessage } from "../../utils/format";
import { colors, fonts } from "../../theme";
import useLiveRefresh from "../../live/useLiveRefresh";
import SlideModal from "../../components/SlideModal";

const ISSUE_CATEGORIES = ["Order Delivery Issue", "Payout / Cash Query", "App or GPS Glitch", "Customer Dispute", "Accident / Safety Help", "Other Assistance"];

const DEFAULT_FAQS = [
  { question: "How do I change my bank account details?", answer: "Go to Profile > Bank Account and submit your new IFSC, Account Number, and passbook/cheque photo. Our operations team will verify it within 24 hours." },
  { question: "What if I can't find the customer's delivery location?", answer: "Use the in-app map navigation first. If you still cannot locate the door, use the 'Call Customer' button directly from the active order screen. If unanswered after 3 attempts, inform Admin via Chat Support." },
  { question: "How is my delivery payout calculated?", answer: "Payouts include base fare + distance pay per kilometer + surge or peak incentives. You can view complete per-order fare breakdown anytime in the Earnings tab." },
  { question: "What should I do in case of an accident or emergency?", answer: "Immediately open the Emergency & Safety page and hold the red SOS button for 1.5 seconds. Your exact GPS coordinates will be sent to Admin and our response team will dispatch help." },
];

const listFrom = (res) => {
  const d = res.data;
  if (Array.isArray(d?.results)) return d.results;
  if (Array.isArray(d?.result)) return d.result;
  if (Array.isArray(d)) return d;
  return [];
};

function StatusBadge({ status }) {
  const st = String(status || "").toLowerCase();
  const [bg, fg, bd, label] =
    st === "open" ? ["#FEF3C7", "#B45309", "#FDE68A", "Open"]
    : st === "processing" || st === "in_progress" ? ["#DBEAFE", "#1D4ED8", "#BFDBFE", "In Progress"]
    : st === "closed" || st === "resolved" ? ["#D1FAE5", "#047857", "#A7F3D0", "Resolved"]
    : [colors.slate100, colors.slate700, colors.slate100, status];
  return (
    <View style={{ backgroundColor: bg, borderColor: bd, borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: fg }}>{label}</Text>
    </View>
  );
}

export default function HelpSupport() {
  const router = useRouter();
  const { settings } = useSettings();
  const { user } = useAuth();
  const supportPhone = settings?.supportPhone || settings?.phone || "18001234567";

  const [faqs, setFaqs] = useState([]);
  const [faqsLoading, setFaqsLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openIndex, setOpenIndex] = useState(null);
  const [modal, setModal] = useState(false);
  const [tab, setTab] = useState("new");
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [active, setActive] = useState(null);

  const fetchFaqs = useCallback(async (quiet) => {
    try {
      if (quiet !== true) setFaqsLoading(true);
      const res = await deliveryApi.getFaqs({ category: "Delivery", status: "published" });
      const data = res.data?.result ?? res.data;
      const list = Array.isArray(data?.items) ? data.items : Array.isArray(data?.results) ? data.results : Array.isArray(data) ? data : [];
      setFaqs(list.length > 0 ? list : DEFAULT_FAQS);
    } catch {
      if (quiet !== true) setFaqs(DEFAULT_FAQS);
    } finally {
      setFaqsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFaqs();
  }, [fetchFaqs]);
  useLiveRefresh(() => fetchFaqs(true), { topics: ["content"] });

  const activeId = active?._id;
  const fetchTickets = useCallback(async () => {
    try {
      setLoadingTickets(true);
      const res = await deliveryApi.getMyTickets();
      const list = listFrom(res);
      setTickets(list);
      setActive((cur) => (cur?._id ? list.find((t) => t._id === cur._id) || cur : cur));
    } catch {
      /* silent, like the web */
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    if (modal) fetchTickets();
  }, [modal, fetchTickets]);

  // live chat messages for the open ticket
  useEffect(() => {
    if (!activeId) return undefined;
    joinTicketRoom(activeId);
    const off = onTicketMessage((payload) => {
      if (payload?.ticketId && String(payload.ticketId) === String(activeId)) {
        setActive((prev) => {
          if (!prev || prev._id !== activeId) return prev;
          const exists = prev.messages?.some((m) => m._id === payload.message?._id || (m.createdAt === payload.message?.createdAt && m.text === payload.message?.text));
          return exists ? prev : { ...prev, messages: [...(prev.messages || []), payload.message] };
        });
        fetchTickets();
      }
    });
    return () => {
      leaveTicketRoom(activeId);
      off?.();
    };
  }, [activeId, fetchTickets]);

  const call = () => {
    toast.success(`Calling Support Desk: ${supportPhone}`);
    Linking.openURL(`tel:${supportPhone}`).catch(() => {});
  };
  const openChat = () => {
    setModal(true);
    setTab(tickets.length > 0 ? "list" : "new");
  };
  const closeChat = () => {
    setModal(false);
    setActive(null);
  };

  const shown = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return faqs;
    return faqs.filter((f) => f.question?.toLowerCase().includes(q) || f.answer?.toLowerCase().includes(q));
  }, [faqs, query]);

  return (
    <Page
      header={<SubHeader title="Help & Support" />}
      bg="#f1f4f8"
    >
      <View style={{ padding: 16, gap: 24 }}>
        <View style={{ flexDirection: "row", gap: 16 }}>
          <Pressable onPress={openChat} style={s.chan} accessibilityRole="button">
            <View style={[s.chanIcon, { backgroundColor: "#EEF2FF", borderColor: "rgba(224,231,255,0.6)" }]}><MessageSquare size={24} color="#4F46E5" /></View>
            <Text style={s.chanTitle}>Chat Support</Text>
            <Text style={s.chanSub}>{tickets.some((t) => String(t.status).toLowerCase() !== "closed") ? "Active ticket open" : "Raise ticket & chat"}</Text>
            <View style={[s.chanTag, { backgroundColor: "rgba(238,242,255,0.8)" }]}><Text style={[s.chanTagText, { color: "#4F46E5" }]}>Tap to Open</Text></View>
          </Pressable>
          <Pressable onPress={call} style={s.chan} accessibilityRole="button">
            <View style={[s.chanIcon, { backgroundColor: "#ECFDF5", borderColor: "rgba(209,250,229,0.6)" }]}><PhoneCall size={24} color="#059669" /></View>
            <Text style={s.chanTitle}>Call Support</Text>
            <Text style={[s.chanSub, { fontFamily: fonts.medium }]}>{supportPhone}</Text>
            <View style={[s.chanTag, { backgroundColor: "rgba(236,253,245,0.8)" }]}><Text style={[s.chanTagText, { color: "#059669" }]}>1-Tap Dial</Text></View>
          </Pressable>
        </View>

        <View style={{ gap: 12 }}>
          <View style={s.faqHead}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
              <HelpCircle size={18} color={colors.primary} />
              <Text style={s.faqTitle}>Frequently Asked Questions</Text>
            </View>
            <Pressable onPress={fetchFaqs} style={{ padding: 4 }} accessibilityRole="button" accessibilityLabel="Refresh FAQs">
              {faqsLoading ? <ActivityIndicator size="small" color="#9CA3AF" /> : <RefreshCw size={14} color="#9CA3AF" />}
            </Pressable>
          </View>

          <View style={s.search}>
            <Search size={16} color="#9CA3AF" />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search rider questions & answers..." placeholderTextColor="#9CA3AF" style={s.searchInput} />
            {query ? <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityLabel="Clear"><X size={14} color="#9CA3AF" /></Pressable> : null}
          </View>

          {faqsLoading ? (
            <View style={{ gap: 8 }}>{[1, 2, 3].map((n) => <View key={n} style={s.skel} />)}</View>
          ) : shown.length > 0 ? (
            <View style={{ gap: 10 }}>
              {shown.map((faq, i) => (
                <Card key={faq._id || i} style={s.faq}>
                  <Pressable onPress={() => setOpenIndex(openIndex === i ? null : i)} style={s.faqRow} accessibilityRole="button" accessibilityState={{ expanded: openIndex === i }}>
                    <Text style={s.faqQ}>{faq.question}</Text>
                    {openIndex === i ? <ChevronUp size={16} color={colors.primary} /> : <ChevronDown size={16} color="#9CA3AF" />}
                  </Pressable>
                  {openIndex === i ? <View style={s.faqAns}><Text style={s.faqA}>{faq.answer}</Text></View> : null}
                </Card>
              ))}
            </View>
          ) : (
            <View style={s.noFaq}><Text style={s.noFaqText}>No matching questions found for "{query}". Try a different keyword or tap Chat Support above.</Text></View>
          )}
        </View>

        <View style={s.emerg}>
          <View style={s.emIcon}><AlertCircle size={20} color="#E11D48" /></View>
          <Text style={s.emText}>
            <Text style={{ fontFamily: fonts.bold, color: "#881337" }}>Life-Threatening Emergency?{"\n"}</Text>
            Use the <Text style={{ fontFamily: fonts.bold, textDecorationLine: "underline" }} onPress={() => router.push("/profile/safety-privacy")}>Emergency & Safety SOS button</Text> or dial 112 directly.
          </Text>
        </View>
      </View>

      <TicketModal
        visible={modal}
        onClose={closeChat}
        tab={tab}
        setTab={setTab}
        tickets={tickets}
        loading={loadingTickets}
        active={active}
        setActive={setActive}
        refresh={fetchTickets}
        userName={user?.name}
      />
    </Page>
  );
}

function TicketModal({ visible, onClose, tab, setTab, tickets, loading, active, setActive, refresh, userName }) {
  const [category, setCategory] = useState(ISSUE_CATEGORIES[0]);
  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState("medium");
  const [description, setDescription] = useState("");
  const [reply, setReply] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sending, setSending] = useState(false);
  const chatRef = useRef(null);

  const msgCount = active?.messages?.length || 0;
  useEffect(() => {
    if (msgCount) setTimeout(() => chatRef.current?.scrollToEnd?.({ animated: true }), 50);
  }, [msgCount]);

  const create = async () => {
    if (submitting) return;
    const finalSubject = subject.trim() || `${category} - ${userName || "Rider"}`;
    if (!description.trim()) return toast.error("Please explain your issue in the message box");
    try {
      setSubmitting(true);
      const res = await deliveryApi.createTicket({ subject: finalSubject, description: description.trim(), priority, userType: "Delivery" });
      if (res.data?.success || res.status === 201 || res.status === 200) {
        toast.success("Ticket raised successfully! Admin alerted.");
        const created = res.data?.result || res.data?.data || res.data;
        setDescription("");
        setSubject("");
        await refresh();
        if (created?._id) setActive(created);
        else setTab("list");
      }
    } catch (e) {
      toast.error(apiMessage(e, "Failed to create support ticket"));
    } finally {
      setSubmitting(false);
    }
  };

  const send = async () => {
    if (sending || !reply.trim() || !active?._id) return;
    const text = reply.trim();
    try {
      setSending(true);
      setReply("");
      const res = await deliveryApi.replyToTicket(active._id, { text, isAdmin: false });
      if (res.data?.success || res.status === 200) {
        const updated = res.data?.result || res.data;
        if (updated?._id) setActive(updated);
        refresh();
      }
    } catch (e) {
      setReply(text);
      toast.error(apiMessage(e, "Failed to send reply"));
    } finally {
      setSending(false);
    }
  };

  const closed = String(active?.status).toLowerCase() === "closed";

  return (
    <SlideModal dim="rgba(15,23,42,0.6)" visible={visible} transparent onRequestClose={() => (active ? setActive(null) : onClose())} statusBarTranslucent>
      <View style={m.back}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ width: "100%", maxHeight: "90%" }}>
          <View style={m.sheet}>
            <View style={m.top}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                {active ? (
                  <Pressable onPress={() => setActive(null)} style={{ padding: 4 }} accessibilityRole="button" accessibilityLabel="Back"><ArrowLeft size={18} color="#6B7280" /></Pressable>
                ) : (
                  <View style={m.hIcon}><Headphones size={18} color="#4F46E5" /></View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={m.title} numberOfLines={1}>{active ? `Ticket #${String(active._id).slice(-6).toUpperCase()}` : "Rider Support & Tickets"}</Text>
                  <Text style={m.sub} numberOfLines={1}>{active ? active.subject : "Admin Desk Direct Connected"}</Text>
                </View>
              </View>
              <Pressable onPress={onClose} style={{ padding: 6 }} accessibilityRole="button" accessibilityLabel="Close"><X size={20} color="#9CA3AF" /></Pressable>
            </View>

            {!active ? (
              <View style={m.tabs}>
                <Pressable onPress={() => setTab("new")} style={[m.tab, tab === "new" && m.tabOn]} accessibilityRole="tab"><Text style={[m.tabText, tab === "new" && { color: colors.primary }]}>+ Raise New Ticket</Text></Pressable>
                <Pressable onPress={() => setTab("list")} style={[m.tab, tab === "list" && m.tabOn]} accessibilityRole="tab">
                  <Text style={[m.tabText, tab === "list" && { color: colors.primary }]}>My Tickets</Text>
                  {tickets.length > 0 ? <View style={m.cnt}><Text style={m.cntText}>{tickets.length}</Text></View> : null}
                </Pressable>
              </View>
            ) : null}

            <ScrollView ref={chatRef} style={{ flexShrink: 1 }} contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
              {active ? (
                <View style={{ gap: 16 }}>
                  <View style={m.statusBar}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                      <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF" }}>Status:</Text>
                      <StatusBadge status={active.status} />
                    </View>
                    <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: "#9CA3AF" }}>Priority: <Text style={{ fontFamily: fonts.bold, color: "#374151", textTransform: "capitalize" }}>{active.priority || "Normal"}</Text></Text>
                  </View>
                  <View style={{ gap: 12, minHeight: 220 }}>
                    {active.messages && active.messages.length > 0 ? (
                      active.messages.map((msg, i) => {
                        const admin = msg.isAdmin || msg.senderType === "Admin";
                        return (
                          <View key={msg._id || i} style={{ alignItems: admin ? "flex-start" : "flex-end" }}>
                            <View style={{ flexDirection: "row", gap: 4, marginBottom: 4, paddingHorizontal: 4 }}>
                              <Text style={{ fontFamily: fonts.bold, fontSize: 10, color: "#6B7280" }}>{admin ? "Admin Desk" : "You (Rider)"}</Text>
                              <Text style={{ fontFamily: fonts.regular, fontSize: 9, color: "#9CA3AF" }}>{msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}</Text>
                            </View>
                            <View style={[m.bubble, admin ? m.bubbleA : m.bubbleU]}>
                              <Text style={{ fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: admin ? "#1F2937" : "#fff" }}>{msg.text}</Text>
                            </View>
                          </View>
                        );
                      })
                    ) : (
                      <Text style={m.empty}>Ticket opened. An admin will respond shortly.</Text>
                    )}
                  </View>
                </View>
              ) : tab === "new" ? (
                <View style={{ gap: 16 }}>
                  <View>
                    <Text style={m.label}>Issue Category</Text>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {ISSUE_CATEGORIES.map((cat) => (
                        <Pressable key={cat} onPress={() => { setCategory(cat); if (!subject) setSubject(cat); }} style={[m.cat, category === cat && { backgroundColor: colors.primary }]} accessibilityRole="button" accessibilityState={{ selected: category === cat }}>
                          <Text style={[m.catText, category === cat && { color: "#fff", fontFamily: fonts.bold }]}>{cat}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                  <View>
                    <Text style={m.label}>Subject / Brief Title</Text>
                    <TextInput value={subject} onChangeText={setSubject} placeholder={`e.g. ${category}`} placeholderTextColor="#9CA3AF" style={m.input} maxLength={120} />
                  </View>
                  <View>
                    <Text style={m.label}>Priority Level</Text>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {[["low", "Low"], ["medium", "Medium"], ["urgent", "Urgent"]].map(([id, label]) => {
                        const on = priority === id;
                        const urgent = id === "urgent";
                        return (
                          <Pressable key={id} onPress={() => setPriority(id)} style={[m.pri, on && (urgent ? { backgroundColor: "#FFF1F2", borderColor: "#FDA4AF" } : { backgroundColor: "rgba(102,102,255,0.1)", borderColor: colors.primary })]} accessibilityRole="button">
                            <Text style={[m.priText, on && { color: urgent ? "#BE123C" : colors.primary, fontFamily: fonts.extrabold }]}>{label}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                  <View>
                    <Text style={m.label}>Describe What Happened</Text>
                    <TextInput value={description} onChangeText={setDescription} placeholder="Explain the order number, customer issue, or payout question in detail..." placeholderTextColor="#9CA3AF" multiline style={[m.input, { minHeight: 96 }]} textAlignVertical="top" maxLength={2000} />
                  </View>
                  <Pressable onPress={create} disabled={submitting} style={[m.submit, submitting && { opacity: 0.6 }]} accessibilityRole="button">
                    {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Send size={14} color="#fff" />}
                    <Text style={m.submitText}>{submitting ? "Submitting Ticket..." : "Send Alert to Admin"}</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {loading ? (
                    <View style={{ gap: 8 }}>{[1, 2].map((n) => <View key={n} style={[s.skel, { height: 64 }]} />)}</View>
                  ) : tickets.length > 0 ? (
                    tickets.map((t) => (
                      <Pressable key={t._id} onPress={() => setActive(t)} style={m.ticket} accessibilityRole="button">
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                          <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: "#111827" }}>#{String(t._id).slice(-6).toUpperCase()}</Text>
                          <StatusBadge status={t.status} />
                        </View>
                        <Text style={{ fontFamily: fonts.semibold, fontSize: 12, color: "#1F2937", marginVertical: 8 }} numberOfLines={1}>{t.subject}</Text>
                        <View style={m.tFoot}>
                          <Text style={{ fontFamily: fonts.regular, fontSize: 11, color: "#9CA3AF" }}>{t.createdAt ? new Date(t.createdAt).toLocaleDateString() : ""}</Text>
                          <Text style={{ fontFamily: fonts.bold, fontSize: 11, color: colors.primary }}>{t.messages?.length || 0} messages • View Chat →</Text>
                        </View>
                      </Pressable>
                    ))
                  ) : (
                    <View style={{ alignItems: "center", paddingVertical: 48, gap: 8 }}>
                      <MessageSquare size={32} color="#D1D5DB" />
                      <Text style={{ fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF" }}>No support tickets raised yet.</Text>
                      <Pressable onPress={() => setTab("new")} accessibilityRole="button"><Text style={{ fontFamily: fonts.bold, fontSize: 12, color: colors.primary }}>+ Raise Your First Ticket</Text></Pressable>
                    </View>
                  )}
                </View>
              )}
            </ScrollView>

            {active ? (
              <View style={m.inputBar}>
                {closed ? (
                  <View style={m.closed}><Text style={m.closedText}>This ticket has been marked resolved by Admin.</Text></View>
                ) : (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <TextInput value={reply} onChangeText={setReply} placeholder="Type reply to Admin..." placeholderTextColor="#9CA3AF" style={[m.input, { flex: 1 }]} returnKeyType="send" onSubmitEditing={send} />
                    <Pressable onPress={send} disabled={sending || !reply.trim()} style={[m.sendBtn, (sending || !reply.trim()) && { opacity: 0.5 }]} accessibilityRole="button" accessibilityLabel="Send"><Send size={16} color="#fff" /></Pressable>
                  </View>
                )}
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </SlideModal>
  );
}

const s = StyleSheet.create({
  chan: { flex: 1, backgroundColor: "#fff", borderRadius: 16, borderLeftWidth: 4, borderLeftColor: "#F97316", padding: 16, alignItems: "center", elevation: 1 },
  chanIcon: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 8, borderWidth: 1 },
  chanTitle: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
  chanSub: { fontFamily: fonts.regular, fontSize: 11, color: "#6B7280", marginTop: 2, textAlign: "center" },
  chanTag: { marginTop: 8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  chanTagText: { fontFamily: fonts.bold, fontSize: 10 },
  faqHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  faqTitle: { fontFamily: fonts.bold, fontSize: 16, color: "#111827", flexShrink: 1 },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 12, paddingHorizontal: 14 },
  searchInput: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: "#111827", paddingVertical: 10 },
  skel: { height: 56, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#F3F4F6" },
  faq: { overflow: "hidden", borderLeftWidth: 4, borderLeftColor: "#F97316", borderWidth: 1, borderColor: "#F3F4F6" },
  faqRow: { padding: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  faqQ: { flex: 1, fontFamily: fonts.semibold, fontSize: 13, lineHeight: 19, color: "#1F2937" },
  faqAns: { backgroundColor: "rgba(248,250,252,0.7)", borderTopWidth: 1, borderTopColor: colors.slate100, padding: 14 },
  faqA: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 19, color: "#4B5563" },
  noFaq: { padding: 24, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#F3F4F6" },
  noFaqText: { textAlign: "center", fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF" },
  emerg: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: "rgba(255,241,242,0.8)", borderWidth: 1, borderColor: "rgba(254,205,211,0.7)", borderRadius: 16 },
  emIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "#FFE4E6", alignItems: "center", justifyContent: "center" },
  emText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, lineHeight: 18, color: "#BE123C" },
});

const m = StyleSheet.create({
  back: { flex: 1, backgroundColor: "transparent", justifyContent: "flex-end" },
  sheet: { backgroundColor: "#fff", borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden", maxHeight: "100%" },
  top: { padding: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
  hIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#EEF2FF", alignItems: "center", justifyContent: "center" },
  title: { fontFamily: fonts.bold, fontSize: 14, color: "#111827" },
  sub: { fontFamily: fonts.regular, fontSize: 11, color: "#6B7280" },
  tabs: { flexDirection: "row", gap: 4, padding: 6, backgroundColor: "rgba(248,250,252,0.7)", borderBottomWidth: 1, borderBottomColor: "#F3F4F6" },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 12, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 },
  tabOn: { backgroundColor: "#fff", elevation: 1 },
  tabText: { fontFamily: fonts.bold, fontSize: 12, color: "#6B7280" },
  cnt: { width: 16, height: 16, borderRadius: 8, backgroundColor: "rgba(102,102,255,0.1)", alignItems: "center", justifyContent: "center" },
  cntText: { fontFamily: fonts.bold, fontSize: 10, color: colors.primary },
  label: { fontFamily: fonts.bold, fontSize: 12, color: "#374151", marginBottom: 6 },
  cat: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, backgroundColor: colors.slate100 },
  catText: { fontFamily: fonts.medium, fontSize: 12, color: "#4B5563" },
  input: { backgroundColor: colors.slate50, borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontFamily: fonts.regular, fontSize: 12, color: "#111827" },
  pri: { flex: 1, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: "#E5E7EB", backgroundColor: "#fff", alignItems: "center" },
  priText: { fontFamily: fonts.bold, fontSize: 12, color: "#6B7280" },
  submit: { paddingVertical: 12, borderRadius: 12, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontFamily: fonts.bold, fontSize: 12, color: "#fff" },
  ticket: { padding: 14, backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5E7EB", borderRadius: 16 },
  tFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderTopColor: "#F9FAFB", paddingTop: 8 },
  statusBar: { padding: 12, backgroundColor: colors.slate50, borderRadius: 12, borderWidth: 1, borderColor: colors.slate100, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bubble: { padding: 12, borderRadius: 16, maxWidth: "85%" },
  bubbleA: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#E5E7EB", borderTopLeftRadius: 2 },
  bubbleU: { backgroundColor: colors.primary, borderTopRightRadius: 2 },
  empty: { textAlign: "center", paddingVertical: 32, fontFamily: fonts.regular, fontSize: 12, color: "#9CA3AF" },
  inputBar: { padding: 12, borderTopWidth: 1, borderTopColor: "#F3F4F6", backgroundColor: "#fff" },
  closed: { padding: 10, backgroundColor: "#F9FAFB", borderRadius: 12 },
  closedText: { textAlign: "center", fontFamily: fonts.medium, fontSize: 12, color: "#6B7280" },
  sendBtn: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
});
