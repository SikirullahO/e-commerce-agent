import "server-only";
import { NextResponse } from "next/server";

export const jsonError = (status: number, message: string) => NextResponse.json({ error: message }, { status });

/**
 * JSON endpoints that act for the signed-in user only accept calls from this
 * site's own pages, so another site cannot make the browser call them.
 */
export const fromThisSite = (request: Request) => {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

/**
 * The caller's address as the hosting proxy saw it. A client can put anything
 * at the start of X-Forwarded-For, so only the entry the proxy itself added
 * (the last one) or the proxy's X-Real-IP is used.
 */
export const clientIpFrom = (headers: Headers) =>
  headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";

export const clientIp = (request: Request) => clientIpFrom(request.headers);
