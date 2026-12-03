import type { createClient } from "@/lib/supabase/server";
import { normalise, type SpeechCorrection } from "@/lib/speech";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const MAX_STORED = 500;

/** The person's own corrections, most-confirmed first. RLS-scoped. */
export async function loadCorrections(
  supabase: Supabase,
  userId: string,
): Promise<SpeechCorrection[]> {
  const { data } = await supabase
    .from("ic_speech_corrections")
    .select("heard, meant, times")
    .eq("user_id", userId)
    .order("times", { ascending: false })
    .limit(MAX_STORED);
  return (data ?? []) as SpeechCorrection[];
}

/**
 * Save fixes, adding `weight` to any already known. Setup fixes use weight 2
 * (the person told us directly), so they're applied automatically right away.
 * Never throws — learning is best-effort and must not block a conversation.
 */
export async function recordCorrections(
  supabase: Supabase,
  userId: string,
  pairs: { heard: string; meant: string }[],
  weight = 1,
): Promise<void> {
  const clean = pairs
    .map((p) => ({ heard: normalise(p.heard), meant: p.meant.trim() }))
    .filter(
      (p) =>
        p.heard &&
        p.meant &&
        p.heard.length <= 200 &&
        p.meant.length <= 200 &&
        p.heard !== normalise(p.meant),
    )
    .slice(0, 20);
  if (clean.length === 0) return;

  try {
    const { data: existing } = await supabase
      .from("ic_speech_corrections")
      .select("heard, meant, times")
      .eq("user_id", userId)
      .in(
        "heard",
        clean.map((p) => p.heard),
      );
    const known = new Map(
      ((existing ?? []) as SpeechCorrection[]).map((c) => [c.heard, c]),
    );

    const rows = clean.map((p) => {
      const prev = known.get(p.heard);
      // Same fix again → more confident. A different fix replaces the old one.
      const times =
        prev && normalise(prev.meant) === normalise(p.meant)
          ? prev.times + weight
          : weight;
      return { user_id: userId, heard: p.heard, meant: p.meant, times };
    });

    await supabase
      .from("ic_speech_corrections")
      .upsert(rows, { onConflict: "user_id,heard" });
  } catch {
    // Best-effort only.
  }
}
