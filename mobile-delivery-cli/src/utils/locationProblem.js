/**
 * The rider could not be located. Turn the location error into a plain sentence that says what to do.
 * (web: utils/locationProblem.js; the words about the browser are now about the app.)
 *
 * @param {{ code?: number } | undefined} geoError code 1 blocked, 2 no signal, 3 too slow
 * @returns {Error & { locationMessage: string }}
 */
export function locationProblem(geoError) {
  const code = Number(geoError?.code);
  let message;
  if (code === 1) {
    message = "Location is blocked for this app. In your phone Settings, allow Location for Anushka Delivery, then tap again.";
  } else if (code === 3) {
    message = "Your location is taking too long. Turn on GPS, move to an open place and tap again.";
  } else {
    message = "We could not find your location. Turn on Location (GPS) on your phone and tap again.";
  }
  const err = new Error(message);
  err.locationMessage = message;
  return err;
}
