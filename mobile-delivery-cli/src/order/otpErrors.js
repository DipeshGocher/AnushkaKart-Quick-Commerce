// The server puts a structured error under result.error (or error) — read both, as the web does.
export function structuredError(err) {
  const d = err?.response?.data || {};
  return (d.result && d.result.error) || (d.error && typeof d.error === "object" ? d.error : null) || {};
}
export function otpErrorMessage(err, fallback) {
  const st = structuredError(err);
  const d = err?.response?.data || {};
  return st.message || d.message || (err?.response ? "" : err?.message) || fallback;
}
