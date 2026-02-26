"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { parseRetroHTML } from "@/lib/parser";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Sparkles, Upload, LogIn, ArrowRight } from "lucide-react";

const SAMPLE_SECTIONS = [
  { title: "Welcome & Overview", html: `<div class="header"><div class="stream-badge">Retrospective</div><h1>Team Retrospective</h1><p class="subtitle">A guided walkthrough of our recent cycle</p><p class="date-range">Use Retro Live to collaborate in real-time</p></div>`, prompts: [] },
  { title: "What Went Well", html: `<h2>What Went Well</h2><p>Let's celebrate our wins from this cycle.</p><div class="discussion-grid"><div class="discussion-card"><div class="number">1</div><div class="question">What was our biggest win this cycle?</div><div class="context">Think about impact, not just effort</div></div><div class="discussion-card"><div class="number">2</div><div class="question">What process or practice should we definitely keep?</div><div class="context">Consider what made collaboration smooth</div></div></div>`, prompts: [{ question: "What was our biggest win this cycle?", context: "Think about impact, not just effort" }, { question: "What process or practice should we definitely keep?", context: "Consider what made collaboration smooth" }] },
  { title: "What Could Improve", html: `<h2>What Could Improve</h2><p>Honest reflection helps us grow.</p><div class="discussion-grid"><div class="discussion-card"><div class="number">1</div><div class="question">What was the biggest blocker or frustration?</div><div class="context">Be specific so we can address root causes</div></div><div class="discussion-card"><div class="number">2</div><div class="question">If you could change one thing about our workflow, what would it be?</div><div class="context">Think about systemic improvements</div></div></div>`, prompts: [{ question: "What was the biggest blocker or frustration?", context: "Be specific so we can address root causes" }, { question: "If you could change one thing about our workflow, what would it be?", context: "Think about systemic improvements" }] },
  { title: "Action Items", html: `<h2>Action Items</h2><p>Let's turn reflections into concrete actions.</p><div class="discussion-grid"><div class="discussion-card"><div class="number">1</div><div class="question">What's the #1 action item from this retro?</div><div class="context">Focus on highest impact changes</div></div><div class="discussion-card"><div class="number">2</div><div class="question">Who should own each action item?</div><div class="context">Assign clear ownership for accountability</div></div></div>`, prompts: [{ question: "What's the #1 action item from this retro?", context: "Focus on highest impact changes" }, { question: "Who should own each action item?", context: "Assign clear ownership for accountability" }] },
  { title: "Closing", html: `<h2>Closing Thoughts</h2><div class="callout">"We do not learn from experience... we learn from reflecting on experience."<div class="attribution">— John Dewey</div></div>`, prompts: [] },
];

export default function HomePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [presenterName, setPresenterName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [htmlContent, setHtmlContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function createSession(sessionTitle: string, sections: typeof SAMPLE_SECTIONS) {
    setLoading(true);
    setError("");
    try {
      const { data: session, error: sessionError } = await supabase.from("retro_sessions").insert({ title: sessionTitle, presenter_name: presenterName || "Presenter" }).select().single();
      if (sessionError) throw sessionError;
      const sectionRows = sections.map((s, i) => ({ session_id: session.id, idx: i, title: s.title, html: s.html, prompts: s.prompts }));
      const { error: sectionsError } = await supabase.from("retro_sections").insert(sectionRows);
      if (sectionsError) throw sectionsError;
      router.push(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create session");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate() {
    if (!title.trim()) return;
    await createSession(title.trim(), SAMPLE_SECTIONS);
  }

  async function handleUpload() {
    if (!title.trim() || !htmlContent.trim()) return;
    const parsed = parseRetroHTML(htmlContent);
    if (parsed.length === 0) { setError("Could not parse any sections from the HTML"); return; }
    await createSession(title.trim(), parsed);
  }

  function handleJoin() {
    if (!joinCode.trim()) return;
    router.push(`/session/${joinCode.trim()}/join`);
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-3xl font-bold tracking-tight">
            Retro <span className="text-primary">Live</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Real-time collaborative retrospectives
          </p>
        </div>

        <Card className="border-primary/20 bg-primary/5 hover:bg-primary/10 transition-colors cursor-pointer" onClick={() => router.push("/new")}>
          <CardContent className="flex items-center gap-4 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold">Create with AI</p>
              <p className="text-xs text-muted-foreground">
                Use any LLM to generate a full retro with rich content
              </p>
            </div>
            <ArrowRight className="h-4 w-4 text-muted-foreground" />
          </CardContent>
        </Card>

        <Tabs defaultValue="create">
          <TabsList className="w-full">
            <TabsTrigger value="create" className="flex-1">Quick Start</TabsTrigger>
            <TabsTrigger value="upload" className="flex-1">Upload HTML</TabsTrigger>
            <TabsTrigger value="join" className="flex-1">Join</TabsTrigger>
          </TabsList>

          <Card className="mt-3">
            {error && (
              <div className="mx-6 mt-6 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {error}
              </div>
            )}

            <TabsContent value="create">
              <CardHeader>
                <CardTitle className="text-base">New Session</CardTitle>
                <CardDescription>Create a session with sample retro content</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground">Session Title</label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Q1 Sprint Retrospective" onKeyDown={(e) => e.key === "Enter" && handleCreate()} />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground">Your Name</label>
                  <Input value={presenterName} onChange={(e) => setPresenterName(e.target.value)} placeholder="Mike Curry" onKeyDown={(e) => e.key === "Enter" && handleCreate()} />
                </div>
                <Button onClick={handleCreate} disabled={loading || !title.trim()} className="w-full">
                  {loading ? "Creating..." : "Create Session"}
                </Button>
              </CardContent>
            </TabsContent>

            <TabsContent value="upload">
              <CardHeader>
                <CardTitle className="text-base">Upload HTML</CardTitle>
                <CardDescription>Paste a retro HTML document to parse into sections</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground">Session Title</label>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Creator Earnings X1 Retro" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground">Your Name</label>
                  <Input value={presenterName} onChange={(e) => setPresenterName(e.target.value)} placeholder="Mike Curry" />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground">Retro HTML</label>
                  <Textarea value={htmlContent} onChange={(e) => setHtmlContent(e.target.value)} placeholder="Paste your retro HTML document here..." rows={6} className="font-mono text-xs" />
                </div>
                <Button onClick={handleUpload} disabled={loading || !title.trim() || !htmlContent.trim()} className="w-full">
                  {loading ? "Creating..." : "Parse & Create Session"}
                </Button>
              </CardContent>
            </TabsContent>

            <TabsContent value="join">
              <CardHeader>
                <CardTitle className="text-base">Join Session</CardTitle>
                <CardDescription>Enter a session ID or paste the join link</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-muted-foreground">Session ID</label>
                  <Input value={joinCode} onChange={(e) => setJoinCode(e.target.value)} placeholder="Paste the session ID" onKeyDown={(e) => e.key === "Enter" && handleJoin()} />
                </div>
                <Button onClick={handleJoin} disabled={!joinCode.trim()} className="w-full">
                  <LogIn className="mr-2 h-4 w-4" /> Join Session
                </Button>
              </CardContent>
            </TabsContent>
          </Card>
        </Tabs>
      </div>
    </div>
  );
}
