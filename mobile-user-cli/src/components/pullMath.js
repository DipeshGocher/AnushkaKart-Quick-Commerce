// Numbers of the pull-to-refresh (components/PullToRefresh.js). Kept apart so they can be tested.
export const HOLD = 56; // room for the spinner while the page is being read
export const TRIGGER = 64; // pulled further than this, letting go refreshes
export const MAX_PULL = 110;

// the page follows the finger at half speed, up to a limit
export function pullDistance(drag) {
  "worklet";
  if (!(drag > 0)) return 0;
  return Math.min(MAX_PULL, drag * 0.5);
}

export function shouldRefresh(pull) {
  "worklet";
  return pull >= TRIGGER;
}
