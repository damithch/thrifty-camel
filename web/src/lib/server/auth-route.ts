import "server-only";
import { backendUrl, jsonError, sameOrigin, saveToken } from "./backend";

/** Sends sign-up or log-in to the backend, keeps the token in a cookie, returns only the user. */
export async function forwardAuth(request: Request, backendPath: string) {
  if (!sameOrigin(request)) return jsonError("request blocked", 403);
  let body: string;
  try {
    body = JSON.stringify(await request.json());
  } catch {
    return jsonError("send JSON", 400);
  }
  let res: Response;
  try {
    res = await fetch(backendUrl(backendPath), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      cache: "no-store",
    });
  } catch {
    return jsonError("can't reach the server, try again in a moment", 502);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return Response.json(data, { status: res.status });
  await saveToken(data.token);
  return Response.json({ user: data.user });
}
