import { AppWindow, BatteryFull, Calendar, Camera, CircleDot, Cpu, FileBadge, Globe, HardDrive, MemoryStick, Monitor, Package, Palette, Ruler, Leaf, Sprout, Wheat, Warehouse, ScanFace, ShieldCheck, Signal, Smartphone, Tag, Volume2, Weight } from "lucide-react-native";

// Port of frontend/src/shared/utils/specIcons.js: the picture shown with a key detail (Display, Camera, Battery ...),
// chosen from the NAME of the detail. First rule that matches wins.
const RULES = [
  [/storage\s*instruction|how\s*to\s*store|\bstore\b/, Warehouse],
  [/diet|\bveg\b|non-?veg|vegetarian/, Leaf],
  [/organic/, Sprout],
  [/ingredient/, Wheat],
  [/front\s*camera|selfie/, ScanFace],
  [/camera|megapixel|\bmp\b/, Camera],
  [/battery|mah|charging|charger/, BatteryFull],
  [/processor|chipset|\bcpu\b|\bsoc\b/, Cpu],
  [/\bram\b|memory/, MemoryStick],
  [/storage|\brom\b|capacity|hard\s*disk|\bssd\b/, HardDrive],
  [/display|screen|resolution|panel/, Smartphone],
  [/monitor|refresh/, Monitor],
  [/operating\s*system|\bos\b|android|\bios\b/, AppWindow],
  [/network|5g|4g|sim|connectivity|bluetooth|wifi|wi-fi/, Signal],
  [/warranty|guarantee|insurance/, ShieldCheck],
  [/brand|manufacturer|company/, Tag],
  [/colou?r|shade/, Palette],
  [/weight/, Weight],
  [/size|length|width|height|dimension|breadth/, Ruler],
  [/country|origin|made in/, Globe],
  [/speaker|audio|sound/, Volume2],
  [/shelf\s*life|expiry|expire|date|year/, Calendar],
  [/fssai|licen[cs]e|certificate|model|type/, FileBadge],
  [/pack|quantity|container|box/, Package],
];

export function iconForSpec(label) {
  const text = String(label || "").toLowerCase();
  const hit = RULES.find(([re]) => re.test(text));
  return hit ? hit[1] : CircleDot;
}
