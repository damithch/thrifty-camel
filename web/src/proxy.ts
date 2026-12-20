import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const APP_PATHS = ["/dashboard", "/logs", "/reminders", "/reports", "/photos", "/prices", "/vehicles", "/admin"];
const AUTH_PATHS = ["/login", "/signup"];

/**
 * A quick check before pages load: no session cookie means the app pages send you to log in,
 * and a logged-in person skips the log-in pages. The backend still checks the token on every call.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasToken = request.cookies.has("tc_token");
  const inApp = APP_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

  if (inApp && !hasToken) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (hasToken && AUTH_PATHS.includes(pathname)) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
