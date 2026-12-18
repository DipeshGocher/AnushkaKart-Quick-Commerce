import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "../native/documentPicker";
import { Camera, CheckCircle, FileText, Image as ImageIcon, Upload } from "lucide-react-native";
import { colors, fonts, radius } from "../theme";
import { pickImages, takePhoto, settle } from "../utils/pickImages";
import { toast } from "../utils/toast";
import { FieldError, Sheet } from "./ui";

// One file box (web: "renderDocument" in Auth.jsx): label, chosen file name, message.
// A photo comes from the camera or the gallery; a document box also accepts a PDF.
export default function DocBox({ label, required, hint, imageOnly, file, error, onPick }) {
  const [open, setOpen] = useState(false);

  const done = (f) => {
    setOpen(false);
    if (f) onPick(f);
  };
  const fromGallery = async () => {
    setOpen(false);
    const list = await pickImages({ limit: 1 });
    if (list.tooBig?.length) toast.error("The file must be smaller than 5 MB.");
    if (list[0]) onPick(list[0]);
  };
  const fromCamera = async () => {
    setOpen(false);
    try {
      const f = await takePhoto();
      if (f) onPick(f);
    } catch (e) {
      toast.error(e.code === "camera-denied" ? "Camera permission is needed to take a photo." : "The photo is too big.");
    }
  };
  const fromPdf = async () => {
    setOpen(false);
    await settle();
    try {
      const r = await DocumentPicker.getDocumentAsync({ type: "application/pdf", copyToCacheDirectory: true });
      if (r.canceled) return;
      const a = r.assets?.[0];
      if (a) done({ uri: a.uri, name: a.name || `document-${Date.now()}.pdf`, type: a.mimeType || "application/pdf", size: a.size || 0 });
    } catch {
      toast.error("Could not open the file.");
    }
  };

  return (
    <View>
      <Pressable onPress={() => setOpen(true)} style={[s.box, error ? s.bad : file ? s.on : s.off]} accessibilityRole="button">
        <View style={[s.icon, file ? { backgroundColor: colors.brand100 } : { backgroundColor: colors.white }]}>
          {file ? <CheckCircle size={16} color={colors.brand600} /> : <Upload size={16} color={colors.slate600} />}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[s.label, file && { color: colors.brand700 }]}>
            {label}
            {required ? <Text style={{ color: colors.rose500 }}> *</Text> : <Text style={{ color: colors.slate400, fontFamily: fonts.medium }}> (optional)</Text>}
          </Text>
          <Text style={s.hint} numberOfLines={1}>
            {file ? file.name : hint}
          </Text>
        </View>
      </Pressable>
      <FieldError message={error} />
      <Sheet visible={open} onClose={() => setOpen(false)} title={label}>
        <View style={{ padding: 16, paddingTop: 0, gap: 4 }}>
          <Opt icon={Camera} text="Take a photo" onPress={fromCamera} />
          <Opt icon={ImageIcon} text="Choose from gallery" onPress={fromGallery} />
          {!imageOnly ? <Opt icon={FileText} text="Choose a PDF file" onPress={fromPdf} /> : null}
        </View>
      </Sheet>
    </View>
  );
}

const Opt = ({ icon: Icon, text, onPress }) => (
  <Pressable onPress={onPress} style={s.opt}>
    <Icon size={20} color={colors.primary} />
    <Text style={s.optText}>{text}</Text>
  </Pressable>
);

const s = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 2, borderStyle: "dashed" },
  off: { borderColor: colors.slate200, backgroundColor: colors.slate50 },
  on: { borderColor: colors.brand200, backgroundColor: colors.brand50 },
  bad: { borderColor: "#FDA4AF", backgroundColor: "#FFF1F2" },
  icon: { padding: 8, borderRadius: radius.md },
  label: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate600 },
  hint: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate600 },
  opt: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14, borderRadius: radius.lg, backgroundColor: colors.slate50, marginBottom: 6 },
  optText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.slate800 },
});
