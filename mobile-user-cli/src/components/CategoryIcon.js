import { Image as ImageIcon, Tag } from "lucide-react-native";
import { SvgXml } from "react-native-svg";

// Category icons are stored as "fa6svg:<Name>:<url-encoded svg>" (see web CategoryIcon.jsx).
function svgFromIconId(iconId, color) {
  if (typeof iconId !== "string") return null;
  const first = iconId.indexOf(":");
  const second = iconId.indexOf(":", first + 1);
  if (first < 0 || second < 0) return null;
  try {
    const raw = decodeURIComponent(iconId.slice(second + 1));
    if (!raw.includes("<svg")) return null;
    return raw
      .replace(/currentColor/g, color)
      .replace(/height="1em"/, 'height="100%"')
      .replace(/width="1em"/, 'width="100%"');
  } catch {
    return null;
  }
}

export default function CategoryIcon({ iconId, isAll, size = 20, color = "#FFFFFF" }) {
  const xml = svgFromIconId(iconId, color);
  if (xml) return <SvgXml xml={xml} width={size} height={size} />;
  if (isAll) return <Tag size={size} color={color} fill={color} />;
  return <ImageIcon size={size} color={color} />;
}
