import { clearToken, jsonError, sameOrigin } from "@/lib/server/backend";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError("request blocked", 403);
  await clearToken();
  return Response.json({ ok: true });
}
