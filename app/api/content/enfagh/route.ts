import { NextResponse } from "next/server";
import { ENFAGH_SECOND_SESSION_TITLE } from "@/lib/media-api";

export const dynamic = "force-dynamic";

const COURSE_ID = "6cd35c9d-c520-44a1-a5c0-1f47e3580dc9";
const COURSE_TITLE = "انفاق";
const REQUEST_TIMEOUT = 15_000;
const SESSION_TITLE_OVERRIDES: Record<number, string> = {
  2: ENFAGH_SECOND_SESSION_TITLE,
};

type PublicSession = {
  id?: string;
  title?: string;
  subtitle?: string | null;
  status?: string;
  order?: number;
  audioUrl?: string | null;
  pdfUrl?: string | null;
  lessonStart: string | null;
  lessonEnd: string | null;
};

type PublicCourse = {
  id?: string;
  title?: string;
  sessions?: PublicSession[];
};

function mediaApiBase() {
  return (process.env.MEDIA_API_URL || process.env.MEDIA_API_BASE || "")
    .trim()
    .replace(/\/+$/, "");
}

function localMediaUrl(source: string | null | undefined) {
  if (!source) return null;
  return `/api/content/enfagh/media?source=${encodeURIComponent(source)}`;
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
    const response = await fetch(`${base}/api/content`, {
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
    if (!response.ok) throw new Error(`Content API returned ${response.status}`);

    const payload = (await response.json()) as {
      content?: { aghayed?: PublicCourse[] };
      aghayed?: PublicCourse[];
    };
    const courses = payload.content?.aghayed ?? payload.aghayed ?? [];
    const course =
      courses.find((item) => item.id === COURSE_ID) ??
      courses.find((item) => item.title?.trim() === COURSE_TITLE);

    if (!course) {
      return NextResponse.json(
        { success: true, course: null, sessions: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const sessions = (course.sessions ?? [])
      .filter((session) => session.status === "published" && session.id && session.title)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .map((session, index) => {
        const order = session.order ?? index + 1;
        const title = session.title as string;
        const defaultDisplayTitle = title.replace(/^جلسه\s+.*?\s+(?=انفاق)/, "").trim();

        return {
          id: session.id as string,
          order,
          title,
          displayTitle: SESSION_TITLE_OVERRIDES[order] || defaultDisplayTitle || title,
          subtitle: session.subtitle?.trim() || null,
          audioUrl: localMediaUrl(session.audioUrl),
          pdfUrl: localMediaUrl(session.pdfUrl),
          lessonStart: session.lessonStart ?? null,
          lessonEnd: session.lessonEnd ?? null,
        };
      });

    return NextResponse.json(
      {
        success: true,
        course: { id: course.id, title: course.title },
        sessions,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Enfagh catalog proxy error:", error);
    return NextResponse.json(
      { success: false, message: "دریافت جلسات انفاق ممکن نشد." },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }
}
