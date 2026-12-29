"use client";

import { OrnateFrame, OrnateMedal, OrnateShine } from "@/components/layout/sections/OrnateCard";

import { SessionList, SessionRow, SlideHeader, SoundWave, playingAttr, revealItem } from "@/components/layout/sections/SessionSlide";

import { useEffect, useState } from "react";
import {
  Sheet,
  SheetContent,
} from "@/components/ui/sheet";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { useAudioPlayer } from "@/components/audio/AudioPlayerProvider";
import { Button } from "@/components/ui/button";
import { ChevronDown, Download, FileText, Headphones, Landmark, Play } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import {
  catalogFiles,
  formatSessionTitle,
  normalizeSessionTitle,
  normalizeBeliefTopic,
  persianOrdinal,
  toPersianDigits,
  toDownloadUrl,
  toPdfViewUrl,
  toStreamableUrl,
} from "@/lib/media-api";
import { resolveLessonSegment, type AudioSegmentInput } from "@/lib/audio-segments";
import { useAudioCatalog } from "@/lib/use-audio-catalog";
import { useSheetNav } from "@/components/layout/sections/SheetNavProvider";
import { HoverLift } from "./reveal";
import {
  MaktobatNotesButton,
  MaktobatNotesDialog,
  type MaktobatNotesDialogData,
} from "./MaktobatNotesDialog";

const AghayedSkeleton = () => (
  <div className="mt-4 flex w-full flex-col gap-3" aria-label="در حال بارگذاری">
    {Array.from({ length: 6 }).map((_, index) => (
      <div
        key={index}
        className="h-20 skeleton-shimmer rounded-2xl border border-secondary bg-card/40 dark:bg-card/30"
      >
        <div className="flex h-full items-center justify-between px-6">
          <div className="h-3 w-8 rounded-full bg-muted-foreground/20" />
          <div className="h-4 w-32 rounded-full bg-muted-foreground/20" />
        </div>
      </div>
    ))}
  </div>
);

type DineFetriSession = {
  id: string;
  number: number;
  title: string;
  subtitle: string | null;
  audioUrl: string | null;
  pdfUrl: string | null;
  details: DineFetriDetailSession | null;
  parts: DineFetriPart[];
};

type DineFetriPart = {
  id: string;
  sessionId: string;
  number: number;
  title: string;
  audioUrl: string | null;
  pdfUrl: string | null;
  details: DineFetriDetailPart | null;
};

type DineFetriTextSection = {
  title: string | null;
  content: string[];
};

type DineFetriDetailSession = {
  id: string;
  title: string;
  topic: string | null;
  introduction: DineFetriTextSection | null;
  summary: DineFetriTextSection | null;
  considerations: DineFetriTextSection | null;
  parts?: DineFetriDetailPart[];
};

type DineFetriDetailPart = {
  id: string;
  title: string;
  mediaSessionId: string | null;
  lessonTitle: string | null;
  considerations: DineFetriTextSection | null;
};

type EnfaghSession = {
  id: string;
  order: number;
  title: string;
  displayTitle: string;
  subtitle: string | null;
  audioUrl: string | null;
  pdfUrl: string | null;
  lessonStart: string | null;
  lessonEnd: string | null;
};

function dineFetriNotes(
  details: DineFetriDetailSession | undefined
): MaktobatNotesDialogData | null {
  if (!details) return null;

  const sections = [
    details.introduction
      ? { key: "introduction", ...details.introduction }
      : null,
    details.summary ? { key: "summary", ...details.summary } : null,
    details.considerations
      ? { key: "considerations", ...details.considerations }
      : null,
  ].filter((section): section is NonNullable<typeof section> => !!section);

  if (!sections.some((section) => section.content.length > 0)) return null;

  return {
    documentTitle: "دین فطری",
    sessionTitle: details.title,
    topic: details.topic,
    dialogTitle: "ملاحظات",
    sections,
  };
}

function dineFetriPartNotes(
  session: DineFetriDetailSession | undefined,
  part: DineFetriDetailPart | undefined
): MaktobatNotesDialogData | null {
  if (!session || !part?.considerations?.content.length) return null;

  return {
    documentTitle: "دین فطری",
    sessionTitle: `${session.title} – ${part.title}`,
    topic: session.topic,
    dialogTitle: "ملاحظات",
    sections: [{ key: "considerations", ...part.considerations }],
  };
}

export const BenefitAkhlaq = () => {
  const SHEET_ID = "akhlagh";

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [accordionValue, setAccordionValue] = useState<string | undefined>();
  const [openBeliefSession, setOpenBeliefSession] = useState<string | null>(
    null
  );
  // the lessons of the other topics are collapsible rows; a "latest" click opens the one it points at
  const [openTopicSessions, setOpenTopicSessions] = useState<string[]>([]);
  const [dineFetriSessions, setDineFetriSessions] = useState<DineFetriSession[]>([]);
  const [dineFetriLoading, setDineFetriLoading] = useState(false);
  const [dineFetriError, setDineFetriError] = useState("");
  const [activeDineFetriNotes, setActiveDineFetriNotes] =
    useState<MaktobatNotesDialogData | null>(null);
  const [dineFetriNotesTrigger, setDineFetriNotesTrigger] =
    useState<HTMLButtonElement | null>(null);
  const [enfaghSessions, setEnfaghSessions] = useState<EnfaghSession[]>([]);
  const [enfaghLoading, setEnfaghLoading] = useState(false);
  const [enfaghError, setEnfaghError] = useState("");

  const { current, isPlaying, play, notifyLessonSoon } = useAudioPlayer();
  const { target, clear } = useSheetNav();
  const { catalog, loading: catalogLoading, error, load } = useAudioCatalog();

  const fetchDescription = async () => {
    setLoading(true);
    try {
      await load(true);
      const response = await fetch("/api/benefit?id=akhlagh");
      if (response.ok) await response.json();
    } catch {
      // Description is optional; keep the sheet usable when the endpoint is absent.
    } finally {
      setLoading(false);
    }
  };

  const aghayed = catalog?.aghayed;
  const beliefAudios = normalizeBeliefTopic(aghayed?.bavardasht);
  const beliefAudiosNewestFirst = beliefAudios
    .map((file, originalIndex) => ({ file, originalIndex }))
    .reverse();
  const nextBeliefSessionIndex = beliefAudios.length;
  const nextBeliefSessionValue = `belief-session-${nextBeliefSessionIndex}`;
  const nextBeliefSessionTitle = formatSessionTitle(nextBeliefSessionIndex + 1);
  const flatAghayedTopics = [
    {
      key: "maa-al-sadeghin",
      value: "group-1",
      idPrefix: "audio-akhlagh-audioFilessadeghin",
    },
    {
      key: "konkash-dar-aghayed",
      value: "group-2",
      idPrefix: "audio-akhlagh-audioFilesnew",
    },
    {
      key: "shia-va-miras-fatemi",
      value: "group-3",
      idPrefix: "audio-akhlagh-shia-va-miras-fatemi",
    },
    {
      key: "goftogooha-ye-qorani",
      value: "group-4",
      idPrefix: "audio-akhlagh-goftogooha-ye-qorani",
    },
    {
      key: "motafarreghe",
      value: "group-5",
      idPrefix: "audio-akhlagh-motafarreghe",
    },
  ].map((topicMeta) => {
    const topic = aghayed?.[topicMeta.key];
    return {
      ...topicMeta,
      title: topic?.title || topicMeta.key,
      files: catalogFiles(topic),
    };
  });
  const isLoading = loading || catalogLoading;
  const nextDineFetriSessionNumber =
    dineFetriSessions.reduce((highest, session) => Math.max(highest, session.number), 0) + 1;
  const nextEnfaghSessionNumber =
    enfaghSessions.reduce((highest, session) => Math.max(highest, session.order), 0) + 1;

  useEffect(() => {
    if (!open) return;
    load(true);
  }, [open, load]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    setEnfaghLoading(true);
    setEnfaghError("");

    fetch("/api/content/enfagh", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data?.success) {
          throw new Error(data?.message || "دریافت جلسات انفاق ممکن نشد.");
        }
        setEnfaghSessions(Array.isArray(data.sessions) ? data.sessions : []);
      })
      .catch((fetchError) => {
        if (fetchError instanceof DOMException && fetchError.name === "AbortError") return;
        setEnfaghError(
          fetchError instanceof Error ? fetchError.message : "دریافت جلسات انفاق ممکن نشد."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setEnfaghLoading(false);
      });

    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    setDineFetriLoading(true);
    setDineFetriError("");

    fetch("/api/content/din-fitri", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data?.success) {
          throw new Error(data?.message || "دریافت جلسات ممکن نشد.");
        }
        const sessions = Array.isArray(data?.sessions) ? data.sessions : [];
        setDineFetriSessions(sessions);
      })
      .catch((fetchError) => {
        if (fetchError instanceof DOMException && fetchError.name === "AbortError") return;
        setDineFetriSessions([]);
        setDineFetriError(
          fetchError instanceof Error ? fetchError.message : "دریافت جلسات ممکن نشد."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setDineFetriLoading(false);
      });

    return () => controller.abort();
  }, [open]);

  useEffect(() => {
    if (!target) return;
    if (target.sheetId !== SHEET_ID) return;

    setOpen(true);
    if (target.accordionValue) setAccordionValue(target.accordionValue);
    if (target.itemDomId) {
      const itemDomId = target.itemDomId;
      setOpenTopicSessions((prev) => (prev.includes(itemDomId) ? prev : [...prev, itemDomId]));
      // a «باورداشت» session is a row of its own: open it
      const belief = itemDomId.match(/^audio-akhlagh-belief-(\d+)$/);
      if (belief) setOpenBeliefSession(`belief-session-${belief[1]}`);
      void revealItem(itemDomId);
    }

    // wait for the sheet + accordion transition to mount/expand before
    // scrolling and highlighting (requestAnimationFrame is unreliable here
    // since it gets throttled while the sheet is transitioning in).
    const scrollTimer = setTimeout(() => {
      if (target.autoplay) {
        play(target.autoplay);
      }
    }, 500);

    const clearTimer = setTimeout(() => clear(), 800);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [target, clear, play]);

  return (
    <>
      <HoverLift className="h-full">
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.currentTarget.click();
          }
        }}
        onClick={() => {
          fetchDescription();
          setOpen(true);
        }}
        className="ic-card group h-full cursor-pointer"
        >
          <OrnateFrame />
          <OrnateMedal>
            <Landmark className="ic-ico" strokeWidth={1.7} />
          </OrnateMedal>
          <span className="ic-body">
            <span className="ic-tag">اعتقادات</span>
            <h3 className="ic-title">اصول عقاید تشیع</h3>
            <span className="ic-desc">مجموعه گفتارهای اعتقادی</span>
          </span>
          <OrnateShine />
        </div>
      </HoverLift>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent overlayClassName="sd-backdrop"
          className="sd-sheet h-dvh overflow-y-auto">
          <SlideHeader title="اصول عقاید" />

          {isLoading ? (
            <AghayedSkeleton />
          ) : error ? (
            <p className="mt-4 px-5 text-center text-sm text-muted-foreground">
              {error}
            </p>
          ) : (
            <Accordion
              type="single"
              collapsible
              className="sd-stack"
              value={accordionValue}
              onValueChange={setAccordionValue}
            >
              <AccordionItem value="belief" className="sd-group">
                <AccordionTrigger className="sd-toggle">
                  <span className="flex flex-col items-start gap-1">
                    <span>باورداشت</span>
                    <span className="text-sm font-medium leading-6 text-muted-foreground">
                      بیان ساده از عقاید شیعه
                    </span>
                  </span>
                </AccordionTrigger>
                <AccordionContent className="sd-group-body">
                  <div className="sd-list flex w-full flex-col">
                    {beliefAudiosNewestFirst.map(({ file, originalIndex }) => {
                      const streamUrl = toStreamableUrl(file.url);
                      const lessonSegment = resolveLessonSegment(
                        file as AudioSegmentInput
                      );
                      const isCurrentTrack = current?.url === streamUrl;
                      const isLessonActive =
                        isCurrentTrack && current?.segmentMode === "lesson";
                      const isFullActive =
                        isCurrentTrack && current?.segmentMode !== "lesson";

                      return (
                      <div
                        id={`audio-akhlagh-belief-${originalIndex}`}
                        key={`${file.title}-${file.url || originalIndex}`}
                        data-state={openBeliefSession === `belief-session-${originalIndex}` ? "open" : "closed"}
                        data-playing={playingAttr(current, isPlaying, `audio-akhlagh-belief-${originalIndex}`)}
                        className={[
                          "sd-item",
                        ].join(" ")}
                      >
                        <span className="sd-node" aria-hidden="true">
                          {toPersianDigits(originalIndex + 1)}
                        </span>
                        <div className="sd-card">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenBeliefSession((current) =>
                              current === `belief-session-${originalIndex}`
                                ? null
                              : `belief-session-${originalIndex}`
                            )
                          }
                          className="sd-toggle flex w-full items-center justify-between"
                        >
                          <span className="sd-name">
                            {toPersianDigits(
                              normalizeSessionTitle(file.title, originalIndex + 1)
                            )}
                          </span>
                          <ChevronDown
                            className={[
                              "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                              openBeliefSession === `belief-session-${originalIndex}`
                                ? "rotate-180"
                                : "",
                            ].join(" ")}
                          />
                        </button>

                        <AnimatePresence initial={false}>
                          {openBeliefSession === `belief-session-${originalIndex}` ? (
                            <motion.div
                              key={`belief-session-panel-${originalIndex}`}
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{
                                height: { duration: 0.34, ease: [0.22, 1, 0.36, 1] },
                                opacity: { duration: 0.2, ease: "easeOut" },
                              }}
                              className="overflow-hidden"
                            >
                          <div className="sd-body">
                            {file.points.length > 0 ? (
                              <div
                                className="sd-intro space-y-2"
                                dir="rtl"
                              >
                                {file.points.map((point, index) => (
                                  <p key={point}>
                                    {toPersianDigits(index + 1)}- {toPersianDigits(point)}
                                  </p>
                                ))}
                              </div>
                            ) : null}

                            <div className="lesson-audio-card">
                              <p className="lesson-audio-title">
                                <span>صوت</span>
                                <Headphones className="sd-headphone" aria-hidden="true" />
<SoundWave />
                              </p>


                              <div className="lesson-action-row">
                                <a
                                  className="lesson-download-action"
                                  href={toDownloadUrl(file.url)}
                                  download={`${file.description}.mp3`}
                                  rel="noopener noreferrer"
                                >
                                  <span>دانلود صوت</span>
                                  <Download aria-hidden="true" />
                                </a>

                                <button
                                  type="button"
                                  onClick={() =>
                                    play({
                                      title: normalizeSessionTitle(
                                        file.title,
                                        originalIndex + 1
                                      ),
                                      url: streamUrl,
                                      description: file.description,
                                      lessonStart: lessonSegment?.start ?? null,
                                      lessonEnd: lessonSegment?.end ?? null,
                                      segmentMode: "full",
                                      navTarget: {
                                        sheetId: "akhlagh",
                                        accordionValue: "belief",
                                        itemDomId: `audio-akhlagh-belief-${originalIndex}`,
                                      },
                                    })
                                  }
                                  className="lesson-primary-action"
                                >
                                  <span>پخش</span>
                                  <Play aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            {file.summaries.length > 0 ? (
                            <div className="sd-written" dir="rtl">
                              <p className="sd-written-title">
                                خلاصه متن محتوا
                              </p>

                              <div className="flex flex-col gap-3">
                                {file.summaries.map((summary) => (
                                  <div
                                    key={summary.url}
                                    className="sd-written-card"
                                  >
                                    <p className="mb-2 text-sm font-semibold text-primary">
                                      {toPersianDigits(summary.title)}
                                    </p>

                                    <div className="flex flex-col sm:flex-row gap-2 justify-center">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="w-full sm:w-auto"
                                        onClick={() =>
                                          window.open(toPdfViewUrl(summary.url), "_blank")
                                        }
                                      >
                                        مشاهده
                                      </Button>

                                      <Button
                                        asChild
                                        size="sm"
                                        className="w-full sm:w-auto text-card"
                                      >
                                        <a
                                          href={toDownloadUrl(summary.url)}
                                          download={`${summary.title}.pdf`}
                                          rel="noopener noreferrer"
                                        >
                                          دانلود
                                        </a>
                                      </Button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                            ) : null}
                          </div>
                            </motion.div>
                          ) : null}
                        </AnimatePresence>
                        </div>
                      </div>
                      );
                    })}
                    <div className="sd-item order-first" data-state={openBeliefSession === nextBeliefSessionValue ? "open" : "closed"}>
                      <span className="sd-node" aria-hidden="true">
                        {toPersianDigits(nextBeliefSessionIndex + 1)}
                      </span>
                      <div className="sd-card">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenBeliefSession((current) =>
                            current === nextBeliefSessionValue
                              ? null
                              : nextBeliefSessionValue
                          )
                        }
                        className="sd-toggle flex w-full items-center justify-between"
                      >
                        <span className="sd-name">{nextBeliefSessionTitle}</span>
                        <ChevronDown
                          className={[
                            "h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
                            openBeliefSession === nextBeliefSessionValue
                              ? "rotate-180"
                              : "",
                          ].join(" ")}
                        />
                      </button>

                      <AnimatePresence initial={false}>
                        {openBeliefSession === nextBeliefSessionValue ? (
                          <motion.div
                            key={`${nextBeliefSessionValue}-panel`}
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{
                              height: {
                                duration: 0.34,
                                ease: [0.22, 1, 0.36, 1],
                              },
                              opacity: { duration: 0.2, ease: "easeOut" },
                            }}
                            className="overflow-hidden"
                          >
                            <div className="pb-4 pt-1 text-center text-sm font-semibold text-muted-foreground">
                              به زودی
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                      </div>
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="quran-conceptual-world" className="sd-group">
                <AccordionTrigger className="sd-toggle">
                  جهان مفهومی در قرآن
                </AccordionTrigger>
                <AccordionContent className="sd-group-body">
                        {enfaghLoading ? (
                          <p className="py-4 text-center text-muted-foreground">
                            در حال دریافت جلسات...
                          </p>
                        ) : enfaghError ? (
                          <p className="py-4 text-center text-sm text-muted-foreground" role="alert">
                            {enfaghError}
                          </p>
                        ) : enfaghSessions.length === 0 ? (
                          <p className="py-4 text-center text-lg font-semibold text-muted-foreground">
                            به زودی
                          </p>
                        ) : (
                          <SessionList
                            multi
                            value={openTopicSessions}
                            onValueChange={setOpenTopicSessions}
                          >
                            {enfaghSessions.map((session, index) => {
                              const itemId = `audio-akhlagh-enfagh-${session.id}`;
                              const displayTitle = toPersianDigits(session.displayTitle);
                              const lessonSegment = resolveLessonSegment(session);

                              return (
                                <SessionRow
                                  id={itemId}
                                  key={session.id}
                                  multi
                                  value={itemId}
                                  node={toPersianDigits(session.order || index + 1)}
                                  title={
                                    <span className="text-primary">
                                      {displayTitle}
                                    </span>
                                  }
                                  playing={playingAttr(current, isPlaying, itemId)}
                                >
                                  <div className="space-y-5 text-center">
                                    {session.subtitle ? (
                                      <p className="font-semibold text-muted-foreground">
                                        {toPersianDigits(session.subtitle)}
                                      </p>
                                    ) : null}

                                    {session.audioUrl ? (
                                      <div className="lesson-audio-card">
                                        <p className="lesson-audio-title">
                                          <span>صوت</span>
                                          <Headphones className="sd-headphone" aria-hidden="true" />
                                          <SoundWave />
                                        </p>

                                        <div className="lesson-action-row">
                                          <a
                                            className="lesson-download-action"
                                            href={toDownloadUrl(session.audioUrl)}
                                            download={`${session.title}.mp3`}
                                            rel="noopener noreferrer"
                                          >
                                            <span>دانلود صوت</span>
                                            <Download aria-hidden="true" />
                                          </a>

                                          <button
                                            type="button"
                                            onClick={() =>
                                              play({
                                                title: session.title,
                                                url: session.audioUrl as string,
                                                description: "انفاق",
                                                lessonStart: lessonSegment?.start ?? null,
                                                lessonEnd: lessonSegment?.end ?? null,
                                                segmentMode: "full",
                                                navTarget: {
                                                  sheetId: "akhlagh",
                                                  accordionValue: "quran-conceptual-world",
                                                  itemDomId: itemId,
                                                },
                                              })
                                            }
                                            className="lesson-primary-action"
                                          >
                                            <span>پخش</span>
                                            <Play aria-hidden="true" />
                                          </button>
                                        </div>
                                      </div>
                                    ) : null}

                                    {session.pdfUrl ? (
                                      <div className="sd-written" dir="rtl">
                                        <p className="sd-written-title">خلاصه متن محتوا</p>
                                        <div className="sd-written-card">
                                          <p className="mb-3 text-center text-sm font-semibold text-primary">
                                            قسمت ۱
                                          </p>

                                          <div className="flex flex-col justify-center gap-2 sm:flex-row">
                                            <Button asChild size="sm" variant="outline">
                                              <a
                                                href={session.pdfUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                              >
                                                مشاهده
                                              </a>
                                            </Button>

                                            <Button asChild size="sm" className="text-background">
                                              <a
                                                href={toDownloadUrl(session.pdfUrl)}
                                                download={`${session.title}.pdf`}
                                                rel="noopener noreferrer"
                                              >
                                                دانلود
                                              </a>
                                            </Button>
                                          </div>
                                        </div>
                                      </div>
                                    ) : null}
                                  </div>
                                </SessionRow>
                              );
                            })}
                            <SessionRow
                              id={`audio-akhlagh-enfagh-soon-${nextEnfaghSessionNumber}`}
                              key={`enfagh-soon-${nextEnfaghSessionNumber}`}
                              multi
                              value={`audio-akhlagh-enfagh-soon-${nextEnfaghSessionNumber}`}
                              node={toPersianDigits(nextEnfaghSessionNumber)}
                              title={`جلسه ${persianOrdinal(nextEnfaghSessionNumber)}`}
                              soon
                            >
                              <p className="py-4 text-center text-lg font-semibold text-muted-foreground">
                                به زودی
                              </p>
                            </SessionRow>
                          </SessionList>
                        )}
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="fitri-religion" className="sd-group">
                <AccordionTrigger className="sd-toggle">دین فطری</AccordionTrigger>
                <AccordionContent className="sd-group-body">
                  {dineFetriLoading ? (
                    <div className="py-6 text-center text-muted-foreground">
                      در حال دریافت جلسات...
                    </div>
                  ) : dineFetriError ? (
                    <div className="py-6 text-center text-muted-foreground">
                      {dineFetriError}
                    </div>
                  ) : (
                    <SessionList
                      multi
                      value={openTopicSessions}
                      onValueChange={setOpenTopicSessions}
                    >
                      {dineFetriSessions.map((session) => {
                        const itemId = `audio-akhlagh-fitri-${session.number}`;
                        const sessionTitle = session.title || `جلسه ${persianOrdinal(session.number)}`;
                        const notes = dineFetriNotes(session.details ?? undefined);
                        const playerTitle = `${sessionTitle} - دین فطری`;
                        const hasParts = session.parts.length > 0;

                        return (
                          <SessionRow
                            id={itemId}
                            key={session.id}
                            multi
                            value={itemId}
                            node={toPersianDigits(session.number)}
                            title={toPersianDigits(sessionTitle)}
                            playing={playingAttr(current, isPlaying, itemId)}
                          >
                            <div className="space-y-5 text-center">
                              {session.subtitle ? (
                                <p className="text-lg font-bold text-primary">
                                  {toPersianDigits(session.subtitle)}
                                </p>
                              ) : null}
                              <p className="font-bold text-primary">
                                حجت‌الاسلام والمسلمین سید هادی عظیمی
                              </p>

                              {hasParts ? (
                                <div className="space-y-7">
                                  {session.parts.map((part, partIndex) => {
                                    const partPlayerTitle = `دین فطری – ${sessionTitle} – ${part.title}`;
                                    const partNotes = dineFetriPartNotes(
                                      session.details ?? undefined,
                                      part.details ?? undefined
                                    );
                                    return (
                                      <section
                                        key={part.id}
                                        className={partIndex > 0 ? "border-t border-primary/20 pt-6" : undefined}
                                      >
                                        <p className="text-lg font-bold text-primary">
                                          {toPersianDigits(part.title)}
                                        </p>
                                        {part.audioUrl ? (
                                          <div className="lesson-audio-card">
                                            <p className="lesson-audio-title">
                                              <span>صوت</span>
                                              <Headphones className="sd-headphone" aria-hidden="true" />
                                              <SoundWave />
                                            </p>
                                            <div className="lesson-action-row">
                                              <a
                                                className="lesson-download-action"
                                                href={`${part.audioUrl}&download=1`}
                                                download={`${partPlayerTitle}.mp3`}
                                                rel="noopener noreferrer"
                                              >
                                                <span>دانلود صوت</span>
                                                <Download aria-hidden="true" />
                                              </a>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  play({
                                                    title: partPlayerTitle,
                                                    url: part.audioUrl as string,
                                                    description: "دین فطری",
                                                    segmentMode: "full",
                                                    navTarget: {
                                                      sheetId: "akhlagh",
                                                      accordionValue: "fitri-religion",
                                                      itemDomId: itemId,
                                                    },
                                                  })
                                                }
                                                className="lesson-primary-action"
                                              >
                                                <span>پخش</span>
                                                <Play aria-hidden="true" />
                                              </button>
                                            </div>
                                          </div>
                                        ) : null}
                                        {part.pdfUrl ? (
                                          <div className="sd-written" dir="rtl">
                                            <p className="sd-written-title">
                                              <FileText className="ml-1 inline size-4 text-muted-foreground" />
                                              خلاصه متن محتوا
                                            </p>
                                            <div className="sd-written-card">
                                              <div className="flex justify-center gap-2 text-center">
                                                <Button asChild size="sm" variant="outline">
                                                  <a
                                                    href={part.pdfUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                  >
                                                    مشاهده
                                                  </a>
                                                </Button>
                                                <a
                                                  href={part.pdfUrl}
                                                  download={`${sessionTitle}-${part.title}.pdf`}
                                                >
                                                  <Button size="sm" className="text-background">
                                                    دانلود
                                                  </Button>
                                                </a>
                                              </div>
                                              <MaktobatNotesButton
                                                notes={partNotes}
                                                label="ملاحظات"
                                                onOpen={(nextNotes, trigger) => {
                                                  setDineFetriNotesTrigger(trigger);
                                                  setActiveDineFetriNotes(nextNotes);
                                                }}
                                              />
                                            </div>
                                          </div>
                                        ) : (
                                          <MaktobatNotesButton
                                            notes={partNotes}
                                            label="ملاحظات"
                                            onOpen={(nextNotes, trigger) => {
                                              setDineFetriNotesTrigger(trigger);
                                              setActiveDineFetriNotes(nextNotes);
                                            }}
                                          />
                                        )}
                                      </section>
                                    );
                                  })}
                                </div>
                              ) : session.audioUrl ? (
                                <div className="lesson-audio-card">
                                  <p className="lesson-audio-title">
                                    <span>صوت</span>
                                    <Headphones className="sd-headphone" aria-hidden="true" />
                                    <SoundWave />
                                  </p>
                                  <div className="lesson-action-row">
                                    <a
                                      className="lesson-download-action"
                                      href={`${session.audioUrl}&download=1`}
                                      download={`${playerTitle}.mp3`}
                                      rel="noopener noreferrer"
                                    >
                                      <span>دانلود صوت</span>
                                      <Download aria-hidden="true" />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        play({
                                          title: playerTitle,
                                          url: session.audioUrl as string,
                                          description: "دین فطری",
                                          segmentMode: "full",
                                          navTarget: {
                                            sheetId: "akhlagh",
                                            accordionValue: "fitri-religion",
                                            itemDomId: itemId,
                                          },
                                        })
                                      }
                                      className="lesson-primary-action"
                                    >
                                      <span>پخش</span>
                                      <Play aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>
                              ) : null}

                              {!hasParts && session.pdfUrl ? (
                                <div className="sd-written" dir="rtl">
                                  <p className="sd-written-title">خلاصه متن محتوا</p>
                                  <div className="sd-written-card">
                                    <div className="flex flex-col justify-center gap-2 sm:flex-row">
                                      <Button asChild size="sm" variant="outline">
                                        <a
                                          href={session.pdfUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                        >
                                          مشاهده
                                        </a>
                                      </Button>
                                      <Button asChild size="sm" className="text-card">
                                        <a
                                          href={`${session.pdfUrl}&download=1`}
                                          download={`${sessionTitle}.pdf`}
                                          rel="noopener noreferrer"
                                        >
                                          دانلود
                                        </a>
                                      </Button>
                                    </div>
                                    <MaktobatNotesButton
                                      notes={notes}
                                      label="ملاحظات"
                                      onOpen={(nextNotes, trigger) => {
                                        setDineFetriNotesTrigger(trigger);
                                        setActiveDineFetriNotes(nextNotes);
                                      }}
                                    />
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          </SessionRow>
                        );
                      })}
                      {dineFetriSessions.length > 0 ? (
                        <SessionRow
                          id={`audio-akhlagh-fitri-${nextDineFetriSessionNumber}`}
                          value={`audio-akhlagh-fitri-${nextDineFetriSessionNumber}`}
                          node={toPersianDigits(nextDineFetriSessionNumber)}
                          title={`جلسه ${persianOrdinal(nextDineFetriSessionNumber)}`}
                          multi
                          soon
                        >
                          <p className="py-4 text-center text-lg font-semibold text-muted-foreground">
                            به زودی
                          </p>
                        </SessionRow>
                      ) : null}
                    </SessionList>
                  )}
                </AccordionContent>
              </AccordionItem>

              {flatAghayedTopics.map((topic) => (
                <AccordionItem key={topic.key} value={topic.value} className="sd-group">
                  <AccordionTrigger className="sd-toggle">{toPersianDigits(topic.title)}</AccordionTrigger>
                  <AccordionContent className="sd-group-body scroll-mt-24">
                    {topic.files.length === 0 ? (
                      <div className="text-muted-foreground py-4">
                        فعلاً صوتی اضافه نشده.
                      </div>
                    ) : (
                      <SessionList
                        multi={topic.files.length > 1}
                        value={openTopicSessions}
                        onValueChange={setOpenTopicSessions}
                      >
                        {topic.files.map((file, i) => {
                          const itemId = `${topic.idPrefix}-${i}`;
                          const streamUrl = toStreamableUrl(file.url);
                          const lessonSegment = resolveLessonSegment(
                            file as AudioSegmentInput
                          );
                          const isCurrentTrack = current?.url === streamUrl;
                          const isLessonActive =
                            isCurrentTrack && current?.segmentMode === "lesson";
                          const isFullActive =
                            isCurrentTrack && current?.segmentMode !== "lesson";

                          return (
                            <SessionRow
                              id={itemId}
                              key={file.url || itemId}
                              multi={topic.files.length > 1}
                              value={itemId}
                              node={toPersianDigits(i + 1)}
                              title={toPersianDigits(
                                normalizeSessionTitle(file.title || "", i + 1)
                              )}
                              playing={playingAttr(current, isPlaying, itemId)}
                            >
                              <div className="lesson-audio-card">
                                <p className="lesson-audio-title">
                                  <span>صوت</span>
                                  <Headphones className="sd-headphone" aria-hidden="true" />
<SoundWave />
                                </p>


                                <div className="lesson-action-row">
                                  <a
                                    className="lesson-download-action"
                                    href={toDownloadUrl(file.url)}
                                    download={`${file.title || "audio"}.mp3`}
                                    rel="noopener noreferrer"
                                  >
                                    <span>دانلود صوت</span>
                                    <Download aria-hidden="true" />
                                  </a>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      play({
                                        title: normalizeSessionTitle(file.title || "", i + 1),
                                        url: streamUrl,
                                        description: topic.title,
                                        lessonStart:
                                          lessonSegment?.start ?? null,
                                        lessonEnd: lessonSegment?.end ?? null,
                                        segmentMode: "full",
                                        navTarget: {
                                          sheetId: "akhlagh",
                                          accordionValue: topic.value,
                                          itemDomId: itemId,
                                        },
                                      })
                                    }
                                    className="lesson-primary-action"
                                  >
                                    <span>پخش</span>
                                    <Play aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </SessionRow>
                          );
                        })}
                      </SessionList>
                    )}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
          <MaktobatNotesDialog
            notes={activeDineFetriNotes}
            trigger={dineFetriNotesTrigger}
            onClose={() => {
              setActiveDineFetriNotes(null);
              setDineFetriNotesTrigger(null);
            }}
          />
        </SheetContent>
      </Sheet>
    </>
  );
};
