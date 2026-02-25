import { supabase } from "@/lib/supabase";
import { notFound } from "next/navigation";
import PresenterView from "@/components/PresenterView";

export const dynamic = "force-dynamic";

export default async function PresenterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const { data: session } = await supabase
    .from("retro_sessions")
    .select("*")
    .eq("id", id)
    .single();

  if (!session) notFound();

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

  return (
    <PresenterView
      session={session}
      initialSections={sections ?? []}
      initialComments={comments ?? []}
      initialResponses={responses ?? []}
    />
  );
}
