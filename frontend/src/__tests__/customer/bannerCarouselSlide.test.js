import fs from "node:fs";
import path from "node:path";

/**
 * Guards for the home hero banner slide. Found in a real Chrome (touch swipe) before the fix:
 *  - the drag area was fixed to "0 to 0", so touching banner 2 or later pulled the strip ~300px back towards
 *    banner 1 in ONE frame, and then it slid on: the "glitch / fast / back and forth" the customer saw;
 *  - the slide itself was a stiff spring (about 0.5 s, 37px per frame).
 * Fixed: the drag area runs from the last banner to the first, and the slide is a calm 0.7 s ease-in-out.
 */
const source = fs.readFileSync(
  path.resolve(__dirname, "../../modules/customer/components/experience/ExperienceBannerCarousel.jsx"),
  "utf8",
);

describe("home hero banner: one calm slide at a time", () => {
  it("the drag area is never the fixed 0-to-0 box that pulled the strip back", () => {
    expect(source).not.toMatch(/dragConstraints=\{\{\s*left:\s*0,\s*right:\s*0\s*\}\}/);
    expect(source).toMatch(/dragConstraints=\{\{\s*left:\s*cardStep\s*\?\s*-\(maxActiveIndex \* cardStep\)\s*:\s*0,\s*right:\s*0\s*\}\}/);
  });

  it("the slide is a slow tween (about 0.7 s), not a stiff spring", () => {
    expect(source).toMatch(/type:\s*"tween",\s*duration:\s*0\.7/);
    expect(source).not.toMatch(/type:\s*"spring"/);
  });

  it("only ONE place moves the strip after a swipe (it used to be started twice)", () => {
    const starts = source.match(/controls\.start\(/g) || [];
    expect(starts.length).toBe(2); // the effect that follows the active banner + the snap-back of a tiny drag
  });

  it("the next banner is loaded before it slides in", () => {
    expect(source).toMatch(/loading=\{idx <= activeIndex \+ 1 \? "eager" : "lazy"\}/);
  });
});
