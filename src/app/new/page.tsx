"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { renderSectionHtml, extractPrompts, buildPromptTemplate, BLOCK_SCHEMA, validateRetroInput, type RetroInput } from "@/lib/blocks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ArrowLeft, ArrowRight, Copy, Check, Link2, Sparkles, ChevronDown, ChevronRight, MessageSquare } from "lucide-react";

type Step = "prompt" | "paste" | "preview";

export default function NewSessionPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("prompt");
  const [topic, setTopic] = useState("");
  const [jsonInput, setJsonInput] = useState("");
  const [parsed, setParsed] = useState<RetroInput | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [expandedSection, setExpandedSection] = useState<number | null>(null);

  const tryParseJson = useCallback((raw: string) => {
    setError("");
    let cleaned = raw.trim();
    if (!cleaned) { setParsed(null); return; }
    if (cleaned.startsWith("```")) { cleaned = cleaned.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, ""); }
    try {
      const result = validateRetroInput(JSON.parse(cleaned));
      if (result.valid) { setParsed(result.data); setJsonInput(cleaned); } else { setParsed(null); setError(result.error); }
    } catch {
      setParsed(null);
      if (cleaned.length > 10) setError("Invalid JSON — make sure the LLM output is valid JSON");
    }
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    let decoded = hash;
    try { decoded = decodeURIComponent(hash); } catch { /* noop */ }
    if (decoded.startsWith("{")) { setJsonInput(decoded); tryParseJson(decoded); setStep("preview"); return; }
    try { const b = atob(decoded); if (b.startsWith("{")) { setJsonInput(b); tryParseJson(b); setStep("preview"); } } catch { /* noop */ }
  }, [tryParseJson]);

  function copyPrompt() {
    navigator.clipboard.writeText(buildPromptTemplate(topic));
    setPromptCopied(true);
    setTimeout(() => setPromptCopied(false), 2000);
  }

  function copyMagicLink() {
    if (!jsonInput.trim()) return;
    navigator.clipboard.writeText(`${window.location.origin}/new#${encodeURIComponent(jsonInput.trim())}`);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  }

  async function createSession() {
    if (!parsed) return;
    setLoading(true);
    setError("");
    try {
      const { data: session, error: e1 } = await supabase.from("retro_sessions").insert({ title: parsed.title, presenter_name: parsed.presenter || "Presenter" }).select().single();
      if (e1) throw e1;
      const rows = parsed.sections.map((s, i) => ({ session_id: session.id, idx: i, title: s.title, html: renderSectionHtml(s), prompts: extractPrompts(s) }));
      const { error: e2 } = await supabase.from("retro_sections").insert(rows);
      if (e2) throw e2;
      router.push(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create session");
      setLoading(false);
    }
  }

  const totalBlocks = parsed?.sections.reduce((n, s) => n + s.blocks.length, 0) ?? 0;

  return (
    <div className="min-h-screen p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <Button variant="ghost" size="sm" className="mb-3 -ml-2 text-muted-foreground" onClick={() => router.push("/")}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Back
          </Button>
          <h1 className="text-2xl font-bold tracking-tight">
            Create with <span className="text-primary">AI</span>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Use any LLM to generate a rich retro with stats, timelines, OKRs, and discussion prompts
          </p>
        </div>

        <div className="mb-6 flex gap-1 rounded-lg bg-card p-1">
          {([["prompt", "1. Get Prompt"], ["paste", "2. Paste JSON"], ["preview", "3. Preview"]] as const).map(([s, label]) => (
            <Button key={s} variant={step === s ? "default" : "ghost"} size="sm" onClick={() => setStep(s)} className="flex-1">
              {label}
            </Button>
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {step === "prompt" && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Generate your prompt</CardTitle>
                <CardDescription>Enter a topic and we&apos;ll build a prompt you can paste into any LLM</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Q1 2026 Sprint, Creator Earnings X1 Cycle" />
                <div className="relative">
                  <pre className="max-h-72 overflow-y-auto rounded-lg border bg-background p-4 font-mono text-xs leading-relaxed text-muted-foreground">
                    {buildPromptTemplate(topic)}
                  </pre>
                  <Button size="sm" className="absolute right-3 top-3" onClick={copyPrompt}>
                    {promptCopied ? <><Check className="mr-1 h-3 w-3" /> Copied</> : <><Copy className="mr-1 h-3 w-3" /> Copy Prompt</>}
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <p className="mb-3 text-xs font-medium text-muted-foreground">Available block types</p>
                <div className="flex flex-wrap gap-1.5">
                  {["header", "text", "stats", "card", "callout", "timeline", "team", "discussion", "okr", "list"].map((t) => (
                    <Badge key={t} variant="secondary" className="font-mono text-[10px]">{t}</Badge>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Button onClick={() => setStep("paste")} className="w-full">
              I&apos;ve got my JSON <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        )}

        {step === "paste" && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Paste the JSON output</CardTitle>
                <CardDescription>Copy the JSON from your LLM and paste it below</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea
                  value={jsonInput}
                  onChange={(e) => { setJsonInput(e.target.value); tryParseJson(e.target.value); }}
                  placeholder="Paste JSON here..."
                  rows={20}
                  className="font-mono text-xs leading-relaxed"
                />
                {parsed && (
                  <div className="flex items-center gap-2 rounded-lg border border-retro-green/30 bg-retro-green-soft px-3 py-2 text-sm text-retro-green">
                    <Check className="h-4 w-4" />
                    Valid — {parsed.sections.length} sections, {totalBlocks} blocks
                  </div>
                )}
              </CardContent>
            </Card>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setStep("prompt")}>
                <ArrowLeft className="mr-1 h-4 w-4" /> Back
              </Button>
              <Button onClick={() => setStep("preview")} disabled={!parsed} className="flex-1">
                Preview <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {step === "preview" && parsed ? (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle>{parsed.title}</CardTitle>
                    {parsed.presenter && <CardDescription>Presenter: {parsed.presenter}</CardDescription>}
                  </div>
                  <Badge variant="secondary">
                    {parsed.sections.length} sections · {totalBlocks} blocks
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-1">
                {parsed.sections.map((sec, i) => {
                  const prompts = extractPrompts(sec);
                  const isExpanded = expandedSection === i;
                  return (
                    <Collapsible key={i} open={isExpanded} onOpenChange={(open) => setExpandedSection(open ? i : null)}>
                      <CollapsibleTrigger asChild>
                        <button className="flex w-full items-center gap-3 rounded-lg border bg-secondary/50 p-3 text-left transition-colors hover:bg-secondary">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i}</span>
                          <span className="flex-1 text-sm font-medium">{sec.title}</span>
                          {prompts.length > 0 && (
                            <Badge variant="outline" className="border-retro-amber/30 text-retro-amber">
                              <MessageSquare className="mr-1 h-3 w-3" />{prompts.length}
                            </Badge>
                          )}
                          <Badge variant="secondary" className="text-[10px]">{sec.blocks.length} blocks</Badge>
                          {isExpanded ? <ChevronDown className="h-4 w-4 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                        </button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="rounded-b-lg border border-t-0 bg-background p-5">
                          <div className="retro-content" dangerouslySetInnerHTML={{ __html: renderSectionHtml(sec) }} />
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  );
                })}
              </CardContent>
            </Card>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setStep("paste")}>
                <ArrowLeft className="mr-1 h-4 w-4" /> Edit
              </Button>
              <Button variant="outline" onClick={copyMagicLink} className="border-primary/30 text-primary hover:bg-primary/10">
                {linkCopied ? <><Check className="mr-1 h-4 w-4" /> Copied</> : <><Link2 className="mr-1 h-4 w-4" /> Magic Link</>}
              </Button>
              <Button onClick={createSession} disabled={loading} className="flex-1">
                <Sparkles className="mr-2 h-4 w-4" />
                {loading ? "Creating..." : `Create Session (${parsed.sections.length} sections)`}
              </Button>
            </div>
          </div>
        ) : step === "preview" && (
          <Card className="p-8 text-center">
            <p className="mb-3 text-sm text-muted-foreground">No valid JSON detected yet</p>
            <Button onClick={() => setStep("paste")}>
              <ArrowLeft className="mr-1 h-4 w-4" /> Paste JSON
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
