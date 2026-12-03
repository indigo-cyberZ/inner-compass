import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { modeMeta } from "@/lib/companion";
import { loadCorrections } from "@/lib/speechStore";
import { Chat, type ChatMessage } from "@/components/companion/Chat";

export const dynamic = "force-dynamic";

export default async function ConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  // RLS guarantees a user can only fetch their own conversation and messages.
  const { data: conversation } = await supabase
    .from("ic_conversations")
    .select("id, title, mode")
    .eq("id", id)
    .maybeSingle();

  if (!conversation) {
    notFound();
  }

  const { data: messages } = await supabase
    .from("ic_messages")
    .select("id, role, content, created_at")
    .eq("conversation_id", id)
    .order("created_at", { ascending: true });

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const corrections = user ? await loadCorrections(supabase, user.id) : [];

  const mode = modeMeta(conversation.mode);

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/companion"
        className="inline-flex items-center gap-1 text-sm text-dusk hover:underline"
      >
        ← All conversations
      </Link>
      <div className="mt-4">
        <Chat
          conversationId={conversation.id}
          modeLabel={`${mode.emoji} ${mode.label}`}
          modeBlurb={mode.blurb}
          initialMessages={(messages ?? []) as ChatMessage[]}
          corrections={corrections}
        />
      </div>
    </div>
  );
}
