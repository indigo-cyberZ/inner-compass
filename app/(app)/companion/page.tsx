import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { MODES, modeMeta } from "@/lib/companion";
import { createConversation } from "./actions";

export const dynamic = "force-dynamic";

type ConversationRow = {
  id: string;
  title: string | null;
  mode: string;
  updated_at: string;
};

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default async function CompanionPage() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ic_conversations")
    .select("id, title, mode, updated_at")
    .order("updated_at", { ascending: false })
    .limit(100);
  const conversations = (data ?? []) as ConversationRow[];

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-ink">Companion</h1>
        <p className="mt-1 text-sm text-ink-soft">
          A gentle space to think out loud. Your companion is an AI, not a
          therapist, and it doesn&apos;t read your journal.
        </p>
        <Link
          href="/companion/voice"
          className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-sm font-medium text-ink shadow-sm transition hover:border-clay-soft"
        >
          🎤 How I speak
          <span className="font-normal text-ink-soft">
            — teach it your voice
          </span>
        </Link>
      </div>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-dusk">
          What would help right now?
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {MODES.map((m) => (
            <li key={m.key}>
              <form action={createConversation.bind(null, m.key)}>
                <button
                  type="submit"
                  className="flex w-full items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-left shadow-sm transition hover:border-clay-soft ease-gentle"
                >
                  <span aria-hidden className="text-2xl">
                    {m.emoji}
                  </span>
                  <span>
                    <span className="block font-semibold text-ink">
                      {m.label}
                    </span>
                    <span className="mt-0.5 block text-sm text-ink-soft">
                      {m.blurb}
                    </span>
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold text-dusk">
          Past conversations
        </h2>
        {error ? (
          <p className="rounded-xl bg-clay/10 px-3 py-2 text-sm text-clay">
            Couldn&apos;t load conversations right now. Please try again.
          </p>
        ) : conversations.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-line p-8 text-center text-sm text-ink-soft">
            No conversations yet. Pick whatever fits above — you can always
            stop whenever you like.
          </div>
        ) : (
          <ul className="space-y-3">
            {conversations.map((c) => {
              const mm = modeMeta(c.mode);
              return (
                <li key={c.id}>
                  <Link
                    href={`/companion/${c.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4 shadow-sm transition hover:border-clay-soft"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-ink">
                        {c.title || "New conversation"}
                      </span>
                      <span className="mt-0.5 block text-sm text-ink-soft">
                        {mm.emoji} {mm.label}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-soft">
                      {formatWhen(c.updated_at)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
