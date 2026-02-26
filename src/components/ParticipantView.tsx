"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { getInitials, getColor, timeAgo } from "@/lib/colors";
import type { Session, Section, Comment, Response, Participant, BroadcastPayload } from "@/lib/types";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverContent, PopoverTrigger, PopoverAnchor } from "@/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Radio, Users, Send, Highlighter, X } from "lucide-react";

interface Props {
  session: Session;
  initialSections: Section[];
  initialComments: Comment[];
  initialResponses: Response[];
}

export default function ParticipantView({ session, initialSections, initialComments, initialResponses }: Props) {
  const [joined, setJoined] = useState(false);
  const [name, setName] = useState("");
  const [myId, setMyId] = useState("");
  const [currentSection, setCurrentSection] = useState(session.current_section);
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [responses, setResponses] = useState<Response[]>(initialResponses);
  const [participants, setParticipants] = useState<Record<string, Participant>>({});
  const [activeTab, setActiveTab] = useState("all");
  const [typingAuthor, setTypingAuthor] = useState("");
  const [tooltip, setTooltip] = useState<{ visible: boolean; text: string; x: number; y: number }>({ visible: false, text: "", x: 0, y: 0 });
  const [tooltipComment, setTooltipComment] = useState("");

  const channelRef = useRef<RealtimeChannel | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<Record<string, NodeJS.Timeout>>({});

  const sections = initialSections;
  const sec = sections[currentSection];
  const progress = sections.length > 0 ? ((currentSection + 1) / sections.length) * 100 : 0;
  const participantCount = Object.keys(participants).length;

  function joinSession() {
    if (!name.trim()) return;
    setMyId(`p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    setJoined(true);
  }

  useEffect(() => {
    if (!joined) return;
    const channel = supabase.channel(`session:${session.id}`, { config: { presence: { key: name } } });
    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<Participant>();
        const flat: Record<string, Participant> = {};
        for (const [, presences] of Object.entries(state)) for (const p of presences) flat[p.id] = p as unknown as Participant;
        setParticipants(flat);
      })
      .on("broadcast", { event: "session" }, ({ payload }) => {
        const msg = payload as BroadcastPayload;
        if (msg.type === "navigate") { setCurrentSection(msg.section); mainRef.current?.scrollTo({ top: 0, behavior: "smooth" }); }
        else if (msg.type === "typing" && msg.author !== name) { setTypingAuthor(msg.author); clearTimeout(typingTimerRef.current[msg.author]); typingTimerRef.current[msg.author] = setTimeout(() => setTypingAuthor(""), 3000); }
        else if (msg.type === "comment_added") setComments((prev) => prev.some((c) => c.id === msg.comment.id) ? prev : [...prev, msg.comment]);
        else if (msg.type === "response_added") setResponses((prev) => prev.some((r) => r.id === msg.response.id) ? prev : [...prev, msg.response]);
      })
      .subscribe(async (status) => { if (status === "SUBSCRIBED") await channel.track({ name, role: "participant", id: myId, online_at: new Date().toISOString() }); });
    channelRef.current = channel;

    const cSub = supabase.channel(`p-comments:${session.id}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "retro_comments", filter: `session_id=eq.${session.id}` }, (p) => setComments((prev) => prev.some((c) => c.id === p.new.id) ? prev : [...prev, p.new as Comment])).subscribe();
    const rSub = supabase.channel(`p-responses:${session.id}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "retro_responses", filter: `session_id=eq.${session.id}` }, (p) => setResponses((prev) => prev.some((r) => r.id === p.new.id) ? prev : [...prev, p.new as Response])).subscribe();
    const sSub = supabase.channel(`p-session-state:${session.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "retro_sessions", filter: `id=eq.${session.id}` }, (p) => setCurrentSection((p.new as Session).current_section)).subscribe();

    return () => { channel.unsubscribe(); cSub.unsubscribe(); rSub.unsubscribe(); sSub.unsubscribe(); };
  }, [joined, session.id, name, myId]);

  const handleTextSelection = useCallback(() => {
    const sel = window.getSelection();
    const text = sel?.toString().trim();
    if (text && text.length > 2 && contentRef.current?.contains(sel?.anchorNode ?? null)) {
      const rect = sel!.getRangeAt(0).getBoundingClientRect();
      setTooltip({ visible: true, text: text.length > 120 ? text.slice(0, 120) + "..." : text, x: Math.min(rect.left, window.innerWidth - 320), y: rect.bottom + 8 });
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
    const { data } = await supabase.from("retro_comments").insert({ session_id: session.id, section_index: currentSection, author: name, author_id: myId, text: tooltipComment.trim(), highlighted_text: tooltip.text }).select().single();
    if (data) channelRef.current?.send({ type: "broadcast", event: "session", payload: { type: "comment_added", comment: data } satisfies BroadcastPayload });
    setTooltip({ visible: false, text: "", x: 0, y: 0 });
    setTooltipComment("");
  }

  async function submitResponse(promptIndex: number) {
    const textarea = document.querySelector(`textarea[data-pi="${promptIndex}"]`) as HTMLTextAreaElement | null;
    if (!textarea || !textarea.value.trim()) return;
    const text = textarea.value.trim();
    const { data } = await supabase.from("retro_responses").insert({ session_id: session.id, section_index: currentSection, prompt_index: promptIndex, author: name, author_id: myId, text }).select().single();
    if (data) channelRef.current?.send({ type: "broadcast", event: "session", payload: { type: "response_added", response: data } satisfies BroadcastPayload });
    textarea.value = "";
    textarea.placeholder = "Response submitted ✓";
    textarea.disabled = true;
    setTimeout(() => { textarea.disabled = false; textarea.placeholder = "Add another thought..."; }, 2000);
  }

  function sendTyping() {
    channelRef.current?.send({ type: "broadcast", event: "session", payload: { type: "typing", author: name, authorId: myId } satisfies BroadcastPayload });
  }

  const feedItems = [...comments.map((c) => ({ ...c, _type: "comment" as const })), ...responses.map((r) => ({ ...r, _type: "response" as const }))]
    .filter((item) => activeTab === "all" || (activeTab === "comments" ? item._type === "comment" : item._type === "response"))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  if (!joined) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Card className="w-[380px] text-center">
          <CardHeader>
            <CardTitle className="text-2xl">Retro <span className="text-primary">Live</span></CardTitle>
            <CardDescription>{session.title}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoFocus onKeyDown={(e) => e.key === "Enter" && joinSession()} />
            <Button onClick={joinSession} disabled={!name.trim()} className="w-full">Join Session</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <>
      <div className="grid h-screen grid-cols-[1fr_360px] grid-rows-[auto_1fr]">
        {/* Top bar */}
        <div className="col-span-2 flex items-center gap-3 border-b bg-card px-5 py-2.5">
          <h1 className="text-base font-bold tracking-tight">Retro <span className="text-primary">Live</span></h1>
          <Separator orientation="vertical" className="mx-1 h-5" />
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            Section <Badge variant="secondary" className="mx-0.5 px-2 py-0 font-mono">{currentSection + 1}</Badge> of {sections.length}
            <span className="hidden sm:inline">— <span className="font-medium text-foreground">{sec?.title}</span></span>
          </div>
          <div className="mx-4 flex-1">
            <Progress value={progress} className="h-1.5" />
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="h-3 w-3 text-retro-green" />
            {participantCount}
          </div>
        </div>

        {/* Main content */}
        <div ref={mainRef} className="overflow-y-auto p-8">
          <div className="mx-auto max-w-[760px]">
            <div className="mb-5 flex items-center gap-2 rounded-lg border bg-card px-3.5 py-2.5 text-xs text-muted-foreground">
              <Highlighter className="h-3.5 w-3.5 text-retro-amber" />
              Select any text to highlight and comment — everyone will see your annotations
            </div>

            {sec && <div ref={contentRef} className="retro-content" dangerouslySetInnerHTML={{ __html: sec.html }} />}

            {sec?.prompts?.map((p, i) => (
              <Card key={i} className="mt-6">
                <CardContent className="p-5">
                  <p className="mb-1 text-[15px] font-semibold">{p.question}</p>
                  <p className="mb-3.5 text-xs text-muted-foreground">{p.context}</p>
                  <Textarea data-pi={i} placeholder="Type your thoughts..." onInput={sendTyping} rows={2} className="text-[13px]" />
                  <div className="mt-2.5 flex justify-end">
                    <Button size="sm" onClick={() => submitResponse(i)}>
                      <Send className="mr-1 h-3 w-3" /> Submit
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>

        {/* Sidebar */}
        <div className="flex flex-col border-l bg-card">
          <div className="flex items-center gap-2 px-4 py-3.5">
            <Radio className="h-3.5 w-3.5 animate-pulse-dot text-destructive" />
            <h2 className="text-sm font-semibold">Team Activity</h2>
          </div>
          <Separator />

          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="w-full rounded-none border-b bg-transparent p-0">
              <TabsTrigger value="all" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">All</TabsTrigger>
              <TabsTrigger value="comments" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Comments</TabsTrigger>
              <TabsTrigger value="responses" className="flex-1 rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none">Responses</TabsTrigger>
            </TabsList>
          </Tabs>

          <ScrollArea className="flex-1">
            <div className="p-3">
              {feedItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No activity yet — start commenting!</p>
              ) : feedItems.map((item) => {
                const sTitle = sections[item.section_index]?.title || "";
                const isComment = item._type === "comment";
                return (
                  <div key={item.id} className="mb-2 animate-slide-in rounded-lg border bg-secondary/50 p-3 text-[13px]">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
                      <span className="inline-flex h-[18px] w-[18px] items-center justify-center rounded-full text-[8px] font-bold text-white" style={{ background: getColor(item.author) }}>{getInitials(item.author)}</span>
                      <strong>{item.author}</strong>
                      <span className="font-normal text-muted-foreground">{isComment ? ("highlighted_text" in item && item.highlighted_text ? "highlighted" : "commented") : "responded"}</span>
                    </div>
                    {isComment && "highlighted_text" in item && item.highlighted_text && (
                      <div className="my-1.5 border-l-2 border-retro-amber pl-2 text-[11px] italic text-muted-foreground">&ldquo;{item.highlighted_text}&rdquo;</div>
                    )}
                    <div className="leading-relaxed">{item.text}</div>
                    <div className="mt-1 text-[10px] text-muted-foreground">{timeAgo(item.created_at)} · {sTitle}</div>
                  </div>
                );
              })}
            </div>
          </ScrollArea>

          <Separator />
          <div className="flex min-h-8 items-center gap-1.5 px-4 py-2 text-xs text-muted-foreground">
            {typingAuthor && (<><span className="flex gap-0.5"><span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" /></span>{typingAuthor} is typing...</>)}
          </div>
        </div>
      </div>

      {/* Highlight tooltip */}
      {tooltip.visible && (
        <div
          className="fixed z-50 w-[300px] rounded-xl border bg-card p-3 shadow-lg"
          style={{ left: tooltip.x, top: tooltip.y }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-retro-amber">
            <Highlighter className="h-3 w-3" /> Comment on selection
          </div>
          <div className="mb-2 max-h-10 overflow-hidden rounded-md border-l-2 border-retro-amber bg-secondary px-2.5 py-1.5 text-xs italic text-muted-foreground">
            {tooltip.text}
          </div>
          <Textarea
            value={tooltipComment}
            onChange={(e) => setTooltipComment(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitHighlight(); } }}
            placeholder="Add your comment..."
            autoFocus
            rows={2}
            className="text-[13px]"
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => setTooltip({ visible: false, text: "", x: 0, y: 0 })}>
              Cancel
            </Button>
            <Button size="sm" onClick={submitHighlight}>Comment</Button>
          </div>
        </div>
      )}
    </>
  );
}
