import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { SUPABASE_ANON_KEY, SUPABASE_URL, hasDatabase } from "@/lib/supabase/config";

/**
 * Next 16 calls this file "proxy" (formerly middleware).
 * Keeps the session cookie fresh and blocks unauthenticated access. With no
 * database configured the app is running on demo data and there is nothing to
 * protect, so it passes straight through.
 */
export async function proxy(req: NextRequest) {
  // This exact route authenticates with CRON_SECRET, not a browser session.
  if (req.nextUrl.pathname === "/api/cron/campaigns") return NextResponse.next();
  if (!hasDatabase) return NextResponse.next();

  let res = NextResponse.next({ request: req });
  const db = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) req.cookies.set(name, value);
        res = NextResponse.next({ request: req });
        for (const { name, value, options } of list) res.cookies.set(name, value, options);
      },
    },
  });

  const { data } = await db.auth.getUser();
  if (!data.user) {
    // API callers expect JSON, not the HTML of a login page.
    if (req.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    }
    const to = req.nextUrl.clone();
    to.pathname = "/login";
    return NextResponse.redirect(to);
  }
  const { data: profile, error } = await db.from("profiles").select("role").eq("id", data.user.id).maybeSingle();
  if (error || !profile || !["admin", "operator", "viewer"].includes(profile.role)) {
    return new NextResponse("Your account is awaiting approval from an administrator.", { status: 403 });
  }
  return res;
}

export const config = {
  // Icons and the logo load on the signed-out login page too.
  matcher: ["/((?!login|auth|_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|maha-mark-light.png|maha-mark-dark.png).*)"],
};
