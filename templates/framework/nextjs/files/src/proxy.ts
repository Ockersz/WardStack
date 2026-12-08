import { NextResponse, type NextRequest } from "next/server";
import { sessionCookieName, verifySession } from "@/wardstack/session";

/**
 * Optimistic check only: sends visitors without a valid session token to /login.
 * It is NOT the security boundary. Pages, server actions and API routes still
 * load the user from the database and check permissions themselves.
 */
const PUBLIC_PATHS = ["/login"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const claims = await verifySession(request.cookies.get(sessionCookieName())?.value);

  if (!claims && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  // Lets server layouts highlight the active nav item.
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
