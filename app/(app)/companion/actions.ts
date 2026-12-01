"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { MODES } from "@/lib/companion";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

/** Starts a new companion conversation in the chosen mode and opens it. */
export async function createConversation(mode: string) {
  const { supabase, user } = await requireUser();
  const safeMode = MODES.some((m) => m.key === mode) ? mode : "listen";

  const { data, error } = await supabase
    .from("ic_conversations")
    .insert({ user_id: user.id, mode: safeMode })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error("Could not start a new conversation.");
  }
  redirect(`/companion/${data.id}`);
}

/** Deletes a conversation and all of its messages. RLS + explicit user_id guard. */
export async function deleteConversation(id: string) {
  const { supabase, user } = await requireUser();
  await supabase
    .from("ic_messages")
    .delete()
    .eq("conversation_id", id)
    .eq("user_id", user.id);
  await supabase
    .from("ic_conversations")
    .delete()
    .eq("id", id)
    .eq("user_id", user.id);
  revalidatePath("/companion");
  redirect("/companion");
}
