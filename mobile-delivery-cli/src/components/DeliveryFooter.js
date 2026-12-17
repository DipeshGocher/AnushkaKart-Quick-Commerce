import { StyleSheet, Text, View } from "react-native";
import { Image } from "./Img";
import { fonts } from "../theme";

// The tagline + rider picture at the bottom of the dashboard / history pages (web: DeliveryFooter.jsx)
export default function DeliveryFooter() {
  return (
    <View style={s.wrap}>
      <Text style={s.big}>India's last{"\n"}minute app ❤️</Text>
      <Text style={s.name}>Anushka Connect</Text>
      <Image source={require("../../assets/deliveryboybg.png")} style={s.img} contentFit="contain" />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: "center", marginTop: 32, paddingTop: 24 },
  big: { fontFamily: fonts.black, fontSize: 28, lineHeight: 31, color: "#d0dbe3", textAlign: "center" },
  name: { fontFamily: fonts.black, fontSize: 22, color: "#d0dbe3", marginTop: 8, marginBottom: 24 },
  img: { width: 240, height: 200, opacity: 0.95 },
});
