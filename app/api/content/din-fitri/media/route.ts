import { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const REQUEST_TIMEOUT = 30_000;
const MEDIA_PATH = /^(?:\/api\/media\/[0-9a-f-]{36}\/(?:audio|text)|\/aghayed\/dine-fetri\/session\d+\/pdfs\/[^/]+\.pdf)$/i;
const REQUEST_HEADERS = ["range", "if-range", "if-none-match", "if-modified-since"];
const RESPONSE_HEADERS = [
  "content-type",
  "content-length",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "content-disposition",
];

function mediaApiBase() {
  return (process.env.MEDIA_API_URL || process.env.MEDIA_API_BASE || "").trim().replace(/\/+$/, "");
}

function upstreamUrl(source: string, base: string) {
  const baseUrl = new URL(`${base}/`);
  const target = new URL(source, baseUrl);
  if (target.origin !== baseUrl.origin || !MEDIA_PATH.test(target.pathname)) {
    throw new Error("Unsupported media source");
  }
  return target;
}

export async function GET(request: NextRequest) {
  const source = request.nextUrl.searchParams.get("source");
  const download = request.nextUrl.searchParams.get("download") === "1";
  const base = mediaApiBase();
  if (!source) return new Response("Missing media source", { status: 400 });
  if (!base) return new Response("Media API is not configured", { status: 500 });

  let target: URL;
  try {
    target = upstreamUrl(source, base);
  } catch {
    return new Response("Unsupported media source", { status: 400 });
  }

  const headers = new Headers();
  for (const name of REQUEST_HEADERS) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const isPdf = target.pathname.endsWith("/text") || target.pathname.endsWith(".pdf");
  headers.set("accept", isPdf ? "application/pdf,*/*" : "audio/mpeg,*/*");

  try {
    const upstream = await fetch(target, {
      cache: "no-store",
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
    const responseHeaders = new Headers();
    for (const name of RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    if (download && upstream.ok) {
      const extension = isPdf ? "pdf" : "mp3";
      responseHeaders.set("Content-Disposition", `attachment; filename="din-fitri.${extension}"`);
    }
    responseHeaders.set("Cache-Control", "no-store");

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error("Din fitri media proxy error:", error);
    return new Response("Media proxy request failed", { status: 502 });
  }
}
