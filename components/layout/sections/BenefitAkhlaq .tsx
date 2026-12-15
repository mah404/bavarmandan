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
import { ChevronDown, Download, Headphones, Landmark, Play } from "lucide-react";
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
  audios: Array<{ id: string; title: string; url: string }>;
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
};

type EnfaghSession = {
  id: string;
  title: string;
  subtitle: string | null;
  audioUrl: string | null;
  pdfUrl: string | null;
  lessonStart: string | null;
  lessonEnd: string | null;
};

const DINE_FETRI_CACHE_KEY = "bavarmandan-dine-fetri-v2";

function normalizeSessionId(value: string | number) {
  return String(value).replace(/^0+/, "") || "0";
}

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
    dialogTitle: "توضیحات و ملاحظات جلسه",
    sections,
  };
}

function hasValidDineFetriAudio(sessions: DineFetriSession[]) {
  const expires = sessions
    .flatMap((session) => session.audios)
    .map((audio) => {
      try {
        return Number(new URL(audio.url).searchParams.get("expires"));
      } catch {
        return 0;
      }
    });

  return expires.length > 0 && expires.every((value) => value * 1000 > Date.now() + 60 * 60 * 1000);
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
  const [dineFetriDetails, setDineFetriDetails] = useState<DineFetriDetailSession[]>([]);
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
  const nextDineFetriSessionNumber = dineFetriSessions.length + 1;

  useEffect(() => {
    if (!open) return;
    load(true);
  }, [open, load]);

  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();
    fetch("/api/content/din-fitri", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok || !data?.success) {
          throw new Error(data?.message || "دریافت توضیحات دین فطری ممکن نشد.");
        }

        const sessions = Array.isArray(data?.content?.sessions)
          ? data.content.sessions
          : [];
        setDineFetriDetails(sessions);
      })
      .catch((fetchError) => {
        if (fetchError instanceof DOMException && fetchError.name === "AbortError") return;
        setDineFetriDetails([]);
      });

    return () => controller.abort();
  }, [open]);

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
    const controller = new AbortController();
    let hasCachedSessions = false;

    try {
      const cached = JSON.parse(
        window.localStorage.getItem(DINE_FETRI_CACHE_KEY) || "null"
      ) as { sessions?: DineFetriSession[] } | null;
      if (cached?.sessions && hasValidDineFetriAudio(cached.sessions)) {
        hasCachedSessions = true;
        setDineFetriSessions(cached.sessions);
      }
    } catch {
      window.localStorage.removeItem(DINE_FETRI_CACHE_KEY);
    }

    setDineFetriLoading(!hasCachedSessions);
    setDineFetriError("");

    fetch("/api/dine-fetri", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "دریافت جلسات ممکن نشد.");
        const sessions = Array.isArray(data?.sessions) ? data.sessions : [];
        setDineFetriSessions(sessions);
        if (hasValidDineFetriAudio(sessions)) {
          window.localStorage.setItem(
            DINE_FETRI_CACHE_KEY,
            JSON.stringify({ sessions })
          );
        }
      })
      .catch((fetchError) => {
        if (fetchError instanceof DOMException && fetchError.name === "AbortError") return;
        if (!hasCachedSessions) {
          setDineFetriError(
            fetchError instanceof Error ? fetchError.message : "دریافت جلسات ممکن نشد."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setDineFetriLoading(false);
      });

    return () => controller.abort();
  }, []);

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
                              const displayTitle = toPersianDigits(session.title);
                              const subjectStart = displayTitle.indexOf(" انفاق");
                              const sessionSubject =
                                subjectStart > 0 ? displayTitle.slice(subjectStart + 1) : "";
                              const lessonSegment = resolveLessonSegment(session);

                              return (
                                <SessionRow
                                  id={itemId}
                                  key={session.id}
                                  multi
                                  value={itemId}
                                  node={toPersianDigits(index + 1)}
                                  title={
                                    <span className="text-primary">
                                      {sessionSubject || displayTitle}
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
                        const itemId = `audio-akhlagh-fitri-${session.id}`;
                        const sessionTitle = `جلسه ${persianOrdinal(session.number)}`;
                        const notes = dineFetriNotes(
                          dineFetriDetails.find(
                            (detail) =>
                              normalizeSessionId(detail.id) ===
                              normalizeSessionId(session.number)
                          )
                        );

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
                              <p className="text-lg font-bold text-primary">
                                {toPersianDigits(session.title)}
                              </p>
                              <p className="font-bold text-primary">
                                حجت‌الاسلام والمسلمین سید هادی عظیمی
                              </p>

                              {session.audios.map((audio) => {
                                const [sourceSession, sourcePart] = audio.id.split("-");
                                const sourceParams = new URLSearchParams({
                                  session: sourceSession,
                                  part: sourcePart,
                                });
                                const streamUrl = `/api/dine-fetri/audio?${sourceParams}`;
                                const downloadUrl = `${streamUrl}&download=1`;
                                const playerTitle = `${sessionTitle} - ${session.title}`;

                                return (
                                  <div className="lesson-audio-card" key={audio.id}>
                                    <p className="lesson-audio-title">
                                      <span>{toPersianDigits(audio.title)}</span>
                                      <Headphones className="sd-headphone" aria-hidden="true" />
                                      <SoundWave />
                                    </p>

                                    <div className="lesson-action-row">
                                      <a
                                        className="lesson-download-action"
                                        href={downloadUrl}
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
                                            url: streamUrl,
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
                                );
                              })}

                              <MaktobatNotesButton
                                notes={notes}
                                label="توضیحات و ملاحظات جلسه"
                                onOpen={(nextNotes, trigger) => {
                                  setDineFetriNotesTrigger(trigger);
                                  setActiveDineFetriNotes(nextNotes);
                                }}
                              />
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
