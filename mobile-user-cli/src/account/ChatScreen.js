import { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, FlatList, Modal, StyleSheet, KeyboardAvoidingView, Platform, BackHandler, Linking } from "react-native";
import TextInput from "../components/TextInput";
import { Image } from "../components/Img";
import { useRouter } from "../navigation/router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, Send, Phone, Paperclip, Smile } from "lucide-react-native";
import { useAuth } from "../auth/AuthContext";
import { useSettings } from "../settings/SettingsContext";
import { customerApi } from "../api/customerApi";
import { joinTicketRoom, leaveTicketRoom, onTicketMessage } from "../realtime/orderSocket";
import { pickImages, takePhoto, fileField } from "../utils/pickImages";
import { toast } from "../utils/toast";
import { fonts } from "../theme";

// Port of customer/pages/ChatPage.jsx: support chat = the customer's latest open ticket, live over the socket.
// Login required: wrap with RequireAuth in the route file. No bottom bar here (same as the web).
const EMOJIS = ["😀", "😂", "😍", "🥺", "😎", "😭", "😡", "👍", "👎", "🎉", "❤️", "🔥", "✅", "❌", "👋", "🙏", "👀", "💯", "💩", "🤡"];

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const h = date.getHours();
  return `${String(h % 12 || 12).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")} ${h >= 12 ? "PM" : "AM"}`;
}

function normalizeTicketMessages(rawMessages = []) {
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  return list.map((m, idx) => {
    const createdAt = m?.createdAt || null;
    return {
      id: m?._id || m?.id || `${createdAt || Date.now()}-${idx}`,
      text: m?.text || "",
      mediaUrl: m?.mediaUrl || "",
      mediaType: m?.mediaType || "",
      sender: m?.isAdmin ? "support" : "user",
      createdAt,
      time: formatTime(createdAt),
    };
  });
}

function mergeIncomingMessage(prev, incoming) {
  const next = Array.isArray(prev) ? prev : [];
  if (!incoming) return next;
  const last = next[next.length - 1];
  if (
    last &&
    last.text === incoming.text &&
    String(last.mediaUrl || "") === String(incoming.mediaUrl || "") &&
    last.sender === incoming.sender &&
    (last.createdAt && incoming.createdAt ? last.createdAt === incoming.createdAt : true)
  ) {
    return next;
  }
  return [...next, incoming];
}

const welcome = (appName) => [
  { id: "welcome-1", text: `Hi there! 👋 Welcome to ${appName} Support.`, sender: "support", time: "" },
  { id: "welcome-2", text: "Send a message and an admin will reply here.", sender: "support", time: "" },
];

export default function ChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const { token } = useAuth();

  const appName = settings?.appName || "App";
  const [logoFailed, setLogoFailed] = useState(false);
  const brandLogoUrl = String(settings?.logoUrl || settings?.faviconUrl || "").trim();
  const supportPhone = String(settings?.supportPhone || "").trim();
  const supportPhoneSanitized = supportPhone ? supportPhone.replace(/(?!^\+)[^\d]/g, "") : "";

  const appInitials = useMemo(() => {
    const words = String(appName || "App").trim().split(/\s+/).filter(Boolean);
    const first = (words[0] || "A")[0] || "A";
    const second = (words[1] || words[0] || "S")[0] || "S";
    return `${String(first).toUpperCase()}${String(second).toUpperCase()}`;
  }, [appName]);

  const [ticketId, setTicketId] = useState(null);
  const ticketIdRef = useRef(null);
  const [messages, setMessages] = useState(() => welcome(appName));
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const sendingRef = useRef(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [showAttach, setShowAttach] = useState(false);
  const [selectedImage, setSelectedImage] = useState(null); // { uri, name, type }
  const listRef = useRef(null);

  useEffect(() => {
    ticketIdRef.current = ticketId;
  }, [ticketId]);

  // Android back: close the emoji / attachment menu first.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (showAttach) {
        setShowAttach(false);
        return true;
      }
      if (showEmoji) {
        setShowEmoji(false);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [showAttach, showEmoji]);

  useEffect(() => {
    if (!token) return undefined;
    let mounted = true;
    (async () => {
      try {
        setIsLoading(true);
        const res = await customerApi.getMyTickets();
        const raw = res?.data?.result;
        const tickets = Array.isArray(raw) ? raw : Array.isArray(res?.data?.results) ? res.data.results : [];
        const active = tickets.find((t) => String(t?.status || "").toLowerCase() !== "closed") || tickets[0] || null;
        if (!mounted) return;
        if (active?._id) {
          setTicketId(active._id);
          ticketIdRef.current = active._id;
          joinTicketRoom(active._id);
          setMessages(normalizeTicketMessages(active.messages));
        } else {
          setTicketId(null);
          setMessages(welcome(appName));
        }
      } catch {
        if (mounted) toast.error("Failed to load support chat");
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
      const current = ticketIdRef.current;
      if (current) leaveTicketRoom(current);
    };
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!token) return undefined;
    const off = onTicketMessage((payload) => {
      const current = ticketIdRef.current;
      if (!current) return;
      if (String(payload?.ticketId || "") !== String(current)) return;
      const incoming = {
        id: payload?.message?._id || payload?.message?.id || `${payload?.message?.createdAt || Date.now()}`,
        text: payload?.message?.text || "",
        mediaUrl: payload?.message?.mediaUrl || "",
        mediaType: payload?.message?.mediaType || "",
        sender: payload?.message?.isAdmin ? "support" : "user",
        createdAt: payload?.message?.createdAt || null,
        time: formatTime(payload?.message?.createdAt),
      };
      setMessages((prev) => mergeIncomingMessage(prev, incoming));
    });
    return () => off();
  }, [token]);

  useEffect(() => {
    const t = setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(t);
  }, [messages, selectedImage]);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace("/support"));

  const attachFromCamera = async () => {
    setShowAttach(false);
    try {
      const f = await takePhoto();
      if (f) setSelectedImage(f);
    } catch (e) {
      toast.error(e?.code === "camera-denied" ? "Camera permission is needed to take a photo." : e?.code === "too-big" ? "That photo is too big (max 10 MB)." : "Could not open the camera.");
    }
  };
  const attachFromGallery = async () => {
    setShowAttach(false);
    try {
      const files = await pickImages({ limit: 1 });
      if (files.tooBig?.length) toast.error("That photo is too big (max 10 MB).");
      if (files[0]) setSelectedImage(files[0]);
    } catch {
      toast.error("Could not open your photos.");
    }
  };

  const handleSend = async () => {
    const text = String(inputText || "").trim();
    if (!text && !selectedImage) return;
    if (sendingRef.current) return; // block double submit (a write is never retried automatically)
    sendingRef.current = true;
    try {
      setIsSending(true);
      setShowEmoji(false);

      let mediaUrl = "";
      if (selectedImage) {
        const uploadForm = new FormData();
        uploadForm.append("file", fileField(selectedImage));
        const uploadRes = await customerApi.uploadMedia(uploadForm);
        mediaUrl = uploadRes.data?.result?.url || uploadRes.data?.data?.url || uploadRes.data?.url || "";
        if (!mediaUrl) throw new Error("Failed to upload image");
      }

      if (!ticketIdRef.current) {
        const res = await customerApi.createTicket({
          subject: "Support Chat",
          description: text || (mediaUrl ? "Sent an image" : ""),
          priority: "medium",
          userType: "Customer",
          mediaUrl,
          mediaType: mediaUrl ? "image" : "",
          mimeType: selectedImage?.type || "",
        });
        const ticket = res?.data?.result;
        if (ticket?._id) {
          setTicketId(ticket._id);
          ticketIdRef.current = ticket._id;
          joinTicketRoom(ticket._id);
          setMessages(normalizeTicketMessages(ticket.messages));
        }
      } else {
        const res = await customerApi.replyTicket(ticketIdRef.current, text, {
          mediaUrl,
          mediaType: mediaUrl ? "image" : "",
          mimeType: selectedImage?.type || "",
        });
        const ticket = res?.data?.result;
        if (ticket?.messages) setMessages(normalizeTicketMessages(ticket.messages));
      }

      setInputText("");
      setSelectedImage(null);
    } catch {
      toast.error("Failed to send message");
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  const callSupport = () => {
    if (!supportPhoneSanitized) return toast.info("Support number not configured");
    Linking.openURL(`tel:${supportPhoneSanitized}`).catch(() => toast.error("Could not open the phone app."));
  };

  const renderItem = ({ item: msg }) => {
    const mine = msg.sender === "user";
    return (
      <View style={{ alignItems: mine ? "flex-end" : "flex-start" }}>
        <View style={{ maxWidth: "80%", alignItems: mine ? "flex-end" : "flex-start" }}>
          <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
            {!!msg.mediaUrl && <Image source={{ uri: msg.mediaUrl }} style={styles.media} contentFit="cover" />}
            {!!msg.text && <Text style={[styles.msgText, { color: mine ? "#fff" : "#334155" }, !!msg.mediaUrl && { marginTop: 8 }]}>{msg.text}</Text>}
          </View>
          {!!msg.time && <Text style={styles.time}>{msg.time}</Text>}
        </View>
      </View>
    );
  };

  const canSend = !!String(inputText || "").trim() && !isSending;

  return (
    <KeyboardAvoidingView style={[styles.root, { paddingTop: insets.top }]} behavior="padding">
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Pressable onPress={goBack} hitSlop={6} style={styles.back} accessibilityLabel="Back">
            <ChevronLeft size={24} color="#475569" />
          </Pressable>
          <View>
            <View style={styles.logo}>
              {brandLogoUrl && !logoFailed ? (
                <Image source={{ uri: brandLogoUrl }} style={{ width: "100%", height: "100%", backgroundColor: "#fff" }} contentFit="contain" onError={() => setLogoFailed(true)} />
              ) : (
                <Text style={styles.logoText}>{appInitials}</Text>
              )}
            </View>
            <View style={styles.onlineDot} />
          </View>
          <View>
            <Text style={styles.title}>Support Chat</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4 }}>
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: "#6666FF" }} />
              <Text style={styles.online}>ONLINE</Text>
            </View>
          </View>
        </View>
        <Pressable onPress={callSupport} style={styles.call} accessibilityLabel={supportPhone ? `Call support at ${supportPhone}` : "Support number not configured"}>
          <Phone size={20} color={supportPhoneSanitized ? "#64748B" : "#CBD5E1"} />
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(m) => String(m.id)}
        renderItem={renderItem}
        contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 24, gap: 24 }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
        ListHeaderComponent={isLoading ? <Text style={styles.loading}>Loading chat…</Text> : null}
      />

      <View style={[styles.inputWrap, { paddingBottom: Math.max(insets.bottom, 12) + 4 }]}>
        {showEmoji && (
          <View style={styles.emojiBox}>
            {EMOJIS.map((e) => (
              <Pressable key={e} onPress={() => setInputText((p) => `${p}${e}`)} style={{ width: "20%", alignItems: "center", padding: 6 }}>
                <Text style={{ fontSize: 24 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        )}
        {!!selectedImage && (
          <View style={styles.preview}>
            <Image source={{ uri: selectedImage.uri }} style={{ width: 80, height: 80, borderRadius: 8 }} contentFit="cover" />
            <Pressable onPress={() => setSelectedImage(null)} style={styles.removePreview} hitSlop={6}>
              <Text style={{ color: "#fff", fontSize: 12, fontFamily: fonts.bold, lineHeight: 14 }}>✕</Text>
            </Pressable>
          </View>
        )}

        <View style={styles.inputRow}>
          <Pressable onPress={() => { setShowAttach(false); setShowEmoji((v) => !v); }} style={[styles.iconBtn, showEmoji && { backgroundColor: "#F5F5FF" }]}>
            <Smile size={22} color={showEmoji ? "#6666FF" : "#94A3B8"} />
          </Pressable>
          <Pressable onPress={() => { setShowEmoji(false); setShowAttach(true); }} style={styles.iconBtn}>
            <Paperclip size={22} color="#94A3B8" />
          </Pressable>
          <TextInput
            style={styles.input}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Type a message..."
            placeholderTextColor="#94A3B8"
            returnKeyType="send"
            onSubmitEditing={handleSend}
            blurOnSubmit={false}
            multiline={false}
          />
          <Pressable onPress={handleSend} disabled={!canSend} style={[styles.send, !canSend && { opacity: 0.5 }]}>
            <Send size={20} color="#fff" style={{ marginLeft: 2 }} />
          </Pressable>
        </View>
      </View>

      <Modal visible={showAttach} transparent animationType="fade" onRequestClose={() => setShowAttach(false)} statusBarTranslucent>
        <Pressable style={styles.attachBackdrop} onPress={() => setShowAttach(false)}>
          <View style={[styles.attachMenu, { bottom: Math.max(insets.bottom, 12) + 76 }]}>
            <Pressable onPress={attachFromCamera} style={styles.attachItem}><Text style={styles.attachText}>Open camera</Text></Pressable>
            <View style={{ height: 1, backgroundColor: "#F1F5F9" }} />
            <Pressable onPress={attachFromGallery} style={styles.attachItem}><Text style={styles.attachText}>Upload from gallery</Text></Pressable>
          </View>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  header: { backgroundColor: "#fff", paddingHorizontal: 16, paddingVertical: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: "#F1F5F9" },
  back: { padding: 8, marginLeft: -8, borderRadius: 20 },
  logo: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#6666FF", alignItems: "center", justifyContent: "center", overflow: "hidden", borderWidth: 2, borderColor: "#fff" },
  logoText: { fontFamily: fonts.black, fontSize: 14, color: "#fff" },
  onlineDot: { position: "absolute", bottom: 0, right: 0, width: 12, height: 12, borderRadius: 6, backgroundColor: "#6666FF", borderWidth: 2, borderColor: "#fff" },
  title: { fontFamily: fonts.black, fontSize: 16, color: "#1E293B", lineHeight: 16 },
  online: { fontFamily: fonts.bold, fontSize: 10, color: "#5555EE", letterSpacing: 1 },
  call: { padding: 8, borderRadius: 20 },
  loading: { textAlign: "center", fontFamily: fonts.bold, fontSize: 12, color: "#94A3B8", marginBottom: 12 },
  bubble: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16, borderWidth: 1 },
  mine: { backgroundColor: "#6666FF", borderColor: "rgba(0,0,0,0.25)", borderTopRightRadius: 0 },
  theirs: { backgroundColor: "#fff", borderColor: "rgba(30,41,59,0.4)", borderTopLeftRadius: 0 },
  msgText: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 22 },
  media: { width: 220, height: 220, borderRadius: 12, borderWidth: 1, borderColor: "rgba(0,0,0,0.1)" },
  time: { fontFamily: fonts.medium, fontSize: 10, color: "#94A3B8", marginTop: 4, paddingHorizontal: 4 },
  inputWrap: { backgroundColor: "#fff", padding: 12, borderTopWidth: 1, borderTopColor: "#F1F5F9" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F8FAFC", padding: 8, borderRadius: 24, borderWidth: 2, borderColor: "rgba(30,41,59,0.7)" },
  iconBtn: { padding: 10, borderRadius: 20 },
  input: { flex: 1, paddingVertical: 10, paddingHorizontal: 0, fontFamily: fonts.medium, fontSize: 14, color: "#334155" },
  send: { padding: 10, borderRadius: 20, backgroundColor: "#6666FF", elevation: 3 },
  emojiBox: { position: "absolute", bottom: "100%", left: 16, marginBottom: 8, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", padding: 12, width: 256, flexDirection: "row", flexWrap: "wrap", elevation: 8, zIndex: 50 },
  preview: { position: "absolute", bottom: "100%", right: 16, marginBottom: 8, backgroundColor: "#fff", borderRadius: 12, borderWidth: 1, borderColor: "#F1F5F9", padding: 8, elevation: 6, zIndex: 50 },
  removePreview: { position: "absolute", top: -8, right: -8, width: 22, height: 22, borderRadius: 11, backgroundColor: "#EF4444", alignItems: "center", justifyContent: "center" },
  attachBackdrop: { flex: 1, backgroundColor: "transparent" },
  attachMenu: { position: "absolute", left: 16, width: 192, backgroundColor: "#fff", borderRadius: 16, borderWidth: 1, borderColor: "#F1F5F9", overflow: "hidden", elevation: 10 },
  attachItem: { paddingHorizontal: 16, paddingVertical: 12 },
  attachText: { fontFamily: fonts.bold, fontSize: 14, color: "#334155" },
});
