"use client";

import { useState, useEffect, useCallback, useRef } from "react";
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

export default function PresenterView({
  session,
  initialSections,
  initialComments,
  initialResponses,
}: Props) {
  const [currentSection, setCurrentSection] = useState(
    session.current_section
  );
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [responses, setResponses] = useState<Response[]>(initialResponses);
  const [participants, setParticipants] = useState<
    Record<string, Participant>
  >({});
  const channelRef = useRef<RealtimeChannel | null>(null);
  const sections = initialSections;

  const joinUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/session/${session.id}/join`
      : "";

  const [copied, setCopied] = useState(false);

  const navigate = useCallback(
    async (direction: number) => {
      const next = currentSection + direction;
      if (next < 0 || next >= sections.length) return;

      setCurrentSection(next);

      await supabase
        .from("retro_sessions")
        .update({ current_section: next })
        .eq("id", session.id);

      channelRef.current?.send({
        type: "broadcast",
        event: "session",
        payload: { type: "navigate", section: next } satisfies BroadcastPayload,
      });
    },
    [currentSection, sections.length, session.id]
  );

  const goTo = useCallback(
    async (index: number) => {
      setCurrentSection(index);

      await supabase
        .from("retro_sessions")
        .update({ current_section: index })
        .eq("id", session.id);

      channelRef.current?.send({
        type: "broadcast",
        event: "session",
        payload: { type: "navigate", section: index } satisfies BroadcastPayload,
      });
    },
    [session.id]
  );

  useEffect(() => {
    const channel = supabase.channel(`session:${session.id}`, {
      config: { presence: { key: session.presenter_name } },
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
        if (msg.type === "comment_added") {
          setComments((prev) => [...prev, msg.comment]);
        } else if (msg.type === "response_added") {
          setResponses((prev) => [...prev, msg.response]);
        }
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            name: session.presenter_name,
            role: "presenter",
            id: `presenter-${session.id}`,
            online_at: new Date().toISOString(),
          });
        }
      });

    channelRef.current = channel;

    const commentsSubscription = supabase
      .channel(`comments:${session.id}`)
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
      .channel(`responses:${session.id}`)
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

    return () => {
      channel.unsubscribe();
      commentsSubscription.unsubscribe();
      responsesSubscription.unsubscribe();
    };
  }, [session.id, session.presenter_name]);

  const feedItems = [
    ...comments.map((c) => ({ ...c, _type: "comment" as const })),
    ...responses.map((r) => ({ ...r, _type: "response" as const })),
  ].sort(
    (a, b) =>
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );

  const participantList = Object.values(participants);

  const sec = sections[currentSection];

  function copyJoinLink() {
    navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid h-screen grid-cols-[280px_1fr_340px] overflow-hidden">
      <div className="flex flex-col overflow-hidden border-r border-border bg-surface">
        <div className="border-b border-border p-5">
          <h1 className="text-lg font-bold">
            Retro <span className="text-accent">Live</span>
          </h1>
          <div className="mt-2 inline-block rounded-xl bg-accent-soft px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-accent">
            Presenter
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {sections.map((s, i) => {
            const isDone = i < currentSection;
            const isActive = i === currentSection;
            return (
              <button
                key={s.id}
                onClick={() => goTo(i)}
                className={`mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors ${
                  isActive
                    ? "bg-accent-soft font-semibold text-text"
                    : isDone
                      ? "text-green"
                      : "text-muted hover:bg-surface2"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    isActive
                      ? "bg-accent text-white"
                      : isDone
                        ? "bg-green text-white"
                        : "bg-surface2"
                  }`}
                >
                  {isDone ? "✓" : i}
                </span>
                <span className="flex-1 truncate">{s.title}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2.5 border-t border-border p-4">
          <div className="flex gap-2">
            <button
              onClick={() => navigate(-1)}
              disabled={currentSection === 0}
              className="flex-1 rounded-lg border border-border bg-surface2 px-4 py-2.5 text-[13px] font-semibold text-text transition-colors hover:bg-border disabled:cursor-not-allowed disabled:opacity-40"
            >
              ← Prev
            </button>
            <button
              onClick={() => navigate(1)}
              disabled={currentSection === sections.length - 1}
              className="flex-1 rounded-lg bg-accent px-4 py-2.5 text-[13px] font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next →
            </button>
          </div>
          <button
            onClick={copyJoinLink}
            className="rounded-lg border border-green/30 bg-green-soft px-4 py-2.5 text-[13px] font-semibold text-green transition-colors hover:bg-green/25"
          >
            {copied ? "✓ Copied!" : "📋 Copy Join Link"}
          </button>
          <a
            href={`/api/session/${session.id}/export`}
            target="_blank"
            className="rounded-lg border border-amber/30 bg-amber-soft px-4 py-2.5 text-center text-[13px] font-semibold text-amber transition-colors hover:bg-amber/25"
          >
            📄 Export Markdown
          </a>
        </div>

        <div className="flex items-center gap-2 border-t border-border px-4 py-3 text-xs text-muted">
          <span className="inline-block h-[7px] w-[7px] rounded-full bg-green" />
          <span>{participantList.length} connected</span>
          <div className="ml-auto flex">
            {participantList.slice(0, 8).map((p) => (
              <div
                key={p.id}
                className="-ml-1.5 flex h-[26px] w-[26px] items-center justify-center rounded-full border-2 border-surface text-[10px] font-bold text-white first:ml-0"
                style={{ background: getColor(p.name) }}
                title={p.name}
              >
                {getInitials(p.name)}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="overflow-y-auto p-8">
        <div className="mx-auto max-w-[800px]">
          {sec && (
            <div
              className="retro-content"
              dangerouslySetInnerHTML={{ __html: sec.html }}
            />
          )}
        </div>
      </div>

      <div className="flex flex-col overflow-hidden border-l border-border bg-surface">
        <div className="flex items-center gap-2 border-b border-border px-5 py-4">
          <div className="h-2 w-2 animate-pulse-dot rounded-full bg-red" />
          <h2 className="text-sm font-semibold">Live Activity</h2>
          <span className="ml-auto text-[11px] text-muted">
            {feedItems.length} items
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {feedItems.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-muted">
              Waiting for team to join and start commenting...
            </div>
          ) : (
            feedItems.map((item) => {
              const sectionTitle =
                sections[item.section_index]?.title || "";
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
                    {item.author}
                    <span className="font-normal text-muted">
                      {isComment
                        ? "highlighted_text" in item && item.highlighted_text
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
                    {timeAgo(item.created_at)} · {sectionTitle}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
