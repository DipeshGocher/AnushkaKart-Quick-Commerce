import Svg, { Path, Rect, Circle, Defs, LinearGradient, Stop } from "react-native-svg";

// The bottom-bar icons of the web app, copied from components/layout/BottomNav.jsx.
const A = "#1D4ED8";
const I = "#3B526B";
const Grad = ({ id, stops }) => (
  <Defs>
    <LinearGradient id={id} x1="0%" y1="0%" x2="100%" y2="100%">
      {stops.map(([o, c]) => (
        <Stop key={o} offset={o} stopColor={c} />
      ))}
    </LinearGradient>
  </Defs>
);

export function HomeIcon({ active }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Grad id="navHomeGradActive" stops={[["0%", "#38BDF8"], ["50%", "#2563EB"], ["100%", "#1D4ED8"]]} />
      <Path
        d="M3.5 10.4L10.5 4.3C11.37 3.54 12.63 3.54 13.5 4.3L20.5 10.4C21.14 10.95 21.5 11.77 21.5 12.62V18.5C21.5 19.88 20.38 21 19 21H15.5C15.22 21 15 20.78 15 20.5V15.5C15 14.67 14.33 14 13.5 14H10.5C9.67 14 9 14.67 9 15.5V20.5C9 20.78 8.78 21 8.5 21H5C3.62 21 2.5 19.88 2.5 18.5V12.62C2.5 11.77 2.86 10.95 3.5 10.4Z"
        fill={active ? "url(#navHomeGradActive)" : "none"}
        stroke={active ? A : I}
        strokeWidth={active ? 1.6 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9.5 21V15.5C9.5 14.95 9.95 14.5 10.5 14.5H13.5C14.05 14.5 14.5 14.95 14.5 15.5V21"
        fill={active ? "#FFFFFF" : "none"}
        stroke={active ? "#FFFFFF" : "#64748B"}
        strokeWidth={1.6}
        strokeLinecap="round"
        opacity={active ? 0.95 : 0.75}
      />
      {active && <Circle cx={12} cy={8.5} r={1.25} fill="#FFFFFF" opacity={0.9} />}
    </Svg>
  );
}

export function CategoriesIcon({ active }) {
  const sw = active ? 1.5 : 1.8;
  const stroke = active ? A : I;
  const f = (idle, idleOpacity) => ({ fill: active ? "url(#navCatGradActive)" : idle, fillOpacity: active ? (idleOpacity ? 0.85 : 1) : idleOpacity ? 0.5 : 1 });
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Grad id="navCatGradActive" stops={[["0%", "#38BDF8"], ["100%", "#1D4ED8"]]} />
      <Rect x={3} y={3} width={7.5} height={7.5} rx={2.8} stroke={stroke} strokeWidth={sw} {...f("#E2E8F0", false)} />
      <Rect x={13.5} y={3} width={7.5} height={7.5} rx={2.8} stroke={stroke} strokeWidth={sw} {...f("#CBD5E1", true)} />
      <Rect x={3} y={13.5} width={7.5} height={7.5} rx={2.8} stroke={stroke} strokeWidth={sw} {...f("#CBD5E1", true)} />
      <Rect x={13.5} y={13.5} width={7.5} height={7.5} rx={2.8} stroke={stroke} strokeWidth={sw} {...f("#E2E8F0", false)} />
      {active && <Circle cx={6.75} cy={6.75} r={1.2} fill="#FFFFFF" />}
    </Svg>
  );
}

export function ProductsIcon({ active }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Grad id="navProdGradActive" stops={[["0%", "#38BDF8"], ["50%", "#2563EB"], ["100%", "#1D4ED8"]]} />
      <Path
        d="M4.5 8.5C4.5 7.4 5.4 6.5 6.5 6.5H17.5C18.6 6.5 19.5 7.4 19.5 8.5V17.5C19.5 19.43 17.93 21 16 21H8C6.07 21 4.5 19.43 4.5 17.5V8.5Z"
        fill={active ? "url(#navProdGradActive)" : "none"}
        stroke={active ? A : I}
        strokeWidth={active ? 1.6 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M8.5 7.5V5.5C8.5 3.57 10.07 2 12 2C13.93 2 15.5 3.57 15.5 5.5V7.5" stroke={active ? A : I} strokeWidth={active ? 2.2 : 2} strokeLinecap="round" />
      {active ? (
        <Path d="M10 13L12 11L14 13M12 11.5V16" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <Path d="M9 11.5C9 13.1569 10.3431 14.5 12 14.5C13.6569 14.5 15 13.1569 15 11.5" stroke={I} strokeWidth={1.8} strokeLinecap="round" />
      )}
    </Svg>
  );
}

export function ProfileIcon({ active }) {
  return (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
      <Grad id="navUserGradActive" stops={[["0%", "#38BDF8"], ["50%", "#2563EB"], ["100%", "#1E40AF"]]} />
      <Circle cx={12} cy={7.5} r={4.2} fill={active ? "url(#navUserGradActive)" : "none"} stroke={active ? A : I} strokeWidth={active ? 1.6 : 2} />
      {active && <Circle cx={13.3} cy={6.2} r={1.1} fill="#FFFFFF" opacity={0.9} />}
      <Path
        d="M4.5 19.5C4.5 16.18 7.85 13.5 12 13.5C16.15 13.5 19.5 16.18 19.5 19.5C19.5 20.33 18.83 21 18 21H6C5.17 21 4.5 20.33 4.5 19.5Z"
        fill={active ? "url(#navUserGradActive)" : "none"}
        stroke={active ? A : I}
        strokeWidth={active ? 1.6 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {active && <Path d="M10 14L12 16.5L14 14" stroke="#FFFFFF" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" opacity={0.9} />}
    </Svg>
  );
}

export function CartGlyph() {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={8} cy={21} r={1} fill="#FFFFFF" />
      <Circle cx={19} cy={21} r={1} fill="#FFFFFF" />
      <Path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
    </Svg>
  );
}
