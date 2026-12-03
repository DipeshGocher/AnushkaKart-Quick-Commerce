import fs from "fs";
import path from "path";

const SRC = path.resolve(__dirname, "../..");

const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" || e.name === "node_modules" ? [] : walk(p);
    return /\.(jsx?|tsx?)$/.test(e.name) ? [p] : [];
  });

/**
 * A map that stayed on its spinner (or crashed) when another screen had already loaded Google Maps with other
 * libraries. Every screen must load Google Maps through the one shared loader, never through its own.
 */
describe("Google Maps is loaded in ONE way", () => {
  const files = walk(SRC);

  it("nobody loads Google Maps with its own useJsApiLoader / LoadScript", () => {
    const offenders = files.filter((f) => /useJsApiLoader\s*\(|<LoadScript\b|<LoadScriptNext\b/.test(fs.readFileSync(f, "utf8")) && !f.endsWith("useGoogleMaps.js"));
    expect(offenders.map((f) => path.relative(SRC, f))).toEqual([]);
  });

  it("the map screens use the shared useGoogleMaps hook", () => {
    for (const rel of [
      "shared/components/MapPicker.jsx",
      "modules/customer/components/order/LiveTrackingMap.jsx",
      "modules/delivery/components/DeliveryTrackingMap.jsx",
      "modules/admin/pages/SellerLocations.jsx",
    ]) {
      expect(fs.readFileSync(path.join(SRC, rel), "utf8")).toContain("useGoogleMaps()");
    }
  });

  it("the shared loader asks for both libraries (places for search, geometry for tracking)", () => {
    expect(fs.readFileSync(path.join(SRC, "core/services/googleMapsLoader.js"), "utf8")).toContain("libraries=geometry,places");
  });

  it("the hook gives an error instead of an endless spinner", () => {
    const hook = fs.readFileSync(path.join(SRC, "core/hooks/useGoogleMaps.js"), "utf8");
    expect(hook).toMatch(/took too long/);
    expect(hook).toMatch(/LOAD_TIMEOUT_MS/);
  });
});
