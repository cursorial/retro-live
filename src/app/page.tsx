"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { parseRetroHTML } from "@/lib/parser";

const SAMPLE_SECTIONS = [
  {
    title: "Welcome & Overview",
    html: `<div class="header"><div class="stream-badge">Retrospective</div><h1>Team Retrospective</h1><p class="subtitle">A guided walkthrough of our recent cycle</p><p class="date-range">Use Retro Live to collaborate in real-time</p></div>`,
    prompts: [],
  },
  {
    title: "What Went Well",
    html: `<h2>What Went Well</h2><p>Let's celebrate our wins from this cycle. Think about what worked, what exceeded expectations, and what we should keep doing.</p><div class="card card-accent"><h4>Reflect on</h4><p>Successful deliveries, great collaboration moments, processes that worked smoothly, and personal growth.</p></div><div class="discussion-grid"><div class="discussion-card"><div class="number">1</div><div class="question">What was our biggest win this cycle?</div><div class="context">Think about impact, not just effort</div></div><div class="discussion-card"><div class="number">2</div><div class="question">What process or practice should we definitely keep?</div><div class="context">Consider what made collaboration smooth</div></div></div>`,
    prompts: [
      {
        question: "What was our biggest win this cycle?",
        context: "Think about impact, not just effort",
      },
      {
        question: "What process or practice should we definitely keep?",
        context: "Consider what made collaboration smooth",
      },
    ],
  },
  {
    title: "What Could Improve",
    html: `<h2>What Could Improve</h2><p>Honest reflection helps us grow. What friction did you experience? Where did we fall short?</p><div class="card"><h4>Areas to consider</h4><ul><li>Communication gaps</li><li>Technical debt that slowed us down</li><li>Unclear requirements or scope changes</li><li>Tooling or process inefficiencies</li></ul></div><div class="discussion-grid"><div class="discussion-card"><div class="number">1</div><div class="question">What was the biggest blocker or frustration?</div><div class="context">Be specific so we can address root causes</div></div><div class="discussion-card"><div class="number">2</div><div class="question">If you could change one thing about our workflow, what would it be?</div><div class="context">Think about systemic improvements</div></div></div>`,
    prompts: [
      {
        question: "What was the biggest blocker or frustration?",
        context: "Be specific so we can address root causes",
      },
      {
        question:
          "If you could change one thing about our workflow, what would it be?",
        context: "Think about systemic improvements",
      },
    ],
  },
  {
    title: "Action Items",
    html: `<h2>Action Items</h2><p>Let's turn our reflections into concrete actions. What specific, measurable steps should we take in the next cycle?</p><div class="card card-accent"><h4>Good action items are</h4><ul><li><span class="badge badge-green">Specific</span> — Clear deliverable, not vague goals</li><li><span class="badge badge-blue">Owned</span> — Someone is responsible</li><li><span class="badge badge-amber">Time-bound</span> — Has a deadline or checkpoint</li><li><span class="badge badge-red">Measurable</span> — We'll know if we did it</li></ul></div><div class="discussion-grid"><div class="discussion-card"><div class="number">1</div><div class="question">What's the #1 action item from this retro?</div><div class="context">Focus on highest impact changes</div></div><div class="discussion-card"><div class="number">2</div><div class="question">Who should own each action item?</div><div class="context">Assign clear ownership for accountability</div></div></div>`,
    prompts: [
      {
        question: "What's the #1 action item from this retro?",
        context: "Focus on highest impact changes",
      },
      {
        question: "Who should own each action item?",
        context: "Assign clear ownership for accountability",
      },
    ],
  },
  {
    title: "Closing",
    html: `<h2>Closing Thoughts</h2><p>Thanks for participating in this retrospective. Your honest feedback makes us better as a team.</p><div class="callout">"We do not learn from experience... we learn from reflecting on experience."<div class="attribution">— John Dewey</div></div><div class="card"><h4>Next steps</h4><p>Action items will be tracked and reviewed at the start of next cycle. The session notes will be exported and shared with the team.</p></div>`,
    prompts: [],
  },
];

export default function HomePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [presenterName, setPresenterName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [mode, setMode] = useState<"create" | "join" | "upload">("create");
  const [htmlContent, setHtmlContent] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function createSession(
    sessionTitle: string,
    sections: typeof SAMPLE_SECTIONS
  ) {
    setLoading(true);
    setError("");
    try {
      const { data: session, error: sessionError } = await supabase
        .from("retro_sessions")
        .insert({
          title: sessionTitle,
          presenter_name: presenterName || "Presenter",
        })
        .select()
        .single();

      if (sessionError) throw sessionError;

      const sectionRows = sections.map((s, i) => ({
        session_id: session.id,
        idx: i,
        title: s.title,
        html: s.html,
        prompts: s.prompts,
      }));

      const { error: sectionsError } = await supabase
        .from("retro_sections")
        .insert(sectionRows);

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
    if (parsed.length === 0) {
      setError("Could not parse any sections from the HTML");
      return;
    }
    await createSession(title.trim(), parsed);
  }

  function handleJoin() {
    if (!joinCode.trim()) return;
    router.push(`/session/${joinCode.trim()}/join`);
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="mb-2 text-3xl font-bold">
            Retro <span className="text-accent">Live</span>
          </h1>
          <p className="text-sm text-muted">
            Real-time collaborative retrospectives
          </p>
        </div>

        <a
          href="/new"
          className="mb-4 flex items-center gap-3 rounded-xl border border-accent/30 bg-accent-soft p-4 transition-colors hover:bg-accent/20"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-lg font-bold text-white">
            AI
          </span>
          <div className="flex-1">
            <div className="text-sm font-semibold text-text">
              Create with AI
            </div>
            <div className="text-xs text-muted">
              Use any LLM to generate a full retro — no content writing needed
            </div>
          </div>
          <span className="text-muted">→</span>
        </a>

        <div className="mb-6 flex rounded-lg bg-surface p-1">
          {(["create", "upload", "join"] as const).map((m) => (
            <button
              key={m}
              onClick={() => {
                setMode(m);
                setError("");
              }}
              className={`flex-1 rounded-md px-4 py-2 text-sm font-semibold transition-colors ${
                mode === m
                  ? "bg-accent text-white"
                  : "text-muted hover:text-text"
              }`}
            >
              {m === "create"
                ? "Quick Start"
                : m === "upload"
                  ? "Upload HTML"
                  : "Join"}
            </button>
          ))}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-8">
          {error && (
            <div className="mb-4 rounded-lg bg-red-soft px-4 py-3 text-sm text-red">
              {error}
            </div>
          )}

          {mode === "create" && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Session Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Q1 Sprint Retrospective"
                  className="w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Your Name
                </label>
                <input
                  type="text"
                  value={presenterName}
                  onChange={(e) => setPresenterName(e.target.value)}
                  placeholder="Mike Curry"
                  className="w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
                  onKeyDown={(e) => e.key === "Enter" && handleCreate()}
                />
              </div>
              <button
                onClick={handleCreate}
                disabled={loading || !title.trim()}
                className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? "Creating..." : "Create Session"}
              </button>
              <p className="text-center text-xs text-muted">
                Creates a session with sample retro content to get started
              </p>
            </div>
          )}

          {mode === "upload" && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Session Title
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Creator Earnings X1 Retro"
                  className="w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Your Name
                </label>
                <input
                  type="text"
                  value={presenterName}
                  onChange={(e) => setPresenterName(e.target.value)}
                  placeholder="Mike Curry"
                  className="w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Retro HTML
                </label>
                <textarea
                  value={htmlContent}
                  onChange={(e) => setHtmlContent(e.target.value)}
                  placeholder="Paste your retro HTML document here..."
                  rows={6}
                  className="w-full resize-y rounded-lg border border-border bg-surface2 px-4 py-3 font-mono text-xs text-text placeholder-muted focus:border-accent focus:outline-none"
                />
              </div>
              <button
                onClick={handleUpload}
                disabled={
                  loading || !title.trim() || !htmlContent.trim()
                }
                className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? "Creating..." : "Parse & Create Session"}
              </button>
            </div>
          )}

          {mode === "join" && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-muted">
                  Session ID
                </label>
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Paste the session ID"
                  className="w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
                  onKeyDown={(e) => e.key === "Enter" && handleJoin()}
                />
              </div>
              <button
                onClick={handleJoin}
                disabled={!joinCode.trim()}
                className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Join Session
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
