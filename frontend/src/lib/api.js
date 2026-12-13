// Where the Flask backend lives. Override with VITE_API_BASE at build time
// (for example https://ness-cpww.onrender.com) instead of editing each call.
export const API_BASE = (import.meta.env.VITE_API_BASE || "http://localhost:5000").replace(/\/$/, "");

export function authHeaders() {
  const token = localStorage.getItem("token");
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

/**
 * Send a request and parse the JSON reply. Never throws on a non-2xx: check
 * `ok`. It does throw when the server cannot be reached at all.
 */
export async function requestJson(method, path, body, { auth = true } = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: auth ? authHeaders() : { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export const getJson = (path, options) => requestJson("GET", path, undefined, options);
export const postJson = (path, body, options) => requestJson("POST", path, body, options);

/** The backend answers 401 (or 422 for a mangled token) when the login is missing or has run out. */
export const isSignedOut = (status) => status === 401 || status === 422;
