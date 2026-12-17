import { Text, View, Linking, StyleSheet } from "react-native";
import { fonts } from "../theme";

// A small renderer for the simple HTML of the legal pages (div, p, h1-h6, ul/ol/li, strong/b, em/i, u, a, br).
// Scripts, styles and unknown tags are skipped (their text is kept), so admin-written HTML cannot run anything.
const VOID = new Set(["br", "hr", "img", "input", "meta", "link"]);
const SKIP = new Set(["script", "style", "iframe", "object", "embed"]);
const INLINE = new Set(["strong", "b", "em", "i", "u", "a", "span", "small", "code", "br", "#text"]);

const decode = (s) =>
  s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)));

function parse(html) {
  const root = { tag: "root", attrs: "", children: [] };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*)>|([^<]+)/g;
  let m;
  let skipDepth = 0;
  while ((m = re.exec(String(html || "")))) {
    if (m[4] !== undefined) {
      if (!skipDepth) stack[stack.length - 1].children.push({ tag: "#text", text: decode(m[4]) });
      continue;
    }
    if (!m[2]) continue; // comment
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    if (SKIP.has(tag)) {
      skipDepth += closing ? -1 : 1;
      if (skipDepth < 0) skipDepth = 0;
      continue;
    }
    if (skipDepth) continue;
    if (closing) {
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tag === tag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    const node = { tag, attrs: m[3] || "", children: [] };
    stack[stack.length - 1].children.push(node);
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3] || "")) stack.push(node);
  }
  return root;
}

const attr = (node, name) => {
  const m = new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, "i").exec(node.attrs || "");
  return m ? m[2] ?? m[3] ?? "" : "";
};

function renderInline(nodes, keyPrefix, baseStyle) {
  return nodes.map((n, i) => {
    const key = `${keyPrefix}-${i}`;
    if (n.tag === "#text") return n.text;
    if (n.tag === "br") return "\n";
    const kids = renderInline(n.children, key, baseStyle);
    if (n.tag === "strong" || n.tag === "b") return <Text key={key} style={styles.bold}>{kids}</Text>;
    if (n.tag === "em" || n.tag === "i") return <Text key={key} style={styles.italic}>{kids}</Text>;
    if (n.tag === "u") return <Text key={key} style={{ textDecorationLine: "underline" }}>{kids}</Text>;
    if (n.tag === "a") {
      const href = attr(n, "href");
      const ok = /^(https?:|mailto:|tel:)/i.test(href);
      return (
        <Text key={key} style={styles.link} onPress={ok ? () => Linking.openURL(href).catch(() => {}) : undefined}>
          {kids}
        </Text>
      );
    }
    return <Text key={key}>{kids}</Text>;
  });
}

const BLOCK_STYLE = {
  h1: { fontFamily: fonts.bold, fontSize: 20, color: "#0F172A", lineHeight: 28, marginBottom: 6 },
  h2: { fontFamily: fonts.bold, fontSize: 18, color: "#0F172A", lineHeight: 26, marginBottom: 6 },
  h3: { fontFamily: fonts.bold, fontSize: 16, color: "#0F172A", lineHeight: 24, marginBottom: 4 },
  h4: { fontFamily: fonts.bold, fontSize: 15, color: "#0F172A", lineHeight: 22, marginBottom: 4 },
  h5: { fontFamily: fonts.bold, fontSize: 14, color: "#0F172A", lineHeight: 22, marginBottom: 4 },
  h6: { fontFamily: fonts.bold, fontSize: 14, color: "#0F172A", lineHeight: 22, marginBottom: 4 },
  p: { fontFamily: fonts.regular, fontSize: 14, color: "#334155", lineHeight: 22, marginBottom: 8 },
};

function Blocks({ nodes, keyPrefix, textStyle, listLevel = 0 }) {
  const out = [];
  let run = [];
  const flush = (k) => {
    if (!run.length) return;
    const content = renderInline(run, `${keyPrefix}-r${k}`);
    if (content.some((c) => typeof c !== "string" || c.trim())) {
      out.push(<Text key={`${keyPrefix}-t${k}`} style={[styles.base, textStyle]}>{content}</Text>);
    }
    run = [];
  };
  nodes.forEach((n, i) => {
    if (INLINE.has(n.tag)) {
      run.push(n);
      return;
    }
    flush(i);
    const key = `${keyPrefix}-${i}`;
    if (BLOCK_STYLE[n.tag]) {
      out.push(<Text key={key} style={BLOCK_STYLE[n.tag]}>{renderInline(n.children, key)}</Text>);
    } else if (n.tag === "ul" || n.tag === "ol") {
      let count = 0;
      out.push(
        <View key={key} style={{ marginBottom: 8, paddingLeft: 4 }}>
          {n.children
            .filter((c) => c.tag === "li")
            .map((li, j) => {
              count += 1;
              return (
                <View key={`${key}-${j}`} style={{ flexDirection: "row", gap: 8, marginBottom: 4 }}>
                  <Text style={[styles.base, textStyle]}>{n.tag === "ol" ? `${count}.` : "•"}</Text>
                  <View style={{ flex: 1 }}>
                    <Blocks nodes={li.children} keyPrefix={`${key}-${j}`} textStyle={textStyle} listLevel={listLevel + 1} />
                  </View>
                </View>
              );
            })}
        </View>,
      );
    } else if (n.tag === "hr") {
      out.push(<View key={key} style={{ height: 1, backgroundColor: "#E2E8F0", marginVertical: 8 }} />);
    } else {
      // div, section, article, ... : a box (the amber notice of the delivery text gets its colours)
      const cls = attr(n, "class");
      const boxed = /bg-amber-50/.test(cls);
      out.push(
        <View key={key} style={[{ marginBottom: 16 }, boxed && styles.amberBox]}>
          <Blocks nodes={n.children} keyPrefix={key} textStyle={boxed ? styles.amberText : textStyle} listLevel={listLevel} />
        </View>,
      );
    }
  });
  flush("end");
  return <>{out}</>;
}

export default function HtmlText({ html, textStyle }) {
  const tree = parse(html);
  return <Blocks nodes={tree.children} keyPrefix="h" textStyle={textStyle} />;
}

const styles = StyleSheet.create({
  base: { fontFamily: fonts.regular, fontSize: 14, color: "#334155", lineHeight: 22 },
  bold: { fontFamily: fonts.bold },
  italic: { fontStyle: "italic" },
  link: { color: "#6666FF", textDecorationLine: "underline" },
  amberBox: { backgroundColor: "#FFFBEB", borderWidth: 1, borderColor: "#FCD34D", padding: 14, borderRadius: 12 },
  amberText: { color: "#78350F", fontSize: 12, lineHeight: 18 },
});
