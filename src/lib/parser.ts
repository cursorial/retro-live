import type { Prompt } from "./types";

interface ParsedSection {
  title: string;
  html: string;
  prompts: Prompt[];
}

function stripHTML(html: string): string {
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"');
}

export function parseRetroHTML(html: string): ParsedSection[] {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (!bodyMatch) return [];
  const body = bodyMatch[1];

  const containerMatch = body.match(
    /<div class="container">([\s\S]*)<\/div>\s*$/i
  );
  const content = containerMatch ? containerMatch[1] : body;

  const h2Regex = /<h2[^>]*>([\s\S]*?)<\/h2>/gi;
  const h2Matches: {
    title: string;
    index: number;
    fullMatch: string;
    endIndex: number;
  }[] = [];
  let match;
  while ((match = h2Regex.exec(content)) !== null) {
    h2Matches.push({
      title: stripHTML(match[1]).trim(),
      index: match.index,
      fullMatch: match[0],
      endIndex: match.index + match[0].length,
    });
  }

  const sections: ParsedSection[] = [];

  const headerEnd = h2Matches.length > 0 ? h2Matches[0].index : content.length;
  const headerContent = content.substring(0, headerEnd).trim();
  if (headerContent) {
    sections.push({
      title: "Introduction",
      html: headerContent,
      prompts: [],
    });
  }

  for (let i = 0; i < h2Matches.length; i++) {
    const start = h2Matches[i].endIndex;
    const end =
      i + 1 < h2Matches.length ? h2Matches[i + 1].index : content.length;
    const sectionHTML = content.substring(start, end).trim();

    const prompts: Prompt[] = [];
    const promptRegex =
      /<div class="discussion-card">([\s\S]*?)<\/div>\s*<\/div>/gi;
    let pm;
    while ((pm = promptRegex.exec(sectionHTML)) !== null) {
      const questionMatch = pm[1].match(
        /<div class="question">([\s\S]*?)<\/div>/i
      );
      const contextMatch = pm[1].match(
        /<div class="context">([\s\S]*?)<\/div>/i
      );
      if (questionMatch) {
        prompts.push({
          question: stripHTML(questionMatch[1]).trim(),
          context: contextMatch ? stripHTML(contextMatch[1]).trim() : "",
        });
      }
    }

    sections.push({
      title: h2Matches[i].title,
      html: h2Matches[i].fullMatch + sectionHTML,
      prompts,
    });
  }

  return sections;
}
