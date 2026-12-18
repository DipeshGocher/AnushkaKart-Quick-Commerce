import { useEffect, useRef } from "react";
import { NativeModules, PermissionsAndroid } from "react-native";
import Voice from "@react-native-voice/voice";

// The phone's own speech recogniser (Android SpeechRecognizer) behind the small interface the voice-search sheet uses:
// ExpoSpeechRecognitionModule.start/abort/requestPermissionsAsync and useSpeechRecognitionEvent("start" | "end" | "result" | "error").
const handlers = { start: new Set(), end: new Set(), result: new Set(), error: new Set() };
const emit = (name, payload) => handlers[name].forEach((h) => h(payload));

// Android SpeechRecognizer error codes -> the names the sheet checks (4 = recogniser service problem, 5 = client)
const ERRORS = { 1: "network", 2: "network", 3: "audio-capture", 4: "server", 5: "client", 6: "speech-timeout", 7: "no-speech", 8: "busy", 9: "not-allowed" };

// Some phones (Xiaomi, others) have a default recogniser that fails. The first try uses the phone default; if the
// recogniser itself fails before any speech was heard, the same request is tried once with the Google recogniser.
let attempt = 0;
let heardStart = false;
let userAbort = false;
let lastLang = "en-IN";
const OPTIONS = { EXTRA_PARTIAL_RESULTS: true };

const startVoice = (engine) => Voice.start(lastLang, engine ? { ...OPTIONS, RECOGNIZER_ENGINE: engine } : OPTIONS);

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  Voice.onSpeechStart = () => {
    heardStart = true;
    emit("start");
  };
  Voice.onSpeechEnd = () => emit("end");
  Voice.onSpeechPartialResults = (e) => emit("result", { isFinal: false, results: [{ transcript: (e.value || [])[0] || "" }] });
  Voice.onSpeechResults = (e) => emit("result", { isFinal: true, results: [{ transcript: (e.value || [])[0] || "" }] });
  Voice.onSpeechError = (e) => {
    const code = String(e?.error?.code ?? "").split("/")[0] || String(e?.error?.message || "").split("/")[0];
    const name = ERRORS[code] || "unknown";
    if (userAbort && name === "client") return;
    if ((name === "server" || name === "client") && !heardStart && attempt === 0) {
      attempt = 1;
      Voice.destroy()
        .catch(() => {})
        .then(() => startVoice("GOOGLE"))
        .catch(() => emit("error", { error: "service-not-allowed", message: e?.error?.message }));
      return;
    }
    emit("error", { error: name, message: e?.error?.message });
  };
}

export const ExpoSpeechRecognitionModule = {
  isRecognitionAvailable: async () => {
    try {
      return !!(await Voice.isAvailable());
    } catch {
      return false;
    }
  },
  requestPermissionsAsync: async () => {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return { granted: r === PermissionsAndroid.RESULTS.GRANTED };
  },
  start: ({ lang = "en-IN" } = {}) => {
    wire();
    attempt = 0;
    heardStart = false;
    userAbort = false;
    lastLang = lang;
    Voice.destroy()
      .catch(() => {})
      .then(() => startVoice(null))
      .catch(() => emit("error", { error: "service-not-allowed" }));
  },
  abort: () => {
    userAbort = true;
    Voice.cancel().catch(() => {});
  },
};

export function useSpeechRecognitionEvent(name, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    wire();
    const fn = (payload) => ref.current?.(payload);
    handlers[name].add(fn);
    return () => handlers[name].delete(fn);
  }, [name]);
}

// Fallback: the phone's own "Speak now" screen (SpeechDialogModule.kt). Works where the in-app recogniser does not.
// Resolves with the spoken text, "" when the customer cancelled; rejects when the phone has no voice input at all.
export async function listenWithSystemDialog(lang = "en-IN") {
  const mod = NativeModules.SpeechDialog;
  if (!mod) throw new Error("unavailable");
  return String((await mod.listen(lang, "Speak to search")) || "").trim();
}
