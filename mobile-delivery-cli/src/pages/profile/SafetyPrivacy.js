import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import TextInput from "../../components/TextInput";
import LinearGradient from "react-native-linear-gradient";
import Svg, { Circle } from "react-native-svg";
import { AlertTriangle, Ambulance, Flame, Headphones, Phone, PhoneCall, Shield, Trash2, UserPlus } from "lucide-react-native";
import Page from "../../components/Page";
import SubHeader from "../../components/SubHeader";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { useSettings } from "../../settings/SettingsContext";
import { getCurrentPositionWithCache } from "../../utils/deliveryLastLocation";
import { toast } from "../../utils/toast";
import { colors, fonts } from "../../theme";

const dial = (n) => Linking.openURL(`tel:${n}`).catch(() => toast.error("Could not open the phone."));
const HOLD_MS = 1500;

export default function SafetyPrivacy() {
  const { settings } = useSettings();
  const { user, refreshUser } = useAuth();
  const [contacts, setContacts] = useState(user?.emergencyContacts || []);
  const [draft, setDraft] = useState({ name: "", phone: "" });
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [sosDone, setSosDone] = useState(false);
  const [sosAt, setSosAt] = useState(null);
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const holdTimer = useRef(null);
  const holdTick = useRef(null);

  const savedContacts = user?.emergencyContacts ? JSON.stringify(user.emergencyContacts) : "";
  useEffect(() => {
    if (savedContacts) setContacts(JSON.parse(savedContacts));
  }, [savedContacts]);

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (holdTick.current) clearInterval(holdTick.current);
    },
    []
  );

  const persist = useCallback(
    async (list) => {
      setSaving(true);
      try {
        await deliveryApi.updateEmergencyContacts({ contacts: list.map((c) => ({ name: c.name.trim(), phone: c.phone.trim() })) });
        refreshUser();
      } catch {
        toast.error("Failed to save contacts to server");
      } finally {
        setSaving(false);
      }
    },
    [refreshUser]
  );

  const addContact = async () => {
    if (saving) return;
    if (!draft.name.trim() || !draft.phone.trim()) return toast.error("Please enter both Name and Phone number");
    if (draft.phone.trim().replace(/\D/g, "").length < 10) return toast.error("Please enter a valid 10-digit phone number");
    const next = [...contacts, { name: draft.name.trim(), phone: draft.phone.trim() }];
    setContacts(next);
    setDraft({ name: "", phone: "" });
    setShowAdd(false);
    toast.success("Emergency contact saved!");
    await persist(next);
  };

  const removeContact = async (i) => {
    const next = contacts.filter((_, k) => k !== i);
    setContacts(next);
    toast.success("Contact removed");
    await persist(next);
  };

  const sendSOS = async () => {
    if (sending) return;
    setSending(true);
    try {
      let loc = { latitude: 0, longitude: 0 };
      try {
        const p = await getCurrentPositionWithCache({ strictTimeoutMs: 6000, looseTimeoutMs: 3000 });
        loc = { latitude: p.lat, longitude: p.lng };
      } catch {
        // no position: the alert still goes out, like the web
      }
      await deliveryApi.triggerSOS(loc);
      setSosDone(true);
      setSosAt(new Date());
      Vibration.vibrate([0, 300, 150, 300, 150, 300]);
      toast.error("🚨 EMERGENCY SOS DISPATCHED TO ADMIN! Your live GPS coordinates and emergency contacts have been alerted to the Admin Operations Desk.");
    } catch {
      toast.error("Network issue. Please dial 112 directly!");
    } finally {
      setSending(false);
    }
  };

  const startHold = () => {
    if (sending || sosDone) return;
    setHolding(true);
    setProgress(0);
    const start = Date.now();
    holdTick.current = setInterval(() => setProgress(Math.min(((Date.now() - start) / HOLD_MS) * 100, 100)), 25);
    holdTimer.current = setTimeout(() => {
      clearInterval(holdTick.current);
      setHolding(false);
      setProgress(100);
      sendSOS();
    }, HOLD_MS);
  };
  const cancelHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (holdTick.current) clearInterval(holdTick.current);
    holdTimer.current = null;
    holdTick.current = null;
    setHolding(false);
    setProgress(0);
  };

  const supportPhone = settings?.supportPhone || settings?.phone || "18001234567";

  return (
    <Page header={<SubHeader title="Emergency & Safety" />} bg="#f1f4f8">
      <View style={{ padding: 16, gap: 20 }}>
        {sosDone ? (
          <LinearGradient colors={["#DC2626", "#BE123C"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.alert}>
            <View style={s.alertTop}>
              <Text style={s.alertTitle}>🚨 SOS ALERT DISPATCHED!</Text>
              <View style={s.alertTime}><Text style={s.alertTimeText}>{sosAt ? sosAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Active"}</Text></View>
            </View>
            <Text style={s.alertText}>Admin Operations Desk has received your live alert with GPS location. Help is on the way.</Text>
            <View style={s.alertBtns}>
              <Pressable onPress={() => dial("112")} style={s.call112} accessibilityRole="button"><PhoneCall size={14} color="#B91C1C" /><Text style={s.call112Text}>Call 112 Police</Text></Pressable>
              <Pressable onPress={() => setSosDone(false)} style={s.dismiss} accessibilityRole="button"><Text style={s.dismissText}>Dismiss</Text></Pressable>
            </View>
          </LinearGradient>
        ) : null}

        <LinearGradient colors={["#FFF1F2", "#FEF2F2", "rgba(255,247,237,0.6)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.sos}>
          <View style={s.sosTag}><AlertTriangle size={14} color="#B91C1C" /><Text style={s.sosTagText}>EMERGENCY SOS</Text></View>
          <Text style={s.sosText}>Press and hold the button for 1.5 seconds. Your live GPS coordinates will be instantly dispatched to the Admin Operations Desk.</Text>
          <View style={s.ringWrap}>
            <View style={[s.glow, holding && { backgroundColor: "rgba(239,68,68,0.2)", transform: [{ scale: 1.1 }] }]} />
            <Svg width={144} height={144} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }} pointerEvents="none">
              <Circle cx={72} cy={72} r={68} fill="none" stroke={holding ? "rgba(239,68,68,0.25)" : "transparent"} strokeWidth={5} />
              {holding ? <Circle cx={72} cy={72} r={68} fill="none" stroke="#dc2626" strokeWidth={5} strokeDasharray={427} strokeDashoffset={427 - (progress / 100) * 427} strokeLinecap="round" /> : null}
            </Svg>
            <Pressable
              onPressIn={startHold}
              onPressOut={cancelHold}
              disabled={sending}
              style={[s.sosBtn, holding && { transform: [{ scale: 0.95 }], borderWidth: 4, borderColor: "#F87171" }]}
              accessibilityRole="button"
              accessibilityLabel="Hold SOS Button for 1.5 seconds"
            >
              {sending ? <ActivityIndicator size="small" color="#fff" /> : <Flame size={32} color="#fff" />}
              <Text style={s.sosBtnText}>{sending ? "SENDING..." : "SOS"}</Text>
              <Text style={s.sosBtnSub}>{holding ? `${Math.round(progress)}%` : "HOLD 1.5S"}</Text>
            </Pressable>
          </View>
          <Text style={s.sosHint}>{holding ? "Keep holding to confirm emergency..." : "Single tap does nothing • Hold to trigger"}</Text>
        </LinearGradient>

        <View style={s.card}>
          <View style={s.cardHead}>
            <View style={s.shield}><Shield size={18} color={colors.primary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.cTitle}>Emergency Contacts</Text>
              <Text style={s.cSub}>Family/friends notified during emergency</Text>
            </View>
            {saving ? <ActivityIndicator size="small" color={colors.slate400} /> : null}
          </View>
          <View style={{ gap: 10, marginTop: 16 }}>
            {contacts.length > 0 ? (
              contacts.map((c, i) => (
                <View key={c._id || i} style={s.contact}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.cName} numberOfLines={1}>{c.name}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                      <Phone size={11} color={colors.slate400} />
                      <Text style={s.cPhone}>{c.phone}</Text>
                    </View>
                  </View>
                  <Pressable onPress={() => dial(c.phone)} style={[s.sq, { backgroundColor: "#10B981" }]} accessibilityRole="button" accessibilityLabel={`Call ${c.name}`}><PhoneCall size={15} color="#fff" /></Pressable>
                  <Pressable onPress={() => removeContact(i)} disabled={saving} style={[s.sq, { backgroundColor: "#FFF1F2" }]} accessibilityRole="button" accessibilityLabel="Remove contact"><Trash2 size={15} color="#E11D48" /></Pressable>
                </View>
              ))
            ) : (
              <View style={s.noContacts}>
                <Shield size={26} color={colors.slate300} />
                <Text style={s.ncTitle}>No emergency contacts added yet</Text>
                <Text style={s.ncSub}>Add 1-3 contacts (parents, spouse, brother) for road safety.</Text>
              </View>
            )}
            {showAdd ? (
              <View style={s.addBox}>
                <Text style={s.addTitle}>Add New Contact</Text>
                <TextInput value={draft.name} onChangeText={(v) => setDraft({ ...draft, name: v })} placeholder="Name (e.g. Papa, Brother, Friend)" placeholderTextColor={colors.slate400} style={s.input} maxLength={60} />
                <TextInput value={draft.phone} onChangeText={(v) => setDraft({ ...draft, phone: v })} placeholder="10-digit Phone Number" placeholderTextColor={colors.slate400} keyboardType="phone-pad" style={s.input} maxLength={15} />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Pressable onPress={addContact} disabled={saving} style={[s.saveBtn, saving && { opacity: 0.6 }]} accessibilityRole="button">
                    {saving ? <ActivityIndicator size="small" color="#fff" /> : null}
                    <Text style={s.saveText}>Save Contact</Text>
                  </Pressable>
                  <Pressable onPress={() => { setShowAdd(false); setDraft({ name: "", phone: "" }); }} style={s.cancelBtn} accessibilityRole="button"><Text style={s.cancelText}>Cancel</Text></Pressable>
                </View>
              </View>
            ) : (
              <Pressable onPress={() => setShowAdd(true)} style={s.addBtn} accessibilityRole="button">
                <UserPlus size={15} color={colors.slate600} />
                <Text style={s.addBtnText}>Add Emergency Contact</Text>
              </Pressable>
            )}
          </View>
        </View>

        <View style={s.card}>
          <Text style={s.cTitle}>Quick Helplines</Text>
          <Text style={[s.cSub, { marginBottom: 12 }]}>Immediate national emergency numbers & rider support</Text>
          <View style={{ gap: 10 }}>
            <Pressable onPress={() => dial("112")} style={[s.help, { backgroundColor: colors.slate900 }]} accessibilityRole="button">
              <View style={[s.hIcon, { backgroundColor: "#DC2626" }]}><PhoneCall size={16} color="#fff" /></View>
              <View style={{ flex: 1 }}><Text style={[s.hTitle, { color: "#fff" }]}>National Police</Text><Text style={[s.hNum, { color: "#CBD5E1" }]}>112</Text></View>
              <View style={[s.hTag, { backgroundColor: "rgba(255,255,255,0.2)" }]}><Text style={[s.hTagText, { color: "#fff" }]}>CALL NOW</Text></View>
            </Pressable>
            <Pressable onPress={() => dial("108")} style={[s.help, { backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FECDD3" }]} accessibilityRole="button">
              <View style={[s.hIcon, { backgroundColor: "#F43F5E" }]}><Ambulance size={16} color="#fff" /></View>
              <View style={{ flex: 1 }}><Text style={[s.hTitle, { color: "#881337" }]}>Ambulance</Text><Text style={[s.hNum, { color: "#BE123C" }]}>108</Text></View>
              <View style={[s.hTag, { backgroundColor: "rgba(254,205,211,0.8)" }]}><Text style={[s.hTagText, { color: "#9F1239" }]}>CALL NOW</Text></View>
            </Pressable>
            <Pressable onPress={() => dial(supportPhone)} style={[s.help, { backgroundColor: "#EEF2FF", borderWidth: 1, borderColor: "#C7D2FE" }]} accessibilityRole="button">
              <View style={[s.hIcon, { backgroundColor: colors.primary }]}><Headphones size={16} color="#fff" /></View>
              <View style={{ flex: 1 }}><Text style={[s.hTitle, { color: "#312E81" }]}>Partner Support</Text><Text style={[s.hNum, { color: "#4338CA" }]}>Help Desk</Text></View>
              <View style={[s.hTag, { backgroundColor: "rgba(199,210,254,0.8)" }]}><Text style={[s.hTagText, { color: "#3730A3" }]}>CALL NOW</Text></View>
            </Pressable>
          </View>
        </View>
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  alert: { borderRadius: 24, padding: 20, borderWidth: 1, borderColor: "#EF4444", elevation: 6 },
  alertTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  alertTitle: { fontFamily: fonts.black, fontSize: 13, letterSpacing: 0.5, color: "#fff", flexShrink: 1 },
  alertTime: { backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  alertTimeText: { fontFamily: fonts.bold, fontSize: 11, color: "#fff" },
  alertText: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 19, color: "rgba(255,255,255,0.9)", marginTop: 8 },
  alertBtns: { flexDirection: "row", gap: 8, marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.2)" },
  call112: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  call112Text: { fontFamily: fonts.black, fontSize: 12, color: "#B91C1C" },
  dismiss: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.2)", justifyContent: "center" },
  dismissText: { fontFamily: fonts.bold, fontSize: 12, color: "#fff" },
  sos: { borderRadius: 24, padding: 24, borderWidth: 1, borderColor: "rgba(254,202,202,0.8)", borderLeftWidth: 4, borderLeftColor: "#F97316", alignItems: "center" },
  sosTag: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "rgba(254,226,226,0.8)", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, marginBottom: 8 },
  sosTagText: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 0.6, color: "#B91C1C" },
  sosText: { fontFamily: fonts.medium, fontSize: 12, lineHeight: 19, color: "#991B1B", textAlign: "center", maxWidth: 300 },
  ringWrap: { width: 144, height: 144, alignItems: "center", justifyContent: "center", marginTop: 24, marginBottom: 8 },
  glow: { position: "absolute", width: 144, height: 144, borderRadius: 72, backgroundColor: "rgba(239,68,68,0.1)" },
  sosBtn: { width: 112, height: 112, borderRadius: 56, backgroundColor: "#DC2626", alignItems: "center", justifyContent: "center", elevation: 8 },
  sosBtnText: { fontFamily: fonts.black, fontSize: 14, letterSpacing: 0.6, color: "#fff", marginTop: 2 },
  sosBtnSub: { fontFamily: fonts.bold, fontSize: 9, color: "rgba(255,255,255,0.9)", marginTop: 4 },
  sosHint: { fontFamily: fonts.bold, fontSize: 11, color: "rgba(220,38,38,0.8)", textAlign: "center" },
  card: { backgroundColor: "#fff", borderRadius: 24, borderWidth: 1, borderColor: colors.slate100, borderLeftWidth: 4, borderLeftColor: "#F97316", padding: 20, elevation: 1 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  shield: { width: 32, height: 32, borderRadius: 12, backgroundColor: "#EEF2FF", alignItems: "center", justifyContent: "center" },
  cTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  cSub: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  contact: { padding: 14, borderRadius: 16, backgroundColor: colors.slate50, borderWidth: 1, borderColor: "rgba(226,232,240,0.6)", flexDirection: "row", alignItems: "center", gap: 8 },
  cName: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  cPhone: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  sq: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  noContacts: { alignItems: "center", paddingVertical: 24, paddingHorizontal: 16, borderWidth: 1, borderStyle: "dashed", borderColor: colors.slate200, borderRadius: 16 },
  ncTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600, marginTop: 6 },
  ncSub: { fontFamily: fonts.regular, fontSize: 11, color: colors.slate400, marginTop: 2, textAlign: "center" },
  addBox: { padding: 16, borderRadius: 16, backgroundColor: "rgba(238,242,255,0.5)", borderWidth: 1, borderColor: "#E0E7FF", gap: 12, marginTop: 4 },
  addTitle: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  input: { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.slate200, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, fontFamily: fonts.medium, fontSize: 12, color: colors.slate900 },
  saveBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  saveText: { fontFamily: fonts.bold, fontSize: 12, color: "#fff" },
  cancelBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  cancelText: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  addBtn: { marginTop: 8, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderStyle: "dashed", borderColor: colors.slate300, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  addBtnText: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  help: { padding: 14, borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 10 },
  hIcon: { width: 32, height: 32, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  hTitle: { fontFamily: fonts.black, fontSize: 12, letterSpacing: 0.3 },
  hNum: { fontFamily: fonts.bold, fontSize: 11 },
  hTag: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  hTagText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 0.5 },
});
