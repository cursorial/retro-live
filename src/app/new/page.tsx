"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  markdownToHtml,
  buildPromptTemplate,
  validateRetroInput,
  RETRO_JSON_SCHEMA,
  type RetroInput,
} from "@/lib/markdown";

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

  const tryParseJson = useCallback((raw: string) => {
    setError("");
    const trimmed = raw.trim();
    if (!trimmed) {
      setParsed(null);
      return;
    }

    let cleaned = trimmed;
    if (cleaned.startsWith("```")) {
      cleaned = cleaned.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
    }

    try {
      const obj = JSON.parse(cleaned);
      const result = validateRetroInput(obj);
      if (result.valid) {
        setParsed(result.data);
        setJsonInput(cleaned);
      } else {
        setParsed(null);
        setError(result.error);
      }
    } catch {
      setParsed(null);
      if (trimmed.length > 10) {
        setError("Invalid JSON — make sure the LLM output is valid JSON");
      }
    }
  }, []);

  useEffect(() => {
    const hash = window.location.hash.slice(1);
    if (!hash) return;

    let decoded = hash;
    try {
      decoded = decodeURIComponent(hash);
    } catch {
      // already decoded
    }

    if (decoded.startsWith("{")) {
      setJsonInput(decoded);
      tryParseJson(decoded);
      setStep("preview");
    } else {
      try {
        const fromBase64 = atob(decoded);
        if (fromBase64.startsWith("{")) {
          setJsonInput(fromBase64);
          tryParseJson(fromBase64);
          setStep("preview");
        }
      } catch {
        // not base64
      }
    }
  }, [tryParseJson]);

  function copyPrompt() {
    navigator.clipboard.writeText(buildPromptTemplate(topic));
    setPromptCopied(true);
    setTimeout(() => setPromptCopied(false), 2000);
  }

  function copyMagicLink() {
    if (!jsonInput.trim()) return;
    const encoded = encodeURIComponent(jsonInput.trim());
    const url = `${window.location.origin}/new#${encoded}`;
    navigator.clipboard.writeText(url);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  }

  async function createSession() {
    if (!parsed) return;
    setLoading(true);
    setError("");

    try {
      const { data: session, error: sessionError } = await supabase
        .from("retro_sessions")
        .insert({
          title: parsed.title,
          presenter_name: parsed.presenter || "Presenter",
        })
        .select()
        .single();

      if (sessionError) throw sessionError;

      const sectionRows = parsed.sections.map((s, i) => ({
        session_id: session.id,
        idx: i,
        title: s.title,
        html: markdownToHtml(s.markdown),
        prompts: s.prompts ?? [],
      }));

      const { error: sectionsError } = await supabase
        .from("retro_sections")
        .insert(sectionRows);

      if (sectionsError) throw sectionsError;

      router.push(`/session/${session.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create session");
      setLoading(false);
    }
  }

  const promptTemplate = buildPromptTemplate(topic);

  return (
    <div className="min-h-screen p-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8">
          <a href="/" className="text-sm text-muted hover:text-text">
            ← Back
          </a>
          <h1 className="mt-3 text-2xl font-bold">
            Create with <span className="text-accent">AI</span>
          </h1>
          <p className="mt-1 text-sm text-muted">
            Use any LLM to generate a full retro session, then import it here
          </p>
        </div>

        <div className="mb-6 flex items-center gap-3">
          {(
            [
              ["prompt", "1. Get Prompt"],
              ["paste", "2. Paste JSON"],
              ["preview", "3. Preview & Create"],
            ] as const
          ).map(([s, label]) => (
            <button
              key={s}
              onClick={() => setStep(s)}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                step === s
                  ? "bg-accent text-white"
                  : "bg-surface text-muted hover:text-text"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-soft px-4 py-3 text-sm text-red">
            {error}
          </div>
        )}

        {step === "prompt" && (
          <div className="space-y-5">
            <div className="rounded-xl border border-border bg-surface p-6">
              <label className="mb-2 block text-xs font-medium text-muted">
                What&apos;s the retro about?
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Q1 2026 Sprint, Creator Earnings X1 Cycle, Team Onboarding"
                className="mb-4 w-full rounded-lg border border-border bg-surface2 px-4 py-3 text-sm text-text placeholder-muted focus:border-accent focus:outline-none"
              />

              <label className="mb-2 block text-xs font-medium text-muted">
                Copy this prompt to your LLM (ChatGPT, Claude, etc.)
              </label>
              <div className="relative">
                <pre className="max-h-64 overflow-y-auto rounded-lg border border-border bg-bg p-4 font-mono text-xs leading-relaxed text-muted">
                  {promptTemplate}
                </pre>
                <button
                  onClick={copyPrompt}
                  className="absolute right-3 top-3 rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-white transition-all hover:brightness-110"
                >
                  {promptCopied ? "✓ Copied!" : "Copy Prompt"}
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-border bg-surface p-6">
              <h3 className="mb-2 text-sm font-semibold">How it works</h3>
              <ol className="space-y-2 text-sm text-muted">
                <li className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                    1
                  </span>
                  Copy the prompt above and paste it into any LLM
                </li>
                <li className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                    2
                  </span>
                  The LLM will generate JSON with all your retro sections and
                  discussion prompts
                </li>
                <li className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-content rounded-full bg-accent text-[10px] font-bold text-white">
                    3
                  </span>
                  Paste the JSON output here and preview your session
                </li>
                <li className="flex gap-2">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                    4
                  </span>
                  Click Create — your live retro session is ready to share
                </li>
              </ol>
            </div>

            <button
              onClick={() => setStep("paste")}
              className="w-full rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110"
            >
              I&apos;ve got my JSON — Next →
            </button>
          </div>
        )}

        {step === "paste" && (
          <div className="space-y-5">
            <div className="rounded-xl border border-border bg-surface p-6">
              <label className="mb-2 block text-xs font-medium text-muted">
                Paste the JSON from your LLM
              </label>
              <textarea
                value={jsonInput}
                onChange={(e) => {
                  setJsonInput(e.target.value);
                  tryParseJson(e.target.value);
                }}
                placeholder={`Paste JSON here...\n\nExpected format:\n${RETRO_JSON_SCHEMA}`}
                rows={16}
                className="w-full resize-y rounded-lg border border-border bg-surface2 px-4 py-3 font-mono text-xs leading-relaxed text-text placeholder-muted focus:border-accent focus:outline-none"
              />
              {parsed && (
                <div className="mt-3 flex items-center gap-2 rounded-lg bg-green-soft px-3 py-2 text-sm text-green">
                  ✓ Valid JSON — {parsed.sections.length} sections detected
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setStep("prompt")}
                className="rounded-lg border border-border bg-surface2 px-4 py-3 text-sm font-semibold text-text transition-colors hover:bg-border"
              >
                ← Back
              </button>
              <button
                onClick={() => setStep("preview")}
                disabled={!parsed}
                className="flex-1 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Preview →
              </button>
            </div>
          </div>
        )}

        {step === "preview" && (
          <div className="space-y-5">
            {parsed ? (
              <>
                <div className="rounded-xl border border-border bg-surface p-6">
                  <div className="mb-4 flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-bold">{parsed.title}</h2>
                      {parsed.presenter && (
                        <p className="text-xs text-muted">
                          Presenter: {parsed.presenter}
                        </p>
                      )}
                    </div>
                    <span className="rounded-lg bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                      {parsed.sections.length} sections
                    </span>
                  </div>

                  <div className="space-y-3">
                    {parsed.sections.map((sec, i) => (
                      <div
                        key={i}
                        className="rounded-lg border border-border bg-surface2 p-4"
                      >
                        <div className="mb-1 flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-accent text-[10px] font-bold text-white">
                            {i}
                          </span>
                          <span className="text-sm font-semibold">
                            {sec.title}
                          </span>
                        </div>
                        <p className="mb-2 line-clamp-2 text-xs text-muted">
                          {sec.markdown.slice(0, 150)}
                          {sec.markdown.length > 150 ? "..." : ""}
                        </p>
                        {sec.prompts && sec.prompts.length > 0 && (
                          <div className="flex gap-1.5">
                            {sec.prompts.map((p, j) => (
                              <span
                                key={j}
                                className="rounded bg-amber-soft px-2 py-0.5 text-[10px] font-medium text-amber"
                                title={p.question}
                              >
                                Q{j + 1}: {p.question.slice(0, 30)}
                                {p.question.length > 30 ? "..." : ""}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => setStep("paste")}
                    className="rounded-lg border border-border bg-surface2 px-4 py-3 text-sm font-semibold text-text transition-colors hover:bg-border"
                  >
                    ← Edit JSON
                  </button>
                  <button
                    onClick={copyMagicLink}
                    className="rounded-lg border border-accent/30 bg-accent-soft px-4 py-3 text-sm font-semibold text-accent transition-colors hover:bg-accent/25"
                    title="Copy a shareable link that pre-fills this retro"
                  >
                    {linkCopied ? "✓ Link Copied!" : "🔗 Copy Magic Link"}
                  </button>
                  <button
                    onClick={createSession}
                    disabled={loading}
                    className="flex-1 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {loading
                      ? "Creating..."
                      : `Create Session (${parsed.sections.length} sections)`}
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-border bg-surface p-8 text-center">
                <p className="mb-3 text-sm text-muted">
                  No valid JSON detected yet
                </p>
                <button
                  onClick={() => setStep("paste")}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white"
                >
                  ← Go back and paste JSON
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
