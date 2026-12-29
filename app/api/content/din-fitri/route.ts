import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const COURSE_ID = "8d9345cd-fd42-4837-a09a-9a1d334fa01f";
const COURSE_TITLE = "دین فطری";
const REQUEST_TIMEOUT = 15_000;
const SESSION_TWO_PDF_FALLBACKS = [
  "/aghayed/dine-fetri/session2/pdfs/part1.pdf",
  "/aghayed/dine-fetri/session2/pdfs/part2.pdf",
  "/aghayed/dine-fetri/session2/pdfs/part3.pdf",
];
const KNOWN_SESSION_PARTS: Record<
  string,
  { sessionNumber: number; partNumber: number }
> = {
  "0784585f-cf35-4182-84c3-9db9c94d2a1c": {
    sessionNumber: 2,
    partNumber: 1,
  },
  "94d1d92c-32a0-4b3a-8283-a885ebfc90e4": {
    sessionNumber: 2,
    partNumber: 2,
  },
};

const PERSIAN_NUMBER_WORDS: Record<string, number> = {
  اول: 1,
  یکم: 1,
  دوم: 2,
  سوم: 3,
  چهارم: 4,
  پنجم: 5,
  ششم: 6,
  هفتم: 7,
  هشتم: 8,
  نهم: 9,
  دهم: 10,
  یازدهم: 11,
  دوازدهم: 12,
  سیزدهم: 13,
  چهاردهم: 14,
  پانزدهم: 15,
  شانزدهم: 16,
  هفدهم: 17,
  هجدهم: 18,
  نوزدهم: 19,
  بیستم: 20,
};

const PERSIAN_ORDINALS: Record<number, string> = {
  1: "اول",
  2: "دوم",
  3: "سوم",
  4: "چهارم",
  5: "پنجم",
  6: "ششم",
  7: "هفتم",
  8: "هشتم",
  9: "نهم",
  10: "دهم",
  11: "یازدهم",
  12: "دوازدهم",
  13: "سیزدهم",
  14: "چهاردهم",
  15: "پانزدهم",
  16: "شانزدهم",
  17: "هفدهم",
  18: "هجدهم",
  19: "نوزدهم",
  20: "بیستم",
};

type TextSection = { title: string | null; content: string[] };
type DetailPart = {
  id: string;
  title: string;
  mediaSessionId: string | null;
  lessonTitle: string | null;
  considerations: TextSection | null;
};
type DetailSession = {
  id: string;
  title: string;
  topic: string | null;
  introduction: TextSection | null;
  summary: TextSection | null;
  considerations: TextSection | null;
  parts: DetailPart[];
};
type PublicPdf =
  | string
  | {
      file?: string | null;
      url?: string | null;
      name?: string | null;
      filename?: string | null;
    };
type PublicSession = {
  id?: string;
  title?: string;
  subtitle?: string | null;
  status?: string;
  order?: number;
  audioUrl?: string | null;
  pdfUrl?: string | null;
  pdf?: PublicPdf | null;
  pdfs?: PublicPdf[] | null;
};
type PublicCourse = { id?: string; title?: string; sessions?: PublicSession[] };

type SessionPosition = { sessionNumber: number; partNumber: number | null };

function mediaApiBase() {
  return (process.env.MEDIA_API_URL || process.env.MEDIA_API_BASE || "").trim().replace(/\/+$/, "");
}

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeSessionNumber(value: string | number | null | undefined) {
  return String(value ?? "").replace(/^0+/, "") || "0";
}

function asciiDigits(value: string) {
  return value
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function labeledNumber(title: string, label: "جلسه" | "قسمت") {
  const normalized = asciiDigits(title).replace(/\s+/g, " ").trim();
  const digitMatch = normalized.match(new RegExp(`${label}\\s*[-–—:]?\\s*(\\d+)`));
  if (digitMatch) return Number(digitMatch[1]);

  const phrase = normalized.match(
    new RegExp(`${label}\\s*[-–—:]?\\s*([^–—:،,]+)`)
  )?.[1];
  if (!phrase) return null;

  const word = Object.keys(PERSIAN_NUMBER_WORDS)
    .sort((a, b) => b.length - a.length)
    .find((candidate) => phrase.includes(candidate));
  return word ? PERSIAN_NUMBER_WORDS[word] : null;
}

function sessionPosition(session: PublicSession, fallbackOrder: number): SessionPosition {
  const known = session.id ? KNOWN_SESSION_PARTS[session.id] : undefined;
  if (known) return known;

  const title = session.title ?? "";
  return {
    sessionNumber: labeledNumber(title, "جلسه") ?? session.order ?? fallbackOrder,
    partNumber: labeledNumber(title, "قسمت"),
  };
}

function sessionTitle(number: number) {
  return `جلسه ${PERSIAN_ORDINALS[number] ?? number}`;
}

function partTitle(number: number) {
  return `قسمت ${PERSIAN_ORDINALS[number] ?? number}`;
}

function pdfValues(pdf: PublicPdf | null | undefined) {
  if (typeof pdf === "string") return [pdf];
  if (!pdf || typeof pdf !== "object") return [];
  return [pdf.url, pdf.file, pdf.name, pdf.filename].map(text).filter(Boolean);
}

function pdfFileName(value: string) {
  try {
    return decodeURIComponent(value).split(/[?#]/, 1)[0].split("/").pop()?.toLowerCase() ?? "";
  } catch {
    return value.split(/[?#]/, 1)[0].split("/").pop()?.toLowerCase() ?? "";
  }
}

function firstPdfSource(pdfs: PublicPdf[] | null | undefined) {
  for (const pdf of pdfs ?? []) {
    const values = pdfValues(pdf);
    const source = values.find((value) => /^(?:https?:\/\/|\/)/i.test(value));
    if (source) return source;
  }
  return null;
}

function getPdfForPart(pdfs: PublicPdf[] | null | undefined, partNumber: number) {
  if (!Array.isArray(pdfs)) return null;
  const expected = `part${partNumber}.pdf`;

  for (const pdf of pdfs) {
    const values = pdfValues(pdf);
    if (!values.some((value) => pdfFileName(value) === expected)) continue;
    return values.find((value) => /^(?:https?:\/\/|\/)/i.test(value)) ?? values[0] ?? null;
  }

  return null;
}

function textSection(value: unknown): TextSection | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const content = Array.isArray(record.content) ? record.content.map(text).filter(Boolean) : [];
  return content.length ? { title: text(record.title) || null, content } : null;
}

function detailPart(value: unknown): DetailPart | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const id = text(record.id);
  const title = text(record.title);
  if (!id || !title) return null;
  return {
    id,
    title,
    mediaSessionId: text(record.mediaSessionId) || null,
    lessonTitle: text(record.lessonTitle) || null,
    considerations: textSection(record.considerations),
  };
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
    parts: Array.isArray(record.parts)
      ? record.parts.map(detailPart).filter((part): part is DetailPart => !!part)
      : [],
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
    const publishedSessions = (course.sessions ?? [])
      .filter((session) => session.status === "published" && session.id && session.title)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

    const grouped = new Map<
      number,
      {
        id: string;
        number: number;
        title: string;
        subtitle: string | null;
        audioUrl: string | null;
        pdfUrl: string | null;
        details: DetailSession | null;
        parts: Array<{
          id: string;
          sessionId: string;
          title: string;
          number: number;
          audioUrl: string | null;
          pdfUrl: string | null;
          details: DetailPart | null;
        }>;
      }
    >();

    publishedSessions.forEach((session, index) => {
      const position = sessionPosition(session, index + 1);
      const number = position.sessionNumber;
      const existing = grouped.get(number);
      const logicalSession = existing ?? {
        id: session.id as string,
        number,
        title: position.partNumber ? sessionTitle(number) : (session.title as string),
        subtitle: session.subtitle?.trim() || null,
        audioUrl: position.partNumber ? null : localMediaUrl(session.audioUrl),
        pdfUrl: position.partNumber ? null : localMediaUrl(session.pdfUrl),
        details: detailsByNumber.get(normalizeSessionNumber(number)) ?? null,
        parts: [],
      };

      if (position.partNumber) {
        const groupedPdfs = publishedSessions
          .filter(
            (candidate, candidateIndex) =>
              sessionPosition(candidate, candidateIndex + 1).sessionNumber === number
          )
          .flatMap((candidate) => candidate.pdfs ?? []);
        const ownPdf =
          firstPdfSource(session.pdf ? [session.pdf] : []) ??
          session.pdfUrl ??
          getPdfForPart(session.pdfs, position.partNumber) ??
          firstPdfSource(session.pdfs);
        const partPdfSource =
          ownPdf ??
          getPdfForPart(groupedPdfs, position.partNumber) ??
          (number === 2
            ? getPdfForPart(SESSION_TWO_PDF_FALLBACKS, position.partNumber)
            : null);
        const sessionDetails = detailsByNumber.get(normalizeSessionNumber(number)) ?? null;
        const partDetails =
          sessionDetails?.parts.find((part) => part.mediaSessionId === session.id) ??
          sessionDetails?.parts.find(
            (part) => normalizeSessionNumber(part.id) === normalizeSessionNumber(position.partNumber)
          ) ??
          null;
        logicalSession.title = sessionTitle(number);
        logicalSession.parts.push({
          id: session.id as string,
          sessionId: session.id as string,
          title: partTitle(position.partNumber),
          number: position.partNumber,
          audioUrl: localMediaUrl(session.audioUrl),
          pdfUrl: localMediaUrl(partPdfSource),
          details: partDetails,
        });
      }

      grouped.set(number, logicalSession);
    });

    const sessions = Array.from(grouped.values())
      .map((session) => ({
        ...session,
        parts: session.parts.sort((a, b) => a.number - b.number),
      }))
      .sort((a, b) => a.number - b.number);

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
