import { useMemo, useRef } from "react";
import { Modal, View, Linking, ActivityIndicator, StyleSheet } from "react-native";
import { WebView } from "react-native-webview";

// Razorpay Checkout runs inside this one WebView (the single third-party flow that may be a WebView). The page
// loads Razorpay's own checkout.js, opens it at once and reports the result back as a message:
//   {type:"success", paymentId, orderId, signature} | {type:"failed", description} | {type:"dismiss"}
// UPI apps (upi://, intent://, gpay://, phonepe:// ...) are opened with the phone's app picker.
const safeJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");

const buildHtml = (options) => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#fff}</style></head><body>
<script src="https://checkout.razorpay.com/v1/checkout.js"></script>
<script>
(function(){
  function send(m){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
  var opts = ${safeJson(options)};
  opts.handler = function(r){ send({type:"success", paymentId:r.razorpay_payment_id, orderId:r.razorpay_order_id, signature:r.razorpay_signature}); };
  opts.modal = { ondismiss: function(){ send({type:"dismiss"}); } };
  function start(){
    if(!window.Razorpay){ send({type:"failed", description:"Razorpay could not load. Check your internet."}); return; }
    var rzp = new window.Razorpay(opts);
    rzp.on("payment.failed", function(f){ send({type:"failed", description:(f && f.error && f.error.description) || "Gateway error"}); });
    rzp.open();
  }
  if(window.Razorpay) start(); else window.addEventListener("load", start);
})();
</script></body></html>`;

export default function RazorpayCheckout({ visible, options, onSuccess, onFailed, onDismiss }) {
  const doneRef = useRef(false);
  const html = useMemo(() => (options ? buildHtml(options) : ""), [options]);
  if (!visible || !options) return null;

  const finish = (fn, arg) => {
    if (doneRef.current) return;
    doneRef.current = true;
    fn?.(arg);
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => finish(onDismiss)} statusBarTranslucent>
      <View style={styles.root}>
        <WebView
          originWhitelist={["*"]}
          source={{ html, baseUrl: "https://checkout.razorpay.com" }}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color="#2875E8" />
            </View>
          )}
          onMessage={(event) => {
            let msg = null;
            try {
              msg = JSON.parse(event.nativeEvent.data);
            } catch {
              return;
            }
            if (msg?.type === "success") finish(onSuccess, msg);
            else if (msg?.type === "failed") finish(onFailed, msg.description);
            else if (msg?.type === "dismiss") finish(onDismiss);
          }}
          onShouldStartLoadWithRequest={(request) => {
            const url = String(request.url || "");
            if (/^(https?:|about:|data:|blob:)/i.test(url)) return true;
            Linking.openURL(url).catch(() => {});
            return false;
          }}
          onError={() => finish(onFailed, "Could not open the payment page. Check your internet.")}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  loading: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
});
