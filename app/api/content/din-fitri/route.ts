import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const COURSE_ID = "8d9345cd-fd42-4837-a09a-9a1d334fa01f";
const COURSE_TITLE = "دین فطری";
const REQUEST_TIMEOUT = 15_000;

type TextSection = { title: string | null; content: string[] };
type DetailSession = {
  id: string;
  title: string;
  topic: string | null;
  introduction: TextSection | null;
  summary: TextSection | null;
  considerations: TextSection | null;
};
type PublicSession = {
  id?: string;
  title?: string;
  subtitle?: string | null;
  status?: string;
  order?: number;
  audioUrl?: string | null;
  pdfUrl?: string | null;
};
type PublicCourse = { id?: string; title?: string; sessions?: PublicSession[] };

function mediaApiBase() {
  return (process.env.MEDIA_API_URL || process.env.MEDIA_API_BASE || "").trim().replace(/\/+$/, "");
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeSessionNumber(value: string | number | null | undefined) {
  return String(value ?? "").replace(/^0+/, "") || "0";
}

function textSection(value: unknown): TextSection | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const content = Array.isArray(record.content) ? record.content.map(text).filter(Boolean) : [];
  return content.length ? { title: text(record.title) || null, content } : null;
}

function detailSession(value: unknown): DetailSession | null {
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

function localMediaUrl(source: string | null | undefined) {
  return source ? `/api/content/din-fitri/media?source=${encodeURIComponent(source)}` : null;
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
    const [catalogResponse, detailsResponse] = await Promise.all([
      fetch(`${base}/api/content`, { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT) }),
      fetch(`${base}/api/content/din-fitri`, { cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT) }),
    ]);
    if (!catalogResponse.ok) throw new Error(`Content API returned ${catalogResponse.status}`);
    if (!detailsResponse.ok) throw new Error(`Din fitri details returned ${detailsResponse.status}`);

    const catalogPayload = (await catalogResponse.json()) as {
      content?: { aghayed?: PublicCourse[] };
      aghayed?: PublicCourse[];
    };
    const detailsPayload = (await detailsResponse.json()) as {
      content?: { sessions?: unknown[] };
    };
    const courses = catalogPayload.content?.aghayed ?? catalogPayload.aghayed ?? [];
    const course =
      courses.find((item) => item.id === COURSE_ID) ??
      courses.find((item) => item.title?.trim() === COURSE_TITLE);

    if (!course) {
      return NextResponse.json(
        { success: true, course: null, sessions: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const detailSessions = Array.isArray(detailsPayload.content?.sessions)
      ? detailsPayload.content.sessions
          .map(detailSession)
          .filter((session): session is DetailSession => !!session)
      : [];
    const detailsByNumber = new Map(
      detailSessions.map((session) => [normalizeSessionNumber(session.id), session])
    );
    const sessions = (course.sessions ?? [])
      .filter((session) => session.status === "published" && session.id && session.title)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((session, index) => {
        const number = session.order ?? index + 1;
        return {
          id: session.id as string,
          number,
          title: session.title as string,
          subtitle: session.subtitle?.trim() || null,
          audioUrl: localMediaUrl(session.audioUrl),
          pdfUrl: localMediaUrl(session.pdfUrl),
          details: detailsByNumber.get(normalizeSessionNumber(number)) ?? null,
        };
      });

    return NextResponse.json(
      { success: true, course: { id: course.id, title: course.title }, sessions },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Din fitri content proxy error:", error);
    return NextResponse.json(
      { success: false, message: "دریافت محتوای دین فطری ممکن نشد." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
