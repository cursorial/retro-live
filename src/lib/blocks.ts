import { marked } from "marked";

marked.setOptions({ breaks: true, gfm: true });

export interface HeaderBlock {
  type: "header";
  title: string;
  subtitle?: string;
  badge?: string;
  date_range?: string;
}

export interface TextBlock {
  type: "text";
  content: string;
}

export interface StatsBlock {
  type: "stats";
  items: { value: string; label: string }[];
}

export interface CardBlock {
  type: "card";
  title?: string;
  content: string;
  accent?: boolean;
}

export interface CalloutBlock {
  type: "callout";
  quote: string;
  attribution?: string;
}

export interface TimelineBlock {
  type: "timeline";
  items: { date: string; title: string; description?: string }[];
}

export interface TeamBlock {
  type: "team";
  members: { name: string; role: string }[];
}

export interface DiscussionBlock {
  type: "discussion";
  items: { question: string; context?: string }[];
}

export interface OkrBlock {
  type: "okr";
  items: {
    title: string;
    target: string;
    actual: string;
    status: "achieved" | "partial" | "missed" | "in_progress";
  }[];
}

export interface ListBlock {
  type: "list";
  title?: string;
  ordered?: boolean;
  items: string[];
}

export interface DividerBlock {
  type: "divider";
}

export type ContentBlock =
  | HeaderBlock
  | TextBlock
  | StatsBlock
  | CardBlock
  | CalloutBlock
  | TimelineBlock
  | TeamBlock
  | DiscussionBlock
  | OkrBlock
  | ListBlock
  | DividerBlock;

export interface RetroSectionInput {
  title: string;
  blocks: ContentBlock[];
  prompts?: { question: string; context: string }[];
}

export interface RetroInput {
  title: string;
  presenter?: string;
  sections: RetroSectionInput[];
}

function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function md(text: string): string {
  return marked.parse(text, { async: false }) as string;
}

const STATUS_BADGE: Record<string, { cls: string; label: string }> = {
  achieved: { cls: "badge-green", label: "Achieved" },
  partial: { cls: "badge-amber", label: "Partial" },
  missed: { cls: "badge-red", label: "Missed" },
  in_progress: { cls: "badge-blue", label: "In Progress" },
};

function renderBlock(block: ContentBlock): string {
  switch (block.type) {
    case "header":
      return `<div class="header">${block.badge ? `<div class="stream-badge">${esc(block.badge)}</div>` : ""}<h1>${esc(block.title)}</h1>${block.subtitle ? `<p class="subtitle">${esc(block.subtitle)}</p>` : ""}${block.date_range ? `<p class="date-range">${esc(block.date_range)}</p>` : ""}</div>`;

    case "text":
      return md(block.content);

    case "stats":
      return `<div class="stats-row">${block.items.map((s) => `<div class="stat-card"><div class="stat-number">${esc(s.value)}</div><div class="stat-label">${esc(s.label)}</div></div>`).join("")}</div>`;

    case "card":
      return `<div class="card${block.accent ? " card-accent" : ""}">${block.title ? `<h4>${esc(block.title)}</h4>` : ""}${md(block.content)}</div>`;

    case "callout":
      return `<div class="callout">${esc(block.quote)}${block.attribution ? `<div class="attribution">— ${esc(block.attribution)}</div>` : ""}</div>`;

    case "timeline":
      return `<div class="card">${block.items.map((t) => `<div class="timeline-item"><div class="timeline-date">${esc(t.date)}</div><div><div class="timeline-title">${esc(t.title)}</div>${t.description ? `<div class="timeline-desc">${esc(t.description)}</div>` : ""}</div></div>`).join("")}</div>`;

    case "team":
      return `<div class="team-grid">${block.members.map((m) => `<div class="team-member"><div class="name">${esc(m.name)}</div><div class="role">${esc(m.role)}</div></div>`).join("")}</div>`;

    case "discussion":
      return `<div class="discussion-grid">${block.items.map((d, i) => `<div class="discussion-card"><div class="number">${i + 1}</div><div class="question">${esc(d.question)}</div>${d.context ? `<div class="context">${esc(d.context)}</div>` : ""}</div>`).join("")}</div>`;

    case "okr":
      return block.items
        .map((o) => {
          const badge = STATUS_BADGE[o.status] || STATUS_BADGE.in_progress;
          return `<div class="okr-card"><div class="okr-header"><div class="okr-title">${esc(o.title)}</div><span class="badge ${badge.cls}">${badge.label}</span></div><div class="okr-target"><strong>Target:</strong> ${esc(o.target)}</div><div class="okr-reality"><strong>Actual:</strong> ${esc(o.actual)}</div></div>`;
        })
        .join("");

    case "list": {
      const tag = block.ordered ? "ol" : "ul";
      return `${block.title ? `<h4>${esc(block.title)}</h4>` : ""}<${tag}>${block.items.map((li) => `<li>${md(li).replace(/^<p>|<\/p>\s*$/g, "")}</li>`).join("")}</${tag}>`;
    }

    case "divider":
      return "<hr />";

    default:
      return "";
  }
}

export function renderSectionHtml(section: RetroSectionInput): string {
  const hasExplicitHeader = section.blocks.some((b) => b.type === "header");
  const titleHtml = hasExplicitHeader ? "" : `<h2>${esc(section.title)}</h2>`;
  const blocksHtml = section.blocks.map(renderBlock).join("\n");
  return titleHtml + blocksHtml;
}

export function extractPrompts(
  section: RetroSectionInput
): { question: string; context: string }[] {
  const explicit = section.prompts ?? [];
  if (explicit.length > 0) return explicit;

  const fromDiscussion = section.blocks
    .filter((b): b is DiscussionBlock => b.type === "discussion")
    .flatMap((b) =>
      b.items.map((d) => ({ question: d.question, context: d.context ?? "" }))
    );

  return fromDiscussion;
}

export const BLOCK_SCHEMA = `{
  "title": "string — session title",
  "presenter": "string (optional) — presenter name",
  "sections": [
    {
      "title": "string — section heading",
      "blocks": [
        // Mix and match any of these block types per section:

        { "type": "header", "title": "...", "subtitle": "...", "badge": "...", "date_range": "..." }
        // Hero header — use for the intro section only

        { "type": "text", "content": "Markdown text — supports **bold**, *italic*, [links](url), etc." }
        // Free-form markdown paragraph(s)

        { "type": "stats", "items": [{ "value": "$2.4M", "label": "Revenue" }, { "value": "94%", "label": "Target Hit" }] }
        // Grid of big stat numbers — 2-4 items works best

        { "type": "card", "title": "Optional heading", "content": "Markdown body", "accent": true }
        // Bordered card, accent=true adds a purple left border

        { "type": "callout", "quote": "Insightful quote here", "attribution": "Person Name" }
        // Styled blockquote with optional attribution

        { "type": "timeline", "items": [{ "date": "Jan 15", "title": "Milestone", "description": "Details" }] }
        // Chronological timeline of events

        { "type": "team", "members": [{ "name": "Alice Smith", "role": "Tech Lead" }] }
        // Grid of team member cards

        { "type": "discussion", "items": [{ "question": "What was our biggest win?", "context": "Think about impact" }] }
        // Numbered discussion cards — ALSO automatically become interactive prompts participants can respond to

        { "type": "okr", "items": [{ "title": "Objective name", "target": "Target metric", "actual": "Actual result", "status": "achieved" }] }
        // OKR tracker cards — status: "achieved" | "partial" | "missed" | "in_progress"

        { "type": "list", "title": "Optional heading", "ordered": false, "items": ["Item 1", "Item 2"] }
        // Bullet or numbered list

        { "type": "divider" }
        // Horizontal rule separator
      ]
    }
  ]
}`;

export function buildPromptTemplate(topic: string): string {
  return `Create a detailed retrospective session about: ${topic || "[YOUR TOPIC]"}

Output ONLY a valid JSON object (no markdown fences, no explanation) using this schema:

${BLOCK_SCHEMA}

Requirements:
- 5-8 sections total
- Section 1: Use a "header" block for the intro, followed by "text", "stats", and optionally a "team" block
- Middle sections (e.g. "What Went Well", "What Could Improve", "Key Metrics / OKRs", "Timeline"): use a rich mix of block types — stats, cards, callouts, timelines, OKRs, lists. Each should have a "discussion" block with 2-3 thought-provoking questions
- Final section: "Action Items" or "Closing" with a card, list, or callout
- Use **specific, realistic data** — concrete numbers, names, dates, percentages. Never use placeholder text
- Each section should have 3-7 blocks for visual richness
- Stats blocks should have 3-4 items
- Timeline blocks should have 3-6 events
- Make discussion questions specific to the topic, not generic`;
}

export function validateRetroInput(
  data: unknown
): { valid: true; data: RetroInput } | { valid: false; error: string } {
  if (!data || typeof data !== "object") {
    return { valid: false, error: "Input must be a JSON object" };
  }

  const obj = data as Record<string, unknown>;

  if (!obj.title || typeof obj.title !== "string") {
    return { valid: false, error: 'Missing or invalid "title" (string)' };
  }

  if (!Array.isArray(obj.sections) || obj.sections.length === 0) {
    return { valid: false, error: '"sections" must be a non-empty array' };
  }

  for (let i = 0; i < obj.sections.length; i++) {
    const sec = obj.sections[i] as Record<string, unknown>;
    if (!sec.title || typeof sec.title !== "string") {
      return { valid: false, error: `Section ${i}: missing "title"` };
    }

    if (Array.isArray(sec.blocks)) {
      for (let j = 0; j < sec.blocks.length; j++) {
        const block = sec.blocks[j] as Record<string, unknown>;
        if (!block.type || typeof block.type !== "string") {
          return {
            valid: false,
            error: `Section ${i}, block ${j}: missing "type"`,
          };
        }
      }
    } else if (sec.markdown && typeof sec.markdown === "string") {
      sec.blocks = [{ type: "text", content: sec.markdown }];
    } else if (sec.content && typeof sec.content === "string") {
      sec.blocks = [{ type: "text", content: sec.content }];
    } else {
      return {
        valid: false,
        error: `Section ${i}: must have "blocks" array`,
      };
    }
  }

  return { valid: true, data: obj as unknown as RetroInput };
}
