import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  renderSectionHtml,
  extractPrompts,
  validateRetroInput,
} from "@/lib/blocks";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const result = validateRetroInput(body);

    if (!result.valid) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const { data: retroInput } = result;

    const { data: session, error: sessionError } = await supabase
      .from("retro_sessions")
      .insert({
        title: retroInput.title,
        presenter_name: retroInput.presenter || "Presenter",
      })
      .select()
      .single();

    if (sessionError) {
      return NextResponse.json(
        { error: sessionError.message },
        { status: 500 }
      );
    }

    const sectionRows = retroInput.sections.map((s, i) => ({
      session_id: session.id,
      idx: i,
      title: s.title,
      html: renderSectionHtml(s),
      prompts: extractPrompts(s),
    }));

    const { error: sectionsError } = await supabase
      .from("retro_sections")
      .insert(sectionRows);

    if (sectionsError) {
      return NextResponse.json(
        { error: sectionsError.message },
        { status: 500 }
      );
    }

    const origin = request.headers.get("origin") || request.headers.get("host");
    const baseUrl = origin?.startsWith("http") ? origin : `https://${origin}`;

    return NextResponse.json({
      id: session.id,
      presenter_url: `${baseUrl}/session/${session.id}`,
      join_url: `${baseUrl}/session/${session.id}/join`,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }
}
