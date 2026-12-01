import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  // Not: Firebase Auth client-side'da çalıştığı için
  // proxy'de token kontrolü yapmak yerine,
  // client-side'da auth context ile kontrol yapacağız.
  // Bu proxy sadece temel routing için.

  const { pathname } = request.nextUrl;

  // Public routes
  const publicRoutes = ["/login"];
  const isPublicRoute = publicRoutes.some((route) => pathname.startsWith(route));

  if (isPublicRoute) {
    return NextResponse.next();
  }

  // Diğer tüm route'lar için devam et
  // (Auth kontrolü client-side'da yapılacak)
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (public folder)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
