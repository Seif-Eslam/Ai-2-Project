// API client: bearer tokens, automatic refresh with rotation, ProblemDetails errors.
const BASE = (window.SHOPINTENT_API || "").replace(/\/$/, "");
const KEY = "shopintent.auth";

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.title || `Request failed (${status})`);
    this.status = status;
    this.code = body?.code || "error";
    this.data = body?.data;
  }
}

// tokens live in localStorage when "remember me" is on, otherwise in sessionStorage
export const session = {
  get() {
    const raw = localStorage.getItem(KEY) || sessionStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : null;
  },
  set(auth, remember) {
    const store = remember ?? localStorage.getItem(KEY) !== null ? localStorage : sessionStorage;
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    store.setItem(KEY, JSON.stringify(auth));
  },
  clear() {
    localStorage.removeItem(KEY); sessionStorage.removeItem(KEY);
    localStorage.removeItem("shopintent.batch"); localStorage.removeItem("shopintent.visit");
  },
};

let refreshing = null;
async function refreshTokens() {
  const s = session.get();
  if (!s?.refreshToken) throw new ApiError(401, { code: "unauthorized" });
  refreshing ??= fetch(`${BASE}/api/auth/refresh`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: s.refreshToken }),
  }).then(async (r) => {
    const body = await r.json().catch(() => null);
    if (!r.ok) { session.clear(); throw new ApiError(r.status, body); }
    session.set(body, localStorage.getItem(KEY) !== null);
    return body;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

export async function api(path, { method = "GET", body, form, raw = false, auth = true, retry = true } = {}) {
  const headers = {};
  const s = session.get();
  if (auth && s?.accessToken) headers.Authorization = `Bearer ${s.accessToken}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  } catch {
    throw new ApiError(0, { title: "Cannot reach the server. Check that the API is running.", code: "network" });
  }
  if (res.status === 401 && auth && retry && s?.refreshToken && !path.startsWith("/api/auth/")) {
    await refreshTokens().catch(() => { window.dispatchEvent(new Event("auth:expired")); throw new ApiError(401, { title: "Session expired." }); });
    return api(path, { method, body, form, raw, auth, retry: false });
  }
  if (res.status === 401 && auth && !path.startsWith("/api/auth/")) window.dispatchEvent(new Event("auth:expired"));
  if (raw && res.ok) return res;
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export async function download(path, fallbackName) {
  const res = await api(path, { raw: true });
  const cd = res.headers.get("Content-Disposition") || "";
  const name = /filename="?([^";]+)/.exec(cd)?.[1] || fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
