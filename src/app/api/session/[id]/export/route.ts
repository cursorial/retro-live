import { supabase } from "@/lib/supabase";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const { data: session } = await supabase
    .from("retro_sessions")
    .select("*")
    .eq("id", id)
    .single();

  if (!session) {
    return NextResponse.json({ error: "Session not found" }, { status: 404 });
  }

  const { data: sections } = await supabase
    .from("retro_sections")
    .select("*")
    .eq("session_id", id)
    .order("idx");

  const { data: comments } = await supabase
    .from("retro_comments")
    .select("*")
    .eq("session_id", id)
    .order("created_at");

  const { data: responses } = await supabase
    .from("retro_responses")
    .select("*")
    .eq("session_id", id)
    .order("created_at");

  let md = `# ${session.title}\n## Session Notes\n\n`;
  md += `*Exported ${new Date().toISOString().split("T")[0]}*\n\n---\n\n`;

  for (const sec of sections ?? []) {
    md += `## ${sec.title}\n\n`;

    const sectionComments = (comments ?? []).filter(
      (c) => c.section_index === sec.idx
    );
    if (sectionComments.length > 0) {
      md += `### Highlights & Comments\n\n`;
      for (const c of sectionComments) {
        if (c.highlighted_text) {
          md += `> "${c.highlighted_text}"\n`;
        }
        md += `- **${c.author}**: ${c.text}\n`;
      }
      md += `\n`;
    }

    const sectionResponses = (responses ?? []).filter(
      (r) => r.section_index === sec.idx
    );
    if (sectionResponses.length > 0) {
      const byPrompt: Record<number, typeof sectionResponses> = {};
      for (const r of sectionResponses) {
        if (!byPrompt[r.prompt_index]) byPrompt[r.prompt_index] = [];
        byPrompt[r.prompt_index].push(r);
      }
      for (const [pi, resps] of Object.entries(byPrompt)) {
        const prompt = sec.prompts?.[parseInt(pi)];
        md += `### Discussion${prompt ? ": " + prompt.question : ""}\n\n`;
        for (const r of resps) {
          md += `- **${r.author}**: ${r.text}\n`;
        }
        md += `\n`;
      }
    }

    md += `---\n\n`;
  }

  return new NextResponse(md, {
    headers: {
      "Content-Type": "text/markdown",
      "Content-Disposition": `attachment; filename="${session.title.replace(/[^a-zA-Z0-9]/g, "-")}-session.md"`,
    },
  });
}
