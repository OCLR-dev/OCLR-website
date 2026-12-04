import { NextRequest } from "next/server";
import { sessionCookie } from "@/lib/auth/config";

export function browserSessionCookies(token?: string) {
  return new NextRequest("https://oclr.example.test", {
    headers: token ? { cookie: `${sessionCookie()}=${token}` } : {},
  }).cookies;
}
