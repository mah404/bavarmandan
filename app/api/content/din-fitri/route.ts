import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const REQUEST_TIMEOUT = 15_000;

type TextSection = {
  title: string | null;
  content: string[];
};

type DinFitriDetailSession = {
  id: string;
  title: string;
  topic: string | null;
  introduction: TextSection | null;
  summary: TextSection | null;
  considerations: TextSection | null;
};

type DinFitriDetails = {
  schemaVersion: number;
  collection: "din-fitri";
  title: string;
  description: string;
  sessions: DinFitriDetailSession[];
};

function mediaApiBase() {
  return (process.env.MEDIA_API_URL || process.env.MEDIA_API_BASE || "")
    .trim()
    .replace(/\/+$/, "");
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function textSection(value: unknown): TextSection | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Record<string, unknown>;
  const content = Array.isArray(record.content)
    ? record.content.map(text).filter(Boolean)
    : [];

  if (content.length === 0) return null;
  return {
    title: text(record.title) || null,
    content,
  };
}

function detailSession(value: unknown): DinFitriDetailSession | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Record<string, unknown>;
  const id = text(record.id);
  const title = text(record.title);
  if (!id || !title) return null;

  return {
    id,
    title,
    topic: text(record.topic) || null,
    introduction: textSection(record.introduction),
    summary: textSection(record.summary),
    considerations: textSection(record.considerations),
  };
}

function details(value: unknown): DinFitriDetails | null {
  if (!value || typeof value !== "object") return null;

  const record = value as Record<string, unknown>;
  const sessions = Array.isArray(record.sessions)
    ? record.sessions.map(detailSession).filter((session): session is DinFitriDetailSession => !!session)
    : [];

  if (record.collection !== "din-fitri" || !Array.isArray(record.sessions)) return null;

  return {
    schemaVersion:
      typeof record.schemaVersion === "number" ? record.schemaVersion : 1,
    collection: "din-fitri",
    title: text(record.title) || "دین فطری",
    description: text(record.description),
    sessions,
  };
}

export async function GET() {
  const base = mediaApiBase();
  if (!base) {
    return NextResponse.json(
      { success: false, message: "اتصال به سرور محتوا پیکربندی نشده است." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const response = await fetch(`${base}/api/content/din-fitri`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
    if (!response.ok) throw new Error(`Din fitri details returned ${response.status}`);

    const payload = (await response.json()) as { content?: unknown };
    const content = details(payload.content);
    if (!content) throw new Error("Din fitri details response is invalid");

    return NextResponse.json(
      { success: true, content },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Din fitri details proxy error:", error);
    return NextResponse.json(
      { success: false, message: "دریافت توضیحات دین فطری ممکن نشد." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
