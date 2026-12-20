import "server-only";
import { cookies } from "next/headers";

/** Name of the httpOnly cookie that holds the backend's JWT. The browser's JavaScript can't read it. */
export const TOKEN_COOKIE = "tc_token";
const SEVEN_DAYS = 60 * 60 * 24 * 7; // the backend's tokens last 7 days

export function backendUrl(path: string): string {
  const base = process.env.API_BASE_URL ?? "http://localhost:3000";
  return base.replace(/\/+$/, "") + path;
}

export async function saveToken(token: string) {
  (await cookies()).set(TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SEVEN_DAYS,
  });
}

export async function clearToken() {
  (await cookies()).delete(TOKEN_COOKIE);
}

export async function readToken(): Promise<string | undefined> {
  return (await cookies()).get(TOKEN_COOKIE)?.value;
}

/**
 * Blocks requests that change data unless they come from this site's own pages
 * (the cookie is sent automatically, so this stops other sites posting on the user's behalf).
 */
export function sameOrigin(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return true;
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
