import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL, hasDatabase } from "@/lib/supabase/config";

/**
 * Keeps the session cookie fresh and blocks unauthenticated access. With no
 * database configured the app is running on demo data and there is nothing to
 * protect, so it passes straight through.
 */
export async function middleware(req: NextRequest) {
  if (!hasDatabase) return NextResponse.next();

  const res = NextResponse.next({ request: req });
  const db = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await db.auth.getUser();
  if (!data.user) {
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    return NextResponse.redirect(to);
  }
  return res;
}

export const config = {
  matcher: ["/((?!login|auth|_next/static|_next/image|favicon.ico).*)"],
};
