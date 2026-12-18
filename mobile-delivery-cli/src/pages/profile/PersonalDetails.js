import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import TextInput from "../../components/TextInput";
import { Calendar, Droplet, Mail, MapPin, Phone, User } from "lucide-react-native";
import Page from "../../components/Page";
import SubHeader from "../../components/SubHeader";
import ProfilePhotoPicker from "../../components/ProfilePhotoPicker";
import { DateField } from "../../components/extras";
import { Sheet, TextField } from "../../components/ui";
import { deliveryApi } from "../../api/deliveryApi";
import { useAuth } from "../../auth/AuthContext";
import { fileField, pickImages, takePhoto } from "../../utils/pickImages";
import { toast } from "../../utils/toast";
import { apiMessage } from "../../utils/format";
import { colors, fonts } from "../../theme";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
// Is this file fine as a rider's profile picture? Returns the sentence to show, or "".
function photoProblem(file) {
  if (!file) return "Please choose a picture.";
  if (!PHOTO_TYPES.includes(String(file.type || "").toLowerCase())) return "Please choose a JPG, PNG or WebP picture.";
  if (Number(file.size) > PHOTO_MAX_BYTES) return "This picture is too big. Choose one under 5 MB.";
  return "";
}

const safeDob = (val) => {
  if (!val) return "";
  try {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? String(val) : d.toISOString().split("T")[0];
  } catch {
    return String(val || "");
  }
};

const formFrom = (u) => ({
  fullName: u?.name || "",
  phone: u?.phone || u?.mobile || "",
  email: u?.email || "",
  address: u?.address || "",
  dob: safeDob(u?.dob),
  bloodGroup: u?.bloodGroup || "",
});

export default function PersonalDetails() {
  const { user, updateUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [photo, setPhoto] = useState(null); // chosen here, uploaded only on Save
  const [chooser, setChooser] = useState(false);
  const [form, setForm] = useState(() => formFrom(user));

  useEffect(() => {
    if (user && !editing) setForm(formFrom(user));
  }, [user, editing]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const accept = (file) => {
    const problem = photoProblem(file);
    if (problem) return toast.error(problem);
    setPhoto(file);
  };
  const fromCamera = async () => {
    setChooser(false);
    try {
      const f = await takePhoto({ maxBytes: PHOTO_MAX_BYTES });
      if (f) accept(f);
    } catch (e) {
      toast.error(e?.code === "camera-denied" ? "Camera is blocked. Allow Camera for this app in your phone Settings." : "This picture is too big. Choose one under 5 MB.");
    }
  };
  const fromGallery = async () => {
    setChooser(false);
    const list = await pickImages({ limit: 1, maxBytes: PHOTO_MAX_BYTES });
    if (list.tooBig?.length) return toast.error("This picture is too big. Choose one under 5 MB.");
    if (list[0]) accept(list[0]);
  };

  const cancel = () => {
    setPhoto(null);
    setForm(formFrom(user));
    setEditing(false);
  };

  const save = async () => {
    if (saving) return;
    try {
      setSaving(true);
      // the picture first: if it cannot be saved nothing is half-saved and the rider can try again
      if (photo) {
        const fd = new FormData();
        fd.append("file", fileField(photo));
        const res = await deliveryApi.uploadProfilePhoto(fd);
        const saved = res?.data?.result;
        if (saved?.profileImage) updateUser({ profileImage: saved.profileImage, avatar: saved.profileImage });
      }
      const body = { name: form.fullName, email: form.email, address: form.address, dob: form.dob, bloodGroup: form.bloodGroup };
      const res = await deliveryApi.updateProfile(body);
      if (res?.data?.result) updateUser(res.data.result);
      else updateUser(body);
      toast.success(photo ? "Photo and details saved!" : "Personal details updated successfully!");
      setPhoto(null);
      setEditing(false);
    } catch (e) {
      toast.error(apiMessage(e, "Failed to save. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  const ro = !editing;
  const roStyle = ro ? { backgroundColor: "#F9FAFB", borderColor: "transparent" } : null;
  const header = (
    <SubHeader
      title="Personal Details"
      right={
        editing ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Pressable onPress={cancel} disabled={saving} style={[s.hBtn, saving && { opacity: 0.5 }]} accessibilityRole="button"><Text style={[s.hText, { color: "#6B7280" }]}>Cancel</Text></Pressable>
            <Pressable onPress={save} disabled={saving} style={[s.save, saving && { opacity: 0.7 }]} accessibilityRole="button">
              {saving ? <ActivityIndicator size="small" color="#fff" /> : null}
              <Text style={[s.hText, { color: "#fff" }]}>Save</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setEditing(true)} style={s.hBtn} accessibilityRole="button"><Text style={[s.hText, { color: colors.primary, fontFamily: fonts.semibold }]}>Edit</Text></Pressable>
        )
      }
    />
  );

  return (
    <Page header={header} bg="#f1f4f8">
      <View style={{ padding: 16, gap: 24 }}>
        <View style={{ alignItems: "center", paddingVertical: 24 }}>
          <ProfilePhotoPicker src={photo?.uri || user?.profileImage || user?.avatar} isEditing={editing} hasNewPhoto={Boolean(photo)} disabled={saving} onPress={() => setChooser(true)} />
          <Text style={s.pid}>Delivery Partner ID: {user?.deliveryBoyId || user?._id?.slice(-6) || "N/A"}</Text>
        </View>

        <View style={s.card}>
          <Text style={s.label}>Full Name</Text>
          <TextField icon={User} value={form.fullName} onChangeText={set("fullName")} editable={editing} style={s.gap} inputStyle={roStyle} />
          <Text style={s.label}>Phone Number</Text>
          <TextField icon={Phone} value={form.phone} editable={false} inputStyle={{ backgroundColor: "#F9FAFB", color: "#6B7280" }} />
          <Text style={s.helper}>Contact support to change registered phone number</Text>
          <Text style={s.label}>Email Address</Text>
          <TextField icon={Mail} value={form.email} onChangeText={set("email")} editable={editing} keyboardType="email-address" autoCapitalize="none" style={s.gap} inputStyle={roStyle} />

          <Text style={s.label}>Current Address</Text>
          <View style={[s.addr, ro ? { backgroundColor: "#F9FAFB", borderColor: "transparent" } : { backgroundColor: "#fff", borderColor: "#E5E7EB" }]}>
            <View style={{ position: "absolute", left: 12, top: 12 }}><MapPin size={18} color="#9CA3AF" /></View>
            <TextInput value={form.address} onChangeText={set("address")} editable={editing} multiline placeholder="Enter complete address" placeholderTextColor="#9CA3AF" style={s.addrInput} textAlignVertical="top" />
          </View>

          <View style={{ flexDirection: "row", gap: 16, marginTop: 16 }}>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Date of Birth</Text>
              {editing ? (
                <DateField value={form.dob} onChange={set("dob")} max={new Date().toISOString().split("T")[0]} style={{ flex: 0, minHeight: 52 }} />
              ) : (
                <TextField icon={Calendar} value={form.dob} editable={false} inputStyle={{ backgroundColor: "#F9FAFB", borderColor: "transparent" }} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Blood Group</Text>
              <TextField icon={Droplet} value={form.bloodGroup} onChangeText={set("bloodGroup")} editable={editing} placeholder="e.g. O+, B+" autoCapitalize="characters" inputStyle={roStyle} />
            </View>
          </View>
        </View>
      </View>

      <Sheet visible={chooser} onClose={() => setChooser(false)} title="Profile picture">
        <View style={{ gap: 10, paddingBottom: 8 }}>
          <Pressable onPress={fromCamera} style={s.choice} accessibilityRole="button"><Text style={s.choiceText}>Take a photo</Text></Pressable>
          <Pressable onPress={fromGallery} style={s.choice} accessibilityRole="button"><Text style={s.choiceText}>Choose from gallery</Text></Pressable>
        </View>
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  hBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  hText: { fontFamily: fonts.medium, fontSize: 14 },
  save: { height: 32, paddingHorizontal: 16, borderRadius: 8, backgroundColor: colors.primary, flexDirection: "row", alignItems: "center", gap: 6 },
  pid: { marginTop: 12, fontFamily: fonts.medium, fontSize: 14, color: "#6B7280" },
  card: { backgroundColor: "#fff", padding: 20, borderRadius: 16, borderWidth: 1, borderColor: "#F3F4F6", elevation: 1 },
  label: { fontFamily: fonts.semibold, fontSize: 12, color: "#374151", marginBottom: 4, marginLeft: 4 },
  gap: { marginBottom: 16 },
  helper: { fontFamily: fonts.regular, fontSize: 11, color: "#9CA3AF", marginTop: 4, marginBottom: 16, marginLeft: 4 },
  addr: { borderWidth: 1, borderRadius: 12, minHeight: 90 },
  addrInput: { fontFamily: fonts.regular, fontSize: 14, color: "#111827", paddingLeft: 40, paddingRight: 16, paddingVertical: 10, minHeight: 90 },
  choice: { padding: 14, borderRadius: 12, backgroundColor: "#F1F5F9" },
  choiceText: { fontFamily: fonts.semibold, fontSize: 14, color: "#334155" },
});
