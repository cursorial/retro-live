"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { getInitials, getColor, timeAgo } from "@/lib/colors";
import type {
  Session,
  Section,
  Comment,
  Response,
  Participant,
  BroadcastPayload,
} from "@/lib/types";
import type { RealtimeChannel } from "@supabase/supabase-js";

interface Props {
  session: Session;
  initialSections: Section[];
  initialComments: Comment[];
  initialResponses: Response[];
}

export default function ParticipantView({
  session,
  initialSections,
  initialComments,
  initialResponses,
}: Props) {
  const [joined, setJoined] = useState(false);
  const [name, setName] = useState("");
  const [myId, setMyId] = useState("");
  const [currentSection, setCurrentSection] = useState(
    session.current_section
  );
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [responses, setResponses] = useState<Response[]>(initialResponses);
  const [participants, setParticipants] = useState<
    Record<string, Participant>
  >({});
  const [activeTab, setActiveTab] = useState<"all" | "comments" | "responses">(
    "all"
  );
  const [typingAuthor, setTypingAuthor] = useState("");
  const [tooltip, setTooltip] = useState<{
    visible: boolean;
    text: string;
    x: number;
    y: number;
  }>({ visible: false, text: "", x: 0, y: 0 });
  const [tooltipComment, setTooltipComment] = useState("");

  const channelRef = useRef<RealtimeChannel | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<Record<string, NodeJS.Timeout>>({});

  const sections = initialSections;
  const sec = sections[currentSection];

  function joinSession() {
    if (!name.trim()) return;
    const id = `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setMyId(id);
    setJoined(true);
  }

  useEffect(() => {
    if (!joined) return;

    const channel = supabase.channel(`session:${session.id}`, {
      config: { presence: { key: name } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<Participant>();
        const flat: Record<string, Participant> = {};
        for (const [, presences] of Object.entries(state)) {
          for (const p of presences) {
            flat[p.id] = p as unknown as Participant;
          }
        }
        setParticipants(flat);
      })
      .on("broadcast", { event: "session" }, ({ payload }) => {
        const msg = payload as BroadcastPayload;
        switch (msg.type) {
          case "navigate":
            setCurrentSection(msg.section);
            mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
            break;
          case "typing":
            if (msg.author !== name) {
              setTypingAuthor(msg.author);
              clearTimeout(typingTimerRef.current[msg.author]);
              typingTimerRef.current[msg.author] = setTimeout(
                () => setTypingAuthor(""),
                3000
              );
            }
            break;
          case "comment_added":
            setComments((prev) => {
              if (prev.some((c) => c.id === msg.comment.id)) return prev;
              return [...prev, msg.comment];
            });
            break;
          case "response_added":
            setResponses((prev) => {
              if (prev.some((r) => r.id === msg.response.id)) return prev;
              return [...prev, msg.response];
            });
            break;
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            name,
            role: "participant",
            id: myId,
            online_at: new Date().toISOString(),
          });
        }
      });

    channelRef.current = channel;

    const commentsSubscription = supabase
      .channel(`p-comments:${session.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "retro_comments",
          filter: `session_id=eq.${session.id}`,
        },
        (payload) => {
          setComments((prev) => {
            if (prev.some((c) => c.id === payload.new.id)) return prev;
            return [...prev, payload.new as Comment];
          });
        }
      )
      .subscribe();

    const responsesSubscription = supabase
      .channel(`p-responses:${session.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "retro_responses",
          filter: `session_id=eq.${session.id}`,
        },
        (payload) => {
          setResponses((prev) => {
            if (prev.some((r) => r.id === payload.new.id)) return prev;
            return [...prev, payload.new as Response];
          });
        }
      )
      .subscribe();

    const sessionSubscription = supabase
      .channel(`p-session-state:${session.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "retro_sessions",
          filter: `id=eq.${session.id}`,
        },
        (payload) => {
          const updated = payload.new as Session;
          setCurrentSection(updated.current_section);
        }
      )
      .subscribe();

    return () => {
      channel.unsubscribe();
      commentsSubscription.unsubscribe();
      responsesSubscription.unsubscribe();
      sessionSubscription.unsubscribe();
    };
  }, [joined, session.id, name, myId]);

  const handleTextSelection = useCallback(() => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (
      text &&
      text.length > 2 &&
      contentRef.current?.contains(sel?.anchorNode ?? null)
    ) {
      const rect = sel!.getRangeAt(0).getBoundingClientRect();
      setTooltip({
        visible: true,
        text: text.length > 120 ? text.slice(0, 120) + "..." : text,
        x: Math.min(rect.left, window.innerWidth - 320),
        y: rect.bottom + 8,
      });
      setTooltipComment("");
    }
  }, []);

  useEffect(() => {
    if (!joined) return;
    document.addEventListener("mouseup", handleTextSelection);
    return () => document.removeEventListener("mouseup", handleTextSelection);
  }, [joined, handleTextSelection]);

  async function submitHighlight() {
    if (!tooltipComment.trim()) return;
    const { data } = await supabase
      .from("retro_comments")
      .insert({
        session_id: session.id,
        section_index: currentSection,
        author: name,
        author_id: myId,
        text: tooltipComment.trim(),
        highlighted_text: tooltip.text,
      })
      .select()
      .single();

    if (data) {
      channelRef.current?.send({
        type: "broadcast",
        event: "session",
        payload: {
          type: "comment_added",
          comment: data,
        } satisfies BroadcastPayload,
      });
    }

    setTooltip({ visible: false, text: "", x: 0, y: 0 });
    setTooltipComment("");
  }

  async function submitResponse(promptIndex: number) {
    const textarea = document.querySelector(
      `textarea[data-pi="${promptIndex}"]`
    ) as HTMLTextAreaElement | null;
    if (!textarea || !textarea.value.trim()) return;

    const text = textarea.value.trim();
    const { data } = await supabase
      .from("retro_responses")
      .insert({
        session_id: session.id,
        section_index: currentSection,
        prompt_index: promptIndex,
        author: name,
        author_id: myId,
        text,
      })
      .select()
      .single();

    if (data) {
      channelRef.current?.send({
        type: "broadcast",
        event: "session",
        payload: {
          type: "response_added",
          response: data,
        } satisfies BroadcastPayload,
      });
    }

    textarea.value = "";
    textarea.placeholder = "Response submitted ✓";
    textarea.disabled = true;
    setTimeout(() => {
      textarea.disabled = false;
      textarea.placeholder = "Add another thought...";
    }, 2000);
  }

  function sendTyping() {
    channelRef.current?.send({
      type: "broadcast",
      event: "session",
      payload: {
        type: "typing",
        author: name,
        authorId: myId,
      } satisfies BroadcastPayload,
    });
  }

  const feedItems = [
    ...comments.map((c) => ({ ...c, _type: "comment" as const })),
    ...responses.map((r) => ({ ...r, _type: "response" as const })),
  ]
    .filter((item) => {
      if (activeTab === "all") return true;
      if (activeTab === "comments") return item._type === "comment";
      return item._type === "response";
    })
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

  const participantCount = Object.keys(participants).length;
  const progress =
    sections.length > 0
      ? ((currentSection + 1) / sections.length) * 100
      : 0;

  if (!joined) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="w-[380px] rounded-2xl border border-border bg-surface p-10 text-center">
          <h1 className="mb-1.5 text-2xl font-bold">
            Retro <span className="text-accent">Live</span>
          </h1>
          <p className="mb-6 text-sm text-muted">{session.title}</p>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Your name"
            autoFocus
            onKeyDown={(e) => e.key === "Enter" && joinSession()}
            className="mb-3 w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
          />
          <button
            onClick={joinSession}
            disabled={!name.trim()}
            className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Join Session
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="grid h-screen grid-cols-[1fr_360px] grid-rows-[auto_1fr]">
        <div className="col-span-2 flex items-center gap-3 border-b border-border bg-surface px-5 py-2.5">
          <h1 className="text-base font-bold">
            Retro <span className="text-accent">Live</span>
          </h1>
          <div className="ml-4 flex items-center gap-2 text-[13px] text-muted">
            Section{" "}
            <span className="font-semibold text-accent">
              {currentSection + 1}
            </span>{" "}
            of {sections.length}
            <span className="mx-1">—</span>
            <span className="font-medium text-text">{sec?.title}</span>
          </div>
          <div className="mx-4 flex-1">
            <div className="h-[3px] rounded-sm bg-surface2">
              <div
                className="h-full rounded-sm bg-accent transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-green" />
            {participantCount}
          </div>
        </div>

        <div ref={mainRef} className="overflow-y-auto p-8">
          <div className="mx-auto max-w-[760px]">
            <div className="mb-5 flex items-center gap-2 rounded-lg border border-border bg-surface px-3.5 py-2.5 text-xs text-muted">
              💡 Select any text to highlight and comment — everyone will see
              your annotations
            </div>

            {sec && (
              <div
                ref={contentRef}
                className="retro-content"
                dangerouslySetInnerHTML={{ __html: sec.html }}
              />
            )}

            {sec?.prompts?.map((p, i) => (
              <div
                key={i}
                className="mt-6 rounded-xl border border-border bg-surface p-5"
              >
                <div className="mb-1 text-[15px] font-semibold">
                  {p.question}
                </div>
                <div className="mb-3.5 text-xs text-muted">{p.context}</div>
                <textarea
                  data-pi={i}
                  placeholder="Type your thoughts..."
                  onInput={sendTyping}
                  className="w-full resize-y rounded-lg border border-border bg-surface2 px-3.5 py-3 text-[13px] text-text placeholder-muted focus:border-accent focus:outline-none"
                  rows={2}
                />
                <div className="mt-2.5 flex justify-end">
                  <button
                    onClick={() => submitResponse(i)}
                    className="rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-110"
                  >
                    Submit
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col overflow-hidden border-l border-border bg-surface">
          <div className="flex items-center gap-2 border-b border-border px-[18px] py-3.5">
            <div className="h-2 w-2 animate-pulse-dot rounded-full bg-red" />
            <h2 className="text-sm font-semibold">Team Activity</h2>
          </div>

          <div className="flex border-b border-border">
            {(["all", "comments", "responses"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 border-b-2 py-2.5 text-center text-xs font-semibold transition-colors ${
                  activeTab === tab
                    ? "border-accent text-accent"
                    : "border-transparent text-muted hover:text-text"
                }`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3">
            {feedItems.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-muted">
                No activity yet — start commenting!
              </div>
            ) : (
              feedItems.map((item) => {
                const sTitle = sections[item.section_index]?.title || "";
                const isComment = item._type === "comment";
                return (
                  <div
                    key={item.id}
                    className="mb-2 animate-slide-in rounded-lg bg-surface2 p-3 text-[13px]"
                  >
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                      <span
                        className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[8px] font-bold text-white"
                        style={{ background: getColor(item.author) }}
                      >
                        {getInitials(item.author)}
                      </span>
                      <strong>{item.author}</strong>
                      <span className="font-normal text-muted">
                        {isComment
                          ? "highlighted_text" in item &&
                            item.highlighted_text
                            ? "highlighted"
                            : "commented"
                          : "responded"}
                      </span>
                    </div>
                    {isComment &&
                      "highlighted_text" in item &&
                      item.highlighted_text && (
                        <div className="my-1.5 border-l-2 border-amber pl-2 text-[11px] italic text-muted">
                          &ldquo;{item.highlighted_text}&rdquo;
                        </div>
                      )}
                    <div className="leading-relaxed text-text">{item.text}</div>
                    <div className="mt-1 text-[10px] text-muted">
                      {timeAgo(item.created_at)} · {sTitle}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="flex min-h-[32px] items-center gap-1.5 border-t border-border px-[18px] py-2 text-xs text-muted">
            {typingAuthor && (
              <>
                <span className="flex gap-0.5">
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                  <span className="typing-dot" />
                </span>
                {typingAuthor} is typing...
              </>
            )}
          </div>
        </div>
      </div>

      {tooltip.visible && (
        <div
          className="fixed z-50 w-[300px] rounded-[10px] border border-border bg-surface p-3 shadow-[0_8px_30px_rgba(0,0,0,0.4)]"
          style={{ left: tooltip.x, top: tooltip.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold text-amber">
            ✏️ Comment on selection
          </div>
          <div className="mb-2 max-h-10 overflow-hidden rounded-md border-l-2 border-amber bg-surface2 px-2.5 py-1.5 text-xs italic text-muted">
            {tooltip.text}
          </div>
          <textarea
            value={tooltipComment}
            onChange={(e) => setTooltipComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                submitHighlight();
              }
            }}
            placeholder="Add your comment..."
            autoFocus
            className="w-full resize-none rounded-md border border-border bg-surface2 px-2.5 py-2 text-[13px] text-text placeholder-muted focus:border-accent focus:outline-none"
            rows={2}
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <button
              onClick={() =>
                setTooltip({ visible: false, text: "", x: 0, y: 0 })
              }
              className="rounded-md px-3.5 py-1.5 text-xs font-semibold text-muted"
            >
              Cancel
            </button>
            <button
              onClick={submitHighlight}
              className="rounded-md bg-accent px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Comment
            </button>
          </div>
        </div>
      )}
    </>
  );
}
