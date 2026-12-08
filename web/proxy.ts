import { NextResponse, type NextRequest } from "next/server";

/** Basic auth for the whole dashboard. Any username; the password is DASHBOARD_PASSWORD. */
export function proxy(req: NextRequest) {
  const password = process.env.DASHBOARD_PASSWORD;
  if (!password) {
    // Fail closed in production; open in local dev for convenience.
    return process.env.VERCEL ? new NextResponse("DASHBOARD_PASSWORD is not set", { status: 503 }) : NextResponse.next();
  }
  const basic = req.headers.get("authorization")?.match(/^Basic (.+)$/i)?.[1];
  const given = basic ? atob(basic).split(":").slice(1).join(":") : null;
  if (given === password) return NextResponse.next();
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="Boligvagt", charset="UTF-8"' },
  });
}

export const config = { matcher: "/((?!_next/static|_next/image|favicon.ico).*)" };
