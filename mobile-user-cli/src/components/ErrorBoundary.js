import { Component } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { colors, fonts, radius } from "../theme";

// One app-level boundary: a crashing screen shows a simple retry screen instead of a blank one.
export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {}
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={styles.box}>
        <Text style={styles.title}>Something went wrong</Text>
        <Pressable style={styles.btn} onPress={() => this.setState({ failed: false })}>
          <Text style={styles.btnText}>Retry</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, padding: 24 },
  title: { fontFamily: fonts.semibold, fontSize: 16, color: colors.foreground, marginBottom: 16 },
  btn: { backgroundColor: colors.primary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: radius.lg },
  btnText: { fontFamily: fonts.semibold, color: colors.white, fontSize: 14 },
});
