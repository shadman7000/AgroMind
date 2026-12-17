import { auth } from "@/auth";
import { NextResponse } from "next/server";

export default auth((request) => {
  if (!request.auth) {
    return NextResponse.redirect(new URL("/", request.nextUrl));
  }
});

export const config = {
  matcher: [
    "/today/:path*",
    "/farms/:path*",
    "/field/:path*",
    "/soil/:path*",
    "/weather/:path*",
    "/costing/:path*",
    "/plan/:path*",
    "/what-if/:path*",
  ],
};
