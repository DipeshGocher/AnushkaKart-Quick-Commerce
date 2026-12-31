// Notices that something changed on the server. Plain JavaScript (no React Native) so it can be tested.
//
// While the app is open it asks for the server's counters every few seconds; a counter that moved means an
// admin or a seller saved something. When the app comes back after a while, everything is treated as changed.
export const TOPICS = ["catalog", "content", "activity"];

export function createLiveEngine({
  fetchVersion, // () => Promise<{catalog, content, activity} | null>
  onChange, // (topics) => void
  pollMs = 10000,
  // wait a little before reloading: the server's processes need a moment to drop their caches,
  // and thousands of phones must not ask in the same second
  settleMs = 1500,
  jitterMs = 1500,
  awayMs = 5000, // shorter trips out of the app (notification shade, a permission box) reload nothing by themselves
  timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
  now = () => Date.now(),
  random = () => Math.random(),
}) {
  let running = false;
  let run = 0; // an answer that was asked for before stop() is ignored
  let seen = null;
  let pollTimer = null;
  let sendTimer = null;
  let stoppedAt = null;
  let holds = 0;
  const waiting = new Set();

  const clearSend = () => {
    if (sendTimer !== null) timers.clear(sendTimer);
    sendTimer = null;
  };

  const send = () => {
    clearSend();
    if (!running || holds > 0 || !waiting.size) return;
    const topics = TOPICS.filter((t) => waiting.has(t));
    waiting.clear();
    onChange(topics);
  };

  const sendSoon = () => {
    if (sendTimer === null && holds === 0) sendTimer = timers.set(send, settleMs + random() * jitterMs);
  };

  const check = async (mine) => {
    try {
      const next = await fetchVersion();
      if (mine !== run) return;
      if (next) {
        if (seen) TOPICS.forEach((t) => next[t] !== seen[t] && waiting.add(t));
        seen = next;
        if (waiting.size) sendSoon();
      }
    } catch {
      // no internet, or a server without this address yet: try again later
    }
    if (mine === run) pollTimer = timers.set(() => check(mine), pollMs);
  };

  return {
    start() {
      if (running) return;
      running = true;
      run += 1;
      const away = stoppedAt === null ? 0 : now() - stoppedAt;
      stoppedAt = null;
      if (away >= awayMs) {
        seen = null; // the counters read now are the new starting point
        TOPICS.forEach((t) => waiting.add(t));
        send();
      } else if (waiting.size) {
        sendSoon();
      }
      check(run);
    },
    stop() {
      if (!running) return;
      running = false;
      run += 1;
      stoppedAt = now();
      if (pollTimer !== null) timers.clear(pollTimer);
      pollTimer = null;
      clearSend();
    },
    // the customer pulled the page down: everything, now
    refreshAll() {
      clearSend();
      waiting.clear();
      onChange([...TOPICS]);
    },
    // while a payment is running nothing is reloaded; what changed is delivered afterwards
    hold() {
      holds += 1;
      clearSend();
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holds -= 1;
        if (holds === 0 && running && waiting.size) sendSoon();
      };
    },
  };
}
