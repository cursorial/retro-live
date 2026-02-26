"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { getInitials, getColor, timeAgo } from "@/lib/colors";
import type { Session, Section, Comment, Response, Participant, BroadcastPayload } from "@/lib/types";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ChevronLeft, ChevronRight, Copy, Check, FileDown, Radio, Users } from "lucide-react";

interface Props {
  session: Session;
  initialSections: Section[];
  initialComments: Comment[];
  initialResponses: Response[];
}

export default function PresenterView({ session, initialSections, initialComments, initialResponses }: Props) {
  const [currentSection, setCurrentSection] = useState(session.current_section);
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [responses, setResponses] = useState<Response[]>(initialResponses);
  const [participants, setParticipants] = useState<Record<string, Participant>>({});
  const [copied, setCopied] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const sections = initialSections;

  const joinUrl = typeof window !== "undefined" ? `${window.location.origin}/session/${session.id}/join` : "";

  const navigate = useCallback(async (direction: number) => {
    const next = currentSection + direction;
    if (next < 0 || next >= sections.length) return;
    setCurrentSection(next);
    await supabase.from("retro_sessions").update({ current_section: next }).eq("id", session.id);
    channelRef.current?.send({ type: "broadcast", event: "session", payload: { type: "navigate", section: next } satisfies BroadcastPayload });
  }, [currentSection, sections.length, session.id]);

  const goTo = useCallback(async (index: number) => {
    setCurrentSection(index);
    await supabase.from("retro_sessions").update({ current_section: index }).eq("id", session.id);
    channelRef.current?.send({ type: "broadcast", event: "session", payload: { type: "navigate", section: index } satisfies BroadcastPayload });
  }, [session.id]);

  useEffect(() => {
    const channel = supabase.channel(`session:${session.id}`, { config: { presence: { key: session.presenter_name } } });
    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<Participant>();
        const flat: Record<string, Participant> = {};
        for (const [, presences] of Object.entries(state)) for (const p of presences) flat[p.id] = p as unknown as Participant;
        setParticipants(flat);
      })
      .on("broadcast", { event: "session" }, ({ payload }) => {
        const msg = payload as BroadcastPayload;
        if (msg.type === "comment_added") setComments((prev) => prev.some((c) => c.id === msg.comment.id) ? prev : [...prev, msg.comment]);
        else if (msg.type === "response_added") setResponses((prev) => prev.some((r) => r.id === msg.response.id) ? prev : [...prev, msg.response]);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await channel.track({ name: session.presenter_name, role: "presenter", id: `presenter-${session.id}`, online_at: new Date().toISOString() });
      });
    channelRef.current = channel;

    const cSub = supabase.channel(`comments:${session.id}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "retro_comments", filter: `session_id=eq.${session.id}` }, (p) => setComments((prev) => prev.some((c) => c.id === p.new.id) ? prev : [...prev, p.new as Comment])).subscribe();
    const rSub = supabase.channel(`responses:${session.id}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "retro_responses", filter: `session_id=eq.${session.id}` }, (p) => setResponses((prev) => prev.some((r) => r.id === p.new.id) ? prev : [...prev, p.new as Response])).subscribe();

    return () => { channel.unsubscribe(); cSub.unsubscribe(); rSub.unsubscribe(); };
  }, [session.id, session.presenter_name]);

  const feedItems = [
    ...comments.map((c) => ({ ...c, _type: "comment" as const })),
    ...responses.map((r) => ({ ...r, _type: "response" as const })),
  ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const participantList = Object.values(participants);
  const sec = sections[currentSection];

  function copyJoinLink() {
    navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="grid h-screen grid-cols-[280px_1fr_340px] overflow-hidden">
      {/* Sidebar */}
      <div className="flex flex-col border-r bg-card">
        <div className="p-5">
          <h1 className="text-lg font-bold tracking-tight">Retro <span className="text-primary">Live</span></h1>
          <Badge variant="outline" className="mt-2 border-primary/30 text-primary">Presenter</Badge>
        </div>
        <Separator />

        <ScrollArea className="flex-1">
          <div className="p-2">
            {sections.map((s, i) => {
              const isDone = i < currentSection;
              const isActive = i === currentSection;
              return (
                <button key={s.id} onClick={() => goTo(i)} className={`mb-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-[13px] transition-colors ${isActive ? "bg-primary/15 font-semibold text-foreground" : isDone ? "text-retro-green" : "text-muted-foreground hover:bg-secondary"}`}>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${isActive ? "bg-primary text-primary-foreground" : isDone ? "bg-retro-green text-white" : "bg-secondary"}`}>
                    {isDone ? "✓" : i}
                  </span>
                  <span className="flex-1 truncate">{s.title}</span>
                </button>
              );
            })}
          </div>
        </ScrollArea>

        <Separator />
        <div className="flex flex-col gap-2 p-3">
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={() => navigate(-1)} disabled={currentSection === 0}>
              <ChevronLeft className="mr-1 h-4 w-4" /> Prev
            </Button>
            <Button size="sm" className="flex-1" onClick={() => navigate(1)} disabled={currentSection === sections.length - 1}>
              Next <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
          <Button variant="outline" size="sm" className="border-retro-green/30 text-retro-green hover:bg-retro-green-soft" onClick={copyJoinLink}>
            {copied ? <><Check className="mr-2 h-3 w-3" /> Copied!</> : <><Copy className="mr-2 h-3 w-3" /> Copy Join Link</>}
          </Button>
          <Button variant="outline" size="sm" className="border-retro-amber/30 text-retro-amber hover:bg-retro-amber-soft" asChild>
            <a href={`/api/session/${session.id}/export`} target="_blank"><FileDown className="mr-2 h-3 w-3" /> Export Markdown</a>
          </Button>
        </div>

        <Separator />
        <div className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
          <Users className="h-3.5 w-3.5 text-retro-green" />
          <span>{participantList.length} connected</span>
          <div className="ml-auto flex">
            {participantList.slice(0, 8).map((p) => (
              <Tooltip key={p.id}>
                <TooltipTrigger asChild>
                  <div className="-ml-1.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-card text-[10px] font-bold text-white first:ml-0" style={{ background: getColor(p.name) }}>
                    {getInitials(p.name)}
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top"><p>{p.name}</p></TooltipContent>
              </Tooltip>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <ScrollArea className="h-screen">
        <div className="mx-auto max-w-[800px] p-8">
          {sec && <div className="retro-content" dangerouslySetInnerHTML={{ __html: sec.html }} />}
        </div>
      </ScrollArea>

      {/* Feed */}
      <div className="flex flex-col border-l bg-card">
        <div className="flex items-center gap-2 p-4">
          <Radio className="h-3.5 w-3.5 animate-pulse-dot text-destructive" />
          <h2 className="text-sm font-semibold">Live Activity</h2>
          <span className="ml-auto text-[11px] text-muted-foreground">{feedItems.length} items</span>
        </div>
        <Separator />

        <ScrollArea className="flex-1">
          <div className="p-3">
            {feedItems.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Waiting for team to join and start commenting...</p>
            ) : feedItems.map((item) => {
              const sectionTitle = sections[item.section_index]?.title || "";
              const isComment = item._type === "comment";
              return (
                <div key={item.id} className="mb-2 animate-slide-in rounded-lg border bg-secondary/50 p-3 text-[13px]">
                  <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                    <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[8px] font-bold text-white" style={{ background: getColor(item.author) }}>{getInitials(item.author)}</span>
                    {item.author}
                    <span className="font-normal text-muted-foreground">{isComment ? ("highlighted_text" in item && item.highlighted_text ? "highlighted" : "commented") : "responded"}</span>
                  </div>
                  {isComment && "highlighted_text" in item && item.highlighted_text && (
                    <div className="my-1.5 border-l-2 border-retro-amber pl-2 text-[11px] italic text-muted-foreground">&ldquo;{item.highlighted_text}&rdquo;</div>
                  )}
                  <div className="leading-relaxed">{item.text}</div>
                  <div className="mt-1 text-[10px] text-muted-foreground">{timeAgo(item.created_at)} · {sectionTitle}</div>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
