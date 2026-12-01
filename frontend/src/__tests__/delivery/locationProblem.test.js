import { locationProblem } from "../../modules/delivery/utils/locationProblem";

describe("rider location problems are explained in plain words", () => {
  it("blocked (code 1): says to allow Location for the browser", () => {
    const e = locationProblem({ code: 1 });
    expect(e.locationMessage).toMatch(/blocked/i);
    expect(e.locationMessage).toMatch(/Settings/);
    expect(e.message).toBe(e.locationMessage);
  });

  it("too slow (code 3): says to turn on GPS and move to an open place", () => {
    expect(locationProblem({ code: 3 }).locationMessage).toMatch(/taking too long/i);
  });

  it("no signal (code 2), no reason, or nothing at all: says to turn on Location", () => {
    for (const input of [{ code: 2 }, {}, undefined, null, { code: "x" }]) {
      expect(locationProblem(input).locationMessage).toMatch(/could not find your location/i);
    }
  });

  it("it is a real Error, so a promise rejection carries it", async () => {
    await expect(Promise.reject(locationProblem({ code: 1 }))).rejects.toBeInstanceOf(Error);
  });
});
