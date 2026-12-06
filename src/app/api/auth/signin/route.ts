import { NextResponse } from "next/server";

/** Old NextAuth address. Daybreak signs in with Firebase on /signin. */
export function GET(request: Request) {
  return NextResponse.redirect(new URL("/signin", request.url));
}
