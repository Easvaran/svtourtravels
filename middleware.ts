import { NextResponse, NextRequest } from "next/server";
import { requiresAdminForApi } from "./lib/admin-api-auth";
import { verifyAdminSessionToken } from "./lib/admin-auth";

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const token = request.cookies.get("admin_auth")?.value;
  const isAuthenticated = await verifyAdminSessionToken(token);

  if (path.startsWith("/api/") && requiresAdminForApi(path, request.method)) {
    if (!isAuthenticated) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.next();
  }

  const isPublicPath = path === "/login" || path === "/admin/login";
  const isAdminPath = path.startsWith("/admin") && path !== "/admin/login";

  if (isPublicPath && isAuthenticated) {
    return NextResponse.redirect(new URL("/admin", request.url));
  }

  if (isAdminPath && !isAuthenticated) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/login", "/api/:path*"],
};
