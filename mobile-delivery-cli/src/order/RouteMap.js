import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Image } from "../components/Img";
import Svg, { Circle, Path, Polyline, Rect } from "react-native-svg";
import * as Location from "../native/location";
import { deliveryApi } from "../api/deliveryApi";
import { ensureLocationPermission, getCachedDeliveryPartnerLocation, saveDeliveryPartnerLocation } from "../utils/deliveryLastLocation";
import { decodePolyline } from "./polyline";
import { fonts } from "../theme";

const ROUTE_REFRESH_THRESHOLD_M = 150;
const ROUTE_REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const LOCATION_POST_INTERVAL_MS = 5000;
const PAD = 36;

const finite = (n) => typeof n === "number" && Number.isFinite(n);

/** GeoJSON [lng, lat] -> { lat, lng } ([0,0] is the "never set" default of a store, not a real place) */
function coordsToLatLng(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!finite(lat) || !finite(lng)) return null;
  if (Math.abs(lat) < 1e-5 && Math.abs(lng) < 1e-5) return null;
  return { lat, lng };
}

function distanceMeters(a, b) {
  if (!a || !b || !finite(a.lat) || !finite(a.lng) || !finite(b.lat) || !finite(b.lng)) return null;
  const r = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export function destinationForPhase(order, phase) {
  const isReturn = order?.returnStatus && order.returnStatus !== "none";
  const storePoint = coordsToLatLng(order?.seller?.location?.coordinates);
  const loc = order?.address?.location;
  const customerPoint = loc && finite(loc.lat) && finite(loc.lng) ? { lat: loc.lat, lng: loc.lng } : null;
  if (phase === "pickup") return isReturn ? customerPoint : storePoint;
  return isReturn ? storePoint : customerPoint;
}

// The live route view. The web draws it on a Google map; the app draws the road line and the pins itself (no map
// tiles, so no Maps key is needed) and keeps sending the rider's position while this screen is open.
function RouteMapInner({ orderId, phase, order, onRouteStatsChange }) {
  const cached = getCachedDeliveryPartnerLocation();
  const [rider, setRider] = useState(cached ? { lat: cached.lat, lng: cached.lng } : null);
  const [heading, setHeading] = useState(0);
  const [routeData, setRouteData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [noGps, setNoGps] = useState(false);

  const riderRef = useRef(rider);
  const lastFetch = useRef({ at: 0, phase: null, orderId: null });
  const routeOrigin = useRef(null);
  const routeInFlight = useRef(false);
  const routeAbort = useRef(null);
  const lastPost = useRef(0);
  const postInFlight = useRef(false);
  const postAbort = useRef(null);

  // Live position (foreground only): shown on the route and sent to the server every 5 s
  useEffect(() => {
    let sub = null;
    let stopped = false;
    (async () => {
      const ok = await ensureLocationPermission().catch(() => false);
      if (stopped) return;
      if (!ok) {
        setNoGps(true);
        return;
      }
      try {
        sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 5000, distanceInterval: 5 }, (pos) => {
          const { latitude: lat, longitude: lng, accuracy, heading: h, speed } = pos.coords;
          saveDeliveryPartnerLocation(lat, lng);
          riderRef.current = { lat, lng };
          setRider({ lat, lng });
          if (finite(h) && h >= 0) setHeading(h);
          const now = Date.now();
          if (now - lastPost.current < LOCATION_POST_INTERVAL_MS || postInFlight.current) return;
          lastPost.current = now;
          postInFlight.current = true;
          postAbort.current?.abort();
          const controller = new AbortController();
          postAbort.current = controller;
          deliveryApi
            .postLocation({ lat, lng, accuracy, heading: h, speed, orderId: orderId || null }, { signal: controller.signal, timeout: 8000 })
            .catch(() => {})
            .finally(() => {
              postInFlight.current = false;
              if (postAbort.current === controller) postAbort.current = null;
            });
        });
        if (stopped) sub.remove();
      } catch {
        setNoGps(true);
      }
    })();
    return () => {
      stopped = true;
      sub?.remove();
      postAbort.current?.abort();
      postAbort.current = null;
      postInFlight.current = false;
    };
  }, [orderId]);

  const fetchRoute = useCallback(async () => {
    const current = riderRef.current;
    if (!orderId || !current || routeInFlight.current) return;
    const now = Date.now();
    const same = lastFetch.current.phase === phase && lastFetch.current.orderId === orderId;
    const drift = routeOrigin.current ? distanceMeters(routeOrigin.current, current) : null;
    if (same && lastFetch.current.at && now - lastFetch.current.at < ROUTE_REFRESH_INTERVAL_MS && (drift === null || drift < ROUTE_REFRESH_THRESHOLD_M)) return;
    lastFetch.current = { at: now, phase, orderId };
    routeInFlight.current = true;
    routeAbort.current?.abort();
    const controller = new AbortController();
    routeAbort.current = controller;
    setLoading(true);
    try {
      const res = await deliveryApi.getOrderRoute(orderId, { phase, originLat: current.lat, originLng: current.lng, _t: now }, { signal: controller.signal });
      if (res.data?.success) {
        setRouteData(res.data.result || res.data.data || null);
        routeOrigin.current = { lat: current.lat, lng: current.lng };
      }
    } catch {
      setRouteData((prev) => prev || { degraded: true });
    } finally {
      routeInFlight.current = false;
      if (routeAbort.current === controller) routeAbort.current = null;
      setLoading(false);
    }
  }, [orderId, phase]);

  useEffect(() => {
    setRouteData((prev) => (prev?.phase === phase ? prev : null));
    lastFetch.current = { at: 0, phase: null, orderId: null };
    routeOrigin.current = null;
  }, [orderId, phase]);

  const hasRider = Boolean(rider);
  useEffect(() => {
    if (!hasRider) return undefined;
    fetchRoute();
    const iv = setInterval(fetchRoute, ROUTE_REFRESH_INTERVAL_MS);
    return () => {
      clearInterval(iv);
      routeAbort.current?.abort();
      routeAbort.current = null;
      routeInFlight.current = false;
    };
  }, [hasRider, fetchRoute]);

  const isReturn = order?.returnStatus && order.returnStatus !== "none";
  const dest = useMemo(() => {
    const fromOrder = destinationForPhase(order, phase);
    if (fromOrder) return fromOrder;
    const rd = routeData?.destination;
    return rd && finite(rd.lat) && finite(rd.lng) ? { lat: rd.lat, lng: rd.lng } : null;
  }, [order, phase, routeData]);

  useEffect(() => {
    onRouteStatsChange?.({
      phase,
      rider,
      destination: dest,
      routeDurationSeconds: Number(routeData?.duration) || null,
      routeDistanceMeters: Number(routeData?.distanceMeters ?? routeData?.distance) || null,
    });
  }, [onRouteStatsChange, phase, rider, dest, routeData]);

  const path = useMemo(() => decodePolyline(routeData?.polyline), [routeData?.polyline]);

  // Fit everything (road line, rider, destination) into the box
  const view = useMemo(() => {
    const pts = [...path];
    if (rider) pts.push(rider);
    if (dest) pts.push(dest);
    if (!pts.length || !size.w || !size.h) return null;
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    let minLat = Math.min(...lats);
    let maxLat = Math.max(...lats);
    let minLng = Math.min(...lngs);
    let maxLng = Math.max(...lngs);
    const midLat = (minLat + maxLat) / 2;
    const k = Math.cos((midLat * Math.PI) / 180) || 1;
    // never zoom closer than about 300 m across
    const minSpan = 0.003;
    if (maxLat - minLat < minSpan) {
      minLat -= minSpan / 2;
      maxLat += minSpan / 2;
    }
    if ((maxLng - minLng) * k < minSpan) {
      const c = (minLng + maxLng) / 2;
      minLng = c - minSpan / (2 * k);
      maxLng = c + minSpan / (2 * k);
    }
    const spanX = (maxLng - minLng) * k;
    const spanY = maxLat - minLat;
    const scale = Math.min((size.w - PAD * 2) / spanX, (size.h - PAD * 2) / spanY);
    const offX = (size.w - spanX * scale) / 2;
    const offY = (size.h - spanY * scale) / 2;
    return (p) => ({ x: offX + (p.lng - minLng) * k * scale, y: offY + (maxLat - p.lat) * scale });
  }, [path, rider, dest, size]);

  const pinSource = useMemo(() => {
    const toStore = phase === "pickup" ? !isReturn : isReturn;
    return toStore ? require("../../assets/store-pin.png") : require("../../assets/customer-pin.png");
  }, [phase, isReturn]);

  const pts = view ? path.map((p) => view(p)) : [];
  const riderXY = view && rider ? view(rider) : null;
  const destXY = view && dest ? view(dest) : null;

  return (
    <View style={s.box} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {view ? (
        <Svg width={size.w} height={size.h}>
          <Rect x={0} y={0} width={size.w} height={size.h} fill="#EEF2F7" />
          {pts.length > 1 ? (
            <>
              <Polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#FFFFFF" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
              <Polyline points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#2563eb" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.95} />
            </>
          ) : null}
          {riderXY ? (
            <>
              <Circle cx={riderXY.x} cy={riderXY.y} r={18} fill="rgba(102,102,255,0.18)" />
              <Circle cx={riderXY.x} cy={riderXY.y} r={11} fill="#6666FF" stroke="#fff" strokeWidth={3} />
              <Path d={`M ${riderXY.x} ${riderXY.y - 9} L ${riderXY.x + 5} ${riderXY.y + 3} L ${riderXY.x} ${riderXY.y} L ${riderXY.x - 5} ${riderXY.y + 3} Z`} fill="#fff" rotation={heading} origin={`${riderXY.x}, ${riderXY.y}`} />
            </>
          ) : null}
        </Svg>
      ) : (
        <View style={s.center}>
          {noGps ? (
            <Text style={s.msg}>Turn on Location (GPS) and allow it for this app to see the live route.</Text>
          ) : (
            <>
              <ActivityIndicator size="large" color="#6666FF" />
              <Text style={[s.msg, { marginTop: 8 }]}>Finding your location…</Text>
            </>
          )}
        </View>
      )}
      {destXY ? <Image source={pinSource} style={[s.pin, { left: destXY.x - 20, top: destXY.y - 40 }]} contentFit="contain" /> : null}
      {view && !dest ? <Text style={s.noDest}>Destination has no map location. Use the Navigate button below.</Text> : null}
      <View style={s.tag}>
        <Text style={s.tagText}>{loading ? "Updating route…" : "Tracking View"}</Text>
      </View>
      {routeData?.degraded ? (
        <View style={s.degraded}>
          <Text style={s.degradedText}>Route line is not available right now. You can still use the Navigate button.</Text>
        </View>
      ) : null}
    </View>
  );
}

// Redraw only when the order, the phase or the destination changes (the same rule as the web map).
const RouteMap = memo(RouteMapInner, (a, b) => {
  const da = destinationForPhase(a.order, a.phase);
  const db = destinationForPhase(b.order, b.phase);
  return a.orderId === b.orderId && a.phase === b.phase && da?.lat === db?.lat && da?.lng === db?.lng;
});
export default RouteMap;

const s = StyleSheet.create({
  box: { height: 340, backgroundColor: "#F1F5F9", overflow: "hidden" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  msg: { fontFamily: fonts.medium, fontSize: 12, color: "#64748B", textAlign: "center" },
  pin: { position: "absolute", width: 40, height: 40 },
  tag: { position: "absolute", bottom: 8, right: 8, backgroundColor: "rgba(255,255,255,0.95)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: "#E2E8F0" },
  tagText: { fontFamily: fonts.bold, fontSize: 10, color: "#475569" },
  degraded: { position: "absolute", top: 8, left: 8, maxWidth: "85%", backgroundColor: "rgba(255,251,235,0.95)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1, borderColor: "#FDE68A" },
  degradedText: { fontFamily: fonts.regular, fontSize: 10, color: "#78350F" },
  noDest: { position: "absolute", top: 8, left: 8, right: 8, textAlign: "center", fontFamily: fonts.medium, fontSize: 11, color: "#475569" },
});
