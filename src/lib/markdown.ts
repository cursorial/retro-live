import { marked } from "marked";

marked.setOptions({
  breaks: true,
  gfm: true,
});

export function markdownToHtml(md: string): string {
  return marked.parse(md, { async: false }) as string;
}

export interface RetroInput {
  title: string;
  presenter?: string;
  sections: {
    title: string;
    markdown: string;
    prompts?: { question: string; context: string }[];
  }[];
}

export const RETRO_JSON_SCHEMA = `{
  "title": "string — the retro session title",
  "presenter": "string (optional) — presenter name",
  "sections": [
    {
      "title": "string — section heading",
      "markdown": "string — rich markdown content for this section",
      "prompts": [
        {
          "question": "string — a discussion question for participants",
          "context": "string — brief context or guidance"
        }
      ]
    }
  ]
}`;

export function buildPromptTemplate(topic: string): string {
  return `Create a retrospective session about: ${topic || "[YOUR TOPIC]"}

Output ONLY a valid JSON object (no markdown fences, no explanation) matching this schema:

${RETRO_JSON_SCHEMA}

Requirements:
- 5-7 sections total
- Start with an intro/overview section (no prompts)
- Include sections like "What Went Well", "What Could Improve", "Key Metrics", "Action Items", "Closing"
- End with a closing section (no prompts)
- Each middle section should have 2-3 discussion prompts
- Use rich markdown in the "markdown" field: headings (##, ###), **bold**, bullet lists, > blockquotes, numbered lists
- Include specific, actionable content — not filler
- Make discussion prompts thought-provoking with helpful context`;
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
    return {
      valid: false,
      error: '"sections" must be a non-empty array',
    };
  }

  for (let i = 0; i < obj.sections.length; i++) {
    const sec = obj.sections[i] as Record<string, unknown>;
    if (!sec.title || typeof sec.title !== "string") {
      return {
        valid: false,
        error: `Section ${i}: missing or invalid "title"`,
      };
    }
    if (!sec.markdown || typeof sec.markdown !== "string") {
      if (sec.content && typeof sec.content === "string") {
        sec.markdown = sec.content as string;
      } else {
        return {
          valid: false,
          error: `Section ${i}: missing or invalid "markdown"`,
        };
      }
    }
    if (sec.prompts && !Array.isArray(sec.prompts)) {
      return {
        valid: false,
        error: `Section ${i}: "prompts" must be an array`,
      };
    }
  }

  return { valid: true, data: obj as unknown as RetroInput };
}
