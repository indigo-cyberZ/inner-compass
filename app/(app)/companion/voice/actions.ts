"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { normalise } from "@/lib/speech";
import { recordCorrections } from "@/lib/speechStore";

async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");
  return { supabase, user };
}

/**
 * Save fixes from voice setup. The person told us exactly what they meant,
 * so these count double and are applied automatically straight away.
 */
export async function saveSetupCorrections(
  pairs: { heard: string; meant: string }[],
): Promise<void> {
  if (!Array.isArray(pairs)) return;
  const clean = pairs
    .filter(
      (p) =>
        p &&
        typeof p.heard === "string" &&
        typeof p.meant === "string" &&
        p.heard.length <= 200 &&
        p.meant.length <= 200,
    )
    .slice(0, 20);
  if (clean.length === 0) return;
  const { supabase, user } = await requireUser();
  await recordCorrections(supabase, user.id, clean, 2);
  revalidatePath("/companion/voice");
}

export async function deleteCorrection(heard: string): Promise<void> {
  if (typeof heard !== "string") return;
  const { supabase, user } = await requireUser();
  await supabase
    .from("ic_speech_corrections")
    .delete()
    .eq("user_id", user.id)
    .eq("heard", normalise(heard));
  revalidatePath("/companion/voice");
}

export async function clearCorrections(): Promise<void> {
  const { supabase, user } = await requireUser();
  await supabase.from("ic_speech_corrections").delete().eq("user_id", user.id);
  revalidatePath("/companion/voice");
}
