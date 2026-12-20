// Every call from the browser goes to this app's own /api/backend/..., which adds the
// log-in token (kept in an httpOnly cookie) and forwards it to the Rust API.

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

type Options = { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown };

async function request<T>(url: string, opts: Options = {}): Promise<T> {
  const res = await fetch(url, {
    method: opts.method ?? "GET",
    headers: opts.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: "no-store",
  });
  if (res.status === 401 && url.startsWith("/api/backend/")) {
    // A full page load on purpose: it drops everything held in memory for the old session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/login?next=" + encodeURIComponent(window.location.pathname);
    throw new ApiError("Please log in again", 401);
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = typeof data?.error === "string" ? data.error : "Something went wrong";
    throw new ApiError(msg.charAt(0).toUpperCase() + msg.slice(1), res.status);
  }
  return data as T;
}

/** path is the backend path after /api, e.g. "/vehicles". */
export function api<T>(path: string, opts?: Options) {
  return request<T>("/api/backend" + path, opts);
}

export function session<T>(action: "login" | "signup" | "logout", body?: unknown) {
  return request<T>("/api/session/" + action, { method: "POST", body: body ?? {} });
}

/** Builds "?from=...&to=..." leaving out empty values. */
export function qs(params: Record<string, string | undefined | null>) {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) s.set(k, v);
  const out = s.toString();
  return out ? "?" + out : "";
}
