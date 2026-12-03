import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { buildSystemPrompt } from "@/lib/companion";
import { snippet } from "@/lib/journal";
import { learnCorrections, speechNote } from "@/lib/speech";
import { loadCorrections, recordCorrections } from "@/lib/speechStore";

const MODEL = "claude-haiku-5-5";
const MAX_MESSAGE_CHARS = 8000;
// Only the most recent turns are sent, to keep each request small.
const HISTORY_LIMIT = 60;

type HistoryRow = { role: "user" | "assistant"; content: string };

function fail(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/**
 * Companion chat turn. Stores the user's message, asks Claude for a reply using
 * this conversation's history only (journal entries are never included), stores
 * the reply and returns it. Every read/write is RLS-scoped to the signed-in user
 * and touches only ic_ tables.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail(401, "Not signed in.");

  let body: { conversationId?: unknown; message?: unknown; heard?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail(400, "Invalid request.");
  }
  const conversationId =
    typeof body.conversationId === "string" ? body.conversationId : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  // What speech-to-text originally heard, if the message was spoken.
  const heard =
    typeof body.heard === "string" ? body.heard.slice(0, MAX_MESSAGE_CHARS) : "";
  if (!conversationId || !message) return fail(400, "Message is empty.");
  if (message.length > MAX_MESSAGE_CHARS) {
    return fail(400, "That message is a little long — try splitting it up.");
  }

  const { data: conversation } = await supabase
    .from("ic_conversations")
    .select("id, mode, title")
    .eq("id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!conversation) return fail(404, "Conversation not found.");

  // Learn from any words they fixed after speaking, even if sending fails.
  if (heard) {
    await recordCorrections(supabase, user.id, learnCorrections(heard, message));
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return fail(503, "The companion isn't switched on yet.");
  }

  const [{ data: profile }, corrections] = await Promise.all([
    supabase
      .from("ic_profiles")
      .select("faith_enabled")
      .eq("id", user.id)
      .maybeSingle(),
    loadCorrections(supabase, user.id),
  ]);

  const { data: userRow, error: insertError } = await supabase
    .from("ic_messages")
    .insert({
      conversation_id: conversation.id,
      user_id: user.id,
      role: "user",
      content: message,
    })
    .select("id, role, content, created_at")
    .single();
  if (insertError || !userRow) {
    return fail(500, "Couldn't save your message. Please try again.");
  }

  // Latest turns, oldest first. The API needs the first message to be "user".
  const { data: recent } = await supabase
    .from("ic_messages")
    .select("role, content")
    .eq("conversation_id", conversation.id)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT);
  const history = ((recent ?? []) as HistoryRow[]).reverse();
  while (history.length > 0 && history[0].role !== "user") history.shift();

  // If anything goes wrong below, remove the just-saved message so a retry
  // doesn't leave a duplicate.
  const undoUserMessage = () =>
    supabase
      .from("ic_messages")
      .delete()
      .eq("id", userRow.id)
      .eq("user_id", user.id);

  let replyText = "";
  try {
    const client = new Anthropic();
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: [
        buildSystemPrompt(conversation.mode, Boolean(profile?.faith_enabled)),
        speechNote(corrections),
      ]
        .filter(Boolean)
        .join("\n\n"),
      messages: history.map((m) => ({ role: m.role, content: m.content })),
      output_config: { effort: "low" },
    });

    if (response.stop_reason === "refusal") {
      await undoUserMessage();
      return fail(
        422,
        "I wasn't able to respond to that one. Could you try saying it a different way?",
      );
    }

    replyText = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("")
      .trim();
  } catch (error) {
    await undoUserMessage();
    if (error instanceof Anthropic.RateLimitError) {
      return fail(429, "The companion is busy right now. Try again in a moment.");
    }
    if (error instanceof Anthropic.APIError) {
      console.error("Companion API error", error.status);
    } else {
      console.error("Companion error");
    }
    return fail(502, "The companion couldn't reply just now. Please try again.");
  }

  if (!replyText) {
    await undoUserMessage();
    return fail(502, "The companion couldn't reply just now. Please try again.");
  }

  const { data: assistantRow, error: replyError } = await supabase
    .from("ic_messages")
    .insert({
      conversation_id: conversation.id,
      user_id: user.id,
      role: "assistant",
      content: replyText,
    })
    .select("id, role, content, created_at")
    .single();
  if (replyError || !assistantRow) {
    return fail(500, "Couldn't save the reply. Please try again.");
  }

  await supabase
    .from("ic_conversations")
    .update({
      updated_at: new Date().toISOString(),
      ...(conversation.title ? {} : { title: snippet(message, 60) }),
    })
    .eq("id", conversation.id)
    .eq("user_id", user.id);

  return NextResponse.json({ userMessage: userRow, reply: assistantRow });
}
