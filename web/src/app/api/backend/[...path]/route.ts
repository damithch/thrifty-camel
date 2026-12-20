import type { NextRequest } from "next/server";
import { backendUrl, clearToken, jsonError, readToken, sameOrigin } from "@/lib/server/backend";

/**
 * The browser calls /api/backend/<path>; this forwards it to the Rust API at /api/<path>
 * with the token from the httpOnly cookie as "Authorization: Bearer ...".
 */
async function forward(request: NextRequest, ctx: RouteContext<"/api/backend/[...path]">) {
  if (!sameOrigin(request)) return jsonError("request blocked", 403);
  const token = await readToken();
  if (!token) return jsonError("not logged in", 401);

  const { path } = await ctx.params;
  if (path.some((p) => p === ".." || p === ".")) return jsonError("bad path", 400);
  const target = backendUrl("/api/" + path.map(encodeURIComponent).join("/") + request.nextUrl.search);

  const init: RequestInit = {
    method: request.method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    cache: "no-store",
  };
  if (request.method !== "GET" && request.method !== "DELETE") {
    init.body = await request.text();
  }

  let res: Response;
  try {
    res = await fetch(target, init);
  } catch {
    return jsonError("can't reach the server, try again in a moment", 502);
  }
  if (res.status === 401) await clearToken();
  if (res.status === 204) return new Response(null, { status: 204 });
  const text = await res.text();
  return new Response(text || "{}", {
    status: res.status,
    headers: { "content-type": "application/json" },
  });
}

export { forward as GET, forward as POST, forward as PUT, forward as DELETE };
