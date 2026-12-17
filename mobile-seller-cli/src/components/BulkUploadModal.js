/* global TextDecoder */
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import * as DocumentPicker from "../native/documentPicker";
import { FileSpreadsheet } from "lucide-react-native";
import { sellerApi } from "../api/sellerApi";
import { Button, Sheet } from "./ui";
import { buildReportCsv, productMessages, productStatusText } from "../utils/bulkReport";
import { shareCsv, shareXlsx } from "../utils/shareFile";
import { colors, fonts, radius } from "../theme";
import { toast } from "../utils/toast";

const STATUS_STYLE = {
  ready: { bg: "#D1FAE5", fg: "#047857" },
  draft: { bg: "#FEF3C7", fg: "#92400E" },
  error: { bg: "#FFE4E6", fg: "#BE123C" },
};

// a failed request can hand back JSON as bytes (the template call asks for bytes)
async function errorText(error, fallback) {
  const data = error?.response?.data;
  try {
    if (data && typeof data === "object" && typeof data.byteLength === "number" && typeof TextDecoder !== "undefined") {
      return JSON.parse(new TextDecoder().decode(data)).message || fallback;
    }
  } catch {
    /* not json */
  }
  return data?.message || error?.message || fallback;
}

function Pill({ text, bg, fg }) {
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]}>{text}</Text>
    </View>
  );
}

/**
 * Bulk upload: 1) get the Excel template  2) choose the filled file and check it  3) save.
 * Rows with errors are skipped, everything else is saved. (Port of seller/components/BulkUploadModal.jsx;
 * "download" = the Android share sheet, "file input" = the document picker.)
 */
export default function BulkUploadModal({ isOpen, onClose, onSaved }) {
  const [file, setFile] = useState(null); // { uri, name, type }
  const [busy, setBusy] = useState(""); // "template" | "check" | "save"
  const [plan, setPlan] = useState(null); // { summary, products }
  const [saved, setSaved] = useState(false);
  const [fileError, setFileError] = useState("");

  const reset = () => {
    setFile(null);
    setPlan(null);
    setSaved(false);
    setFileError("");
  };

  const close = () => {
    if (busy === "save") return; // do not close while saving
    const didSave = saved;
    reset();
    onClose();
    if (didSave && onSaved) onSaved();
  };

  const getTemplate = async () => {
    if (busy) return;
    setBusy("template");
    try {
      const res = await sellerApi.downloadProductTemplate();
      await shareXlsx("product-upload-template.xlsx", new Uint8Array(res.data));
    } catch (e) {
      toast.error(await errorText(e, "Could not download the template."));
    } finally {
      setBusy("");
    }
  };

  const check = async (picked) => {
    setFile(picked);
    setPlan(null);
    setSaved(false);
    setFileError("");
    if (!picked) return;
    setBusy("check");
    try {
      const res = await sellerApi.bulkPreviewProducts(picked);
      setPlan(res.data.result);
    } catch (e) {
      setFileError(await errorText(e, "Could not check the file."));
    } finally {
      setBusy("");
    }
  };

  const choose = async () => {
    if (busy) return;
    try {
      const r = await DocumentPicker.getDocumentAsync({
        type: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/octet-stream"],
        copyToCacheDirectory: true,
      });
      if (r.canceled) return;
      const a = r.assets?.[0];
      if (!a) return;
      if (!/\.xlsx$/i.test(a.name || "")) {
        setFile(null);
        setPlan(null);
        setFileError("Please choose an .xlsx Excel file.");
        return;
      }
      await check({ uri: a.uri, name: a.name, type: a.mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    } catch {
      toast.error("Could not open the file.");
    }
  };

  const save = async () => {
    if (!file || busy) return;
    setBusy("save");
    try {
      const res = await sellerApi.bulkCommitProducts(file);
      setPlan(res.data.result);
      setSaved(true);
      const sm = res.data.result.summary;
      toast.success(`${sm.created + sm.drafts} product(s) saved${sm.drafts ? `, ${sm.drafts} as draft` : ""}.`);
    } catch (e) {
      toast.error(await errorText(e, "Could not save the file."));
    } finally {
      setBusy("");
    }
  };

  const downloadReport = async () => {
    try {
      await shareCsv("bulk-upload-report.csv", buildReportCsv(plan.products).replace(/^﻿/, ""));
    } catch {
      toast.error("Could not share the report.");
    }
  };

  const sm = plan?.summary;
  const savable = sm ? sm.ready + sm.draft : 0;

  return (
    <Sheet visible={isOpen} onClose={close} title="Bulk Upload Products">
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ padding: 16, paddingTop: 0, gap: 16 }} keyboardShouldPersistTaps="handled">
        <Text style={s.sub}>Add many products at once from an Excel file.</Text>

        {!saved ? (
          <View style={{ gap: 12 }}>
            <View style={s.step}>
              <Text style={s.stepKicker}>Step 1</Text>
              <Text style={s.stepTitle}>Download the Excel template</Text>
              <Text style={s.stepText}>It has instructions and example rows. Only Product Name, Category, Price and Stock are a must. Photos and parcel size can be added later.</Text>
              <Button title={busy === "template" ? "Preparing..." : "Download template"} variant="dark" small loading={busy === "template"} onPress={getTemplate} style={{ alignSelf: "flex-start", marginTop: 6 }} />
            </View>
            <View style={s.step}>
              <Text style={s.stepKicker}>Step 2</Text>
              <Text style={s.stepTitle}>Choose your filled file</Text>
              <Text style={s.stepText}>.xlsx file, up to 300 rows. We check it first. Nothing is saved yet.</Text>
              <Pressable onPress={choose} style={s.pick} accessibilityRole="button">
                <FileSpreadsheet size={16} color={colors.slate700} />
                <Text style={s.pickText} numberOfLines={1}>{file ? file.name : "Choose Excel file"}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {busy === "check" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.slate600 }}>Checking your file...</Text>
          </View>
        ) : null}
        {fileError ? <Text style={s.fileError}>{fileError}</Text> : null}

        {sm ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Pill text={`${sm.products} products (${sm.rows} rows)`} bg={colors.slate100} fg={colors.slate700} />
            {saved ? (
              <>
                <Pill text={`${sm.created} saved and live`} bg="#D1FAE5" fg="#047857" />
                <Pill text={`${sm.drafts} saved as draft`} bg="#FEF3C7" fg="#92400E" />
                <Pill text={`${sm.failed} not saved`} bg="#FFE4E6" fg="#BE123C" />
              </>
            ) : (
              <>
                <Pill text={`${sm.ready} ready`} bg="#D1FAE5" fg="#047857" />
                <Pill text={`${sm.draft} will be draft`} bg="#FEF3C7" fg="#92400E" />
                <Pill text={`${sm.failed} need fixing`} bg="#FFE4E6" fg="#BE123C" />
              </>
            )}
          </View>
        ) : null}

        {plan
          ? plan.products.map((p) => {
              const state = p.result ? (p.result.status === "created" ? "ready" : p.result.status === "created_draft" ? "draft" : "error") : p.status;
              const msgs = productMessages(p);
              const st = STATUS_STYLE[state] || STATUS_STYLE.error;
              return (
                <View key={p.key} style={s.row}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                    <Text style={s.rowName} numberOfLines={2}>{p.name}</Text>
                    <Text style={s.rowRows}>Rows {p.rows.length > 1 ? `${p.rows[0]}-${p.rows[p.rows.length - 1]}` : p.rows[0]}</Text>
                  </View>
                  {p.hasOptions ? <Text style={s.rowMeta}>{p.variantCount} combination{p.variantCount > 1 ? "s" : ""}</Text> : null}
                  <Text style={s.rowMeta}>
                    {p.category || "-"}  ·  {p.price != null ? `₹${p.price}${p.hasOptions ? " +" : ""}` : "-"}  ·  Stock {p.stock}
                  </Text>
                  <View style={[s.pill, { backgroundColor: st.bg, alignSelf: "flex-start" }]}>
                    <Text style={[s.pillText, { color: st.fg }]}>{productStatusText(p)}</Text>
                  </View>
                  {msgs.map((m, i) => (
                    <Text key={i} style={[s.msg, m.type === "error" && { color: colors.rose600 }]}>
                      {m.row ? `Row ${m.row}: ` : ""}
                      {m.text}
                    </Text>
                  ))}
                </View>
              );
            })
          : null}

        {plan && !saved && sm.draft > 0 ? (
          <Text style={s.draftNote}>Draft products are hidden from customers. Open them in your product list, add the photo / parcel size and set them to Active.</Text>
        ) : null}
      </ScrollView>

      <View style={s.foot}>
        {plan ? (
          <Text onPress={downloadReport} style={s.report}>Download report (CSV)</Text>
        ) : null}
        <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
          {saved ? (
            <>
              <Button title="Upload another file" variant="soft" small onPress={reset} />
              <Button title="Done" variant="dark" small onPress={close} />
            </>
          ) : (
            <>
              <Button title="Cancel" variant="soft" small disabled={busy === "save"} onPress={close} />
              <Button
                title={busy === "save" ? "Saving... (photos are being downloaded)" : savable ? `Save ${savable} product${savable > 1 ? "s" : ""}` : "Save"}
                variant="success"
                small
                loading={busy === "save"}
                disabled={!plan || savable === 0}
                onPress={save}
              />
            </>
          )}
        </View>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  sub: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate500 },
  step: { borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate200, backgroundColor: "rgba(248,250,252,0.7)", padding: 16, gap: 4 },
  stepKicker: { fontFamily: fonts.black, fontSize: 11, color: colors.slate400, textTransform: "uppercase", letterSpacing: 1.5 },
  stepTitle: { fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  stepText: { fontFamily: fonts.regular, fontSize: 12, color: colors.slate500, lineHeight: 18 },
  pick: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", marginTop: 8, borderWidth: 2, borderStyle: "dashed", borderColor: colors.slate300, borderRadius: radius.lg, backgroundColor: colors.white, paddingHorizontal: 16, paddingVertical: 10, maxWidth: "100%" },
  pickText: { flexShrink: 1, fontFamily: fonts.bold, fontSize: 12, color: colors.slate700 },
  fileError: { fontFamily: fonts.semibold, fontSize: 14, color: "#BE123C", backgroundColor: "#FFF1F2", borderWidth: 1, borderColor: "#FECDD3", borderRadius: radius.xl, padding: 16 },
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  pillText: { fontFamily: fonts.bold, fontSize: 11 },
  row: { borderRadius: radius.xl, borderWidth: 1, borderColor: colors.slate100, backgroundColor: colors.white, padding: 12, gap: 6 },
  rowName: { flex: 1, fontFamily: fonts.bold, fontSize: 14, color: colors.slate900 },
  rowRows: { fontFamily: fonts.semibold, fontSize: 11, color: colors.slate500 },
  rowMeta: { fontFamily: fonts.medium, fontSize: 12, color: colors.slate600 },
  msg: { fontFamily: fonts.medium, fontSize: 11, color: colors.slate500 },
  draftNote: { fontFamily: fonts.semibold, fontSize: 12, color: "#92400E", backgroundColor: "#FFFBEB", borderRadius: radius.xl, padding: 12, lineHeight: 18 },
  foot: { gap: 10, padding: 16, backgroundColor: colors.slate50, borderTopWidth: 1, borderTopColor: colors.slate100 },
  report: { fontFamily: fonts.bold, fontSize: 12, color: colors.slate500, textDecorationLine: "underline" },
});
