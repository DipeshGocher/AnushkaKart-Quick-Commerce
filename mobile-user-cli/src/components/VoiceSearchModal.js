import { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Pressable, Modal, StyleSheet } from "react-native";
import { useRouter } from "../navigation/router";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent, listenWithSystemDialog } from "../native/speech";
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, Easing, cancelAnimation } from "react-native-reanimated";
import { Mic, X, AlertCircle, Volume2, ArrowRight } from "lucide-react-native";
import { fonts } from "../theme";

// Port of customer/components/shared/VoiceSearchModal.jsx. The browser SpeechRecognition becomes the phone's own
// recogniser (expo-speech-recognition, Android). Microphone permission is asked when the sheet opens (first use).
const SUGGESTIONS = ["Amul Milk", "Basmati Rice", "Chai Patti", "Biscuits"];

export default function VoiceSearchModal({ isOpen, onClose, onQuerySubmit }) {
  const router = useRouter();
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isSupported, setIsSupported] = useState(true);
  const doneRef = useRef(false);
  const fallbackRef = useRef(false); // the in-app recogniser failed on this phone: use the phone's own voice screen
  const timerRef = useRef(null);
  const closeTimerRef = useRef(null);
  const openRef = useRef(isOpen);
  openRef.current = isOpen;

  const ripple = useSharedValue(0);
  useEffect(() => {
    if (isListening) ripple.value = withRepeat(withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.quad) }), -1, true);
    else {
      cancelAnimation(ripple);
      ripple.value = 0;
    }
  }, [isListening]); // eslint-disable-line react-hooks/exhaustive-deps
  const ring1 = useAnimatedStyle(() => ({ transform: [{ scale: 1 + ripple.value * 0.45 }], opacity: 0.6 * (1 - ripple.value) }));
  const ring2 = useAnimatedStyle(() => ({ transform: [{ scale: 1 + ripple.value * 0.8 }], opacity: 0.4 * (1 - ripple.value) }));

  const stopRecognition = useCallback(() => {
    clearTimeout(timerRef.current);
    try {
      ExpoSpeechRecognitionModule.abort();
    } catch {
      // not running
    }
    setIsListening(false);
  }, []);

  const handleSuccessResult = useCallback(
    (text) => {
      if (doneRef.current) return;
      doneRef.current = true;
      stopRecognition();
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        onClose();
        if (typeof onQuerySubmit === "function") onQuerySubmit(text);
        else router.push({ pathname: "/search", params: { q: text } });
      }, 600);
    },
    [onClose, onQuerySubmit, router, stopRecognition],
  );

  const openSystemDialog = useCallback(async () => {
    fallbackRef.current = true;
    stopRecognition();
    doneRef.current = false;
    setErrorMessage("");
    setIsSupported(true);
    try {
      const text = await listenWithSystemDialog("en-IN");
      if (!openRef.current) return;
      if (text) {
        setTranscript(text);
        handleSuccessResult(text);
      } else {
        setErrorMessage("Didn't catch that. Please speak clearly or tap to try again.");
      }
    } catch {
      if (openRef.current) setIsSupported(false); // no voice input on this phone at all
    }
  }, [handleSuccessResult, stopRecognition]);

  useSpeechRecognitionEvent("start", () => {
    if (!openRef.current) return;
    setIsListening(true);
    setErrorMessage("");
  });
  useSpeechRecognitionEvent("end", () => setIsListening(false));
  useSpeechRecognitionEvent("result", (event) => {
    if (!openRef.current) return;
    const text = String(event.results?.[0]?.transcript || "").trim();
    setTranscript(text);
    if (event.isFinal && text) handleSuccessResult(text);
  });
  useSpeechRecognitionEvent("error", (event) => {
    if (!openRef.current || event.error === "aborted") return;
    setIsListening(false);
    if (event.error === "not-allowed") setErrorMessage("Microphone access is blocked. Please enable it in the phone's app settings.");
    else if (event.error === "no-speech" || event.error === "speech-timeout") setErrorMessage("Didn't catch that. Please speak clearly or tap to try again.");
    else if (event.error === "service-not-allowed" || event.error === "language-not-supported" || event.error === "server" || event.error === "client") openSystemDialog();
    else if (event.error === "network") setErrorMessage("Voice search could not connect. Check your internet and tap the mic to try again.");
    else if (event.error === "busy") setErrorMessage("Voice search is busy. Please try again in a moment.");
    else setErrorMessage("Could not hear audio. Please try again.");
  });

  const startRecognition = useCallback(async () => {
    stopRecognition();
    doneRef.current = false;
    setTranscript("");
    setErrorMessage("");
    try {
      if (fallbackRef.current || !(await ExpoSpeechRecognitionModule.isRecognitionAvailable())) {
        await openSystemDialog();
        return;
      }
      setIsSupported(true);
      const permission = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!permission.granted) {
        setErrorMessage("Microphone access is blocked. Please enable it in the phone's app settings.");
        return;
      }
      ExpoSpeechRecognitionModule.start({ lang: "en-IN", interimResults: true, continuous: false });
      // stop if the customer stays silent
      timerRef.current = setTimeout(() => stopRecognition(), 10000);
    } catch {
      setIsListening(false);
      setErrorMessage("Failed to start voice search. Please try again.");
    }
  }, [stopRecognition, openSystemDialog]);

  useEffect(() => {
    if (isOpen) {
      fallbackRef.current = false;
      setTranscript("");
      setErrorMessage("");
      startRecognition();
    } else {
      stopRecognition();
    }
    return () => {
      stopRecognition();
      clearTimeout(closeTimerRef.current);
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Modal visible={isOpen} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Pressable onPress={onClose} hitSlop={8} style={styles.close} accessibilityLabel="Close Voice Search">
            <X size={20} color="#94A3B8" />
          </Pressable>
          <View style={styles.titleRow}>
            <Volume2 size={16} color="#4F46E5" />
            <Text style={styles.title}>VOICE SEARCH</Text>
          </View>

          {!isSupported ? (
            <View style={{ paddingVertical: 24, gap: 16, alignSelf: "stretch" }}>
              <View style={styles.warn}>
                <AlertCircle size={24} color="#D97706" />
                <Text style={styles.warnText}>Voice search is not available on this phone. Please type in the search bar (you can also use the microphone on your keyboard).</Text>
              </View>
              <Pressable
                onPress={() => {
                  onClose();
                  router.push("/search");
                }}
                style={styles.goBtn}
              >
                <Text style={styles.goText}>Go to Search</Text>
                <ArrowRight size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.micWrap}>
                {isListening && (
                  <>
                    <Animated.View style={[styles.ring, { backgroundColor: "rgba(244,63,94,0.2)" }, ring1]} />
                    <Animated.View style={[styles.ring, { backgroundColor: "rgba(244,63,94,0.1)" }, ring2]} />
                  </>
                )}
                <Pressable
                  onPress={isListening ? stopRecognition : startRecognition}
                  style={[styles.micBtn, { backgroundColor: isListening ? "#E11D48" : transcript ? "#059669" : "#4F46E5" }]}
                  accessibilityLabel={isListening ? "Stop listening" : "Start listening"}
                >
                  <Mic size={32} color="#FFFFFF" />
                </Pressable>
              </View>

              <View style={styles.status}>
                {transcript ? (
                  <View style={{ alignItems: "center", gap: 4 }}>
                    <Text style={styles.transcript}>"{transcript}"</Text>
                    <Text style={styles.searching}>Searching store...</Text>
                  </View>
                ) : isListening ? (
                  <View style={{ alignItems: "center", gap: 6 }}>
                    <Text style={styles.listening}>Listening... Speak now</Text>
                    <Text style={styles.hint}>Try saying "Atta", "Amul Milk", "Maggi", "Cold drink"</Text>
                  </View>
                ) : errorMessage ? (
                  <View style={{ alignItems: "center", gap: 8 }}>
                    <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
                      <AlertCircle size={14} color="#E11D48" />
                      <Text style={styles.error}>{errorMessage}</Text>
                    </View>
                    <Pressable onPress={startRecognition}>
                      <Text style={styles.retry}>Tap here to try again</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text style={styles.idle}>Tap the mic to start speaking</Text>
                )}
              </View>

              <View style={styles.chips}>
                {SUGGESTIONS.map((s) => (
                  <Pressable key={s} onPress={() => handleSuccessResult(s)} style={styles.chip}>
                    <Text style={styles.chipText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(2,6,23,0.6)", alignItems: "center", justifyContent: "center", padding: 16 },
  card: { width: "100%", maxWidth: 384, backgroundColor: "#FFFFFF", borderRadius: 24, padding: 24, borderWidth: 1, borderColor: "#F1F5F9", alignItems: "center", elevation: 12 },
  close: { position: "absolute", top: 16, right: 16, padding: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  title: { fontSize: 12, fontFamily: fonts.black, letterSpacing: 1.2, color: "#94A3B8" },
  warn: { padding: 12, backgroundColor: "#FFFBEB", borderRadius: 16, flexDirection: "row", alignItems: "center", gap: 12 },
  warnText: { flex: 1, fontSize: 12, fontFamily: fonts.medium, color: "#B45309" },
  goBtn: { paddingVertical: 12, backgroundColor: "#4F46E5", borderRadius: 16, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  goText: { fontSize: 14, fontFamily: fonts.bold, color: "#FFFFFF" },
  micWrap: { marginVertical: 24, alignItems: "center", justifyContent: "center", width: 112, height: 112 },
  ring: { position: "absolute", width: 112, height: 112, borderRadius: 56 },
  micBtn: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", elevation: 6 },
  status: { minHeight: 64, alignItems: "center", justifyContent: "center", marginBottom: 16, paddingHorizontal: 8 },
  transcript: { fontSize: 18, fontFamily: fonts.black, color: "#0F172A", textAlign: "center" },
  searching: { fontSize: 12, fontFamily: fonts.semibold, color: "#059669" },
  listening: { fontSize: 16, fontFamily: fonts.bold, color: "#1E293B" },
  hint: { fontSize: 12, fontFamily: fonts.medium, color: "#94A3B8", textAlign: "center" },
  error: { fontSize: 12, fontFamily: fonts.bold, color: "#E11D48", flexShrink: 1, textAlign: "center" },
  retry: { fontSize: 12, fontFamily: fonts.black, color: "#4F46E5", textDecorationLine: "underline" },
  idle: { fontSize: 14, fontFamily: fonts.semibold, color: "#64748B" },
  chips: { alignSelf: "stretch", paddingTop: 16, borderTopWidth: 1, borderTopColor: "#F1F5F9", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 16, backgroundColor: "#F1F5F9" },
  chipText: { fontSize: 11, fontFamily: fonts.semibold, color: "#334155" },
});
