import { useEffect, useRef } from "react";
import { PermissionsAndroid } from "react-native";
import Voice from "@react-native-voice/voice";

// The phone's own speech recogniser (Android SpeechRecognizer) behind the small interface the voice-search sheet uses:
// ExpoSpeechRecognitionModule.start/abort/requestPermissionsAsync and useSpeechRecognitionEvent("start" | "end" | "result" | "error").
const handlers = { start: new Set(), end: new Set(), result: new Set(), error: new Set() };
const emit = (name, payload) => handlers[name].forEach((h) => h(payload));

// Android SpeechRecognizer error codes -> the names the sheet checks
const ERRORS = { 1: "network", 2: "network", 3: "audio-capture", 4: "service-not-allowed", 5: "aborted", 6: "speech-timeout", 7: "no-speech", 8: "busy", 9: "not-allowed" };

let wired = false;
function wire() {
  if (wired) return;
  wired = true;
  Voice.onSpeechStart = () => emit("start");
  Voice.onSpeechEnd = () => emit("end");
  Voice.onSpeechPartialResults = (e) => emit("result", { isFinal: false, results: [{ transcript: (e.value || [])[0] || "" }] });
  Voice.onSpeechResults = (e) => emit("result", { isFinal: true, results: [{ transcript: (e.value || [])[0] || "" }] });
  Voice.onSpeechError = (e) => emit("error", { error: ERRORS[String(e?.error?.code).split("/")[0]] || "unknown", message: e?.error?.message });
}

export const ExpoSpeechRecognitionModule = {
  isRecognitionAvailable: () => true,
  requestPermissionsAsync: async () => {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
    return { granted: r === PermissionsAndroid.RESULTS.GRANTED };
  },
  start: ({ lang = "en-IN" } = {}) => {
    wire();
    Voice.start(lang).catch(() => emit("error", { error: "service-not-allowed" }));
  },
  abort: () => {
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
