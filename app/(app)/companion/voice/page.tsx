import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadCorrections } from "@/lib/speechStore";
import { VoiceSetup } from "@/components/companion/VoiceSetup";

export const dynamic = "force-dynamic";

export default async function VoicePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const corrections = user ? await loadCorrections(supabase, user.id) : [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link
        href="/companion"
        className="inline-flex items-center gap-1 text-sm text-dusk hover:underline"
      >
        ← Companion
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-ink">How I speak</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Say a few short phrases out loud. When the app hears something
          different from what you said, it remembers — so next time it can fix
          those words for you, and your companion knows what you mean. There&apos;s
          no wrong way to do this, and you can stop any time.
        </p>
      </div>
      <VoiceSetup corrections={corrections} />
      <p className="text-xs text-ink-soft">
        Your list is private to your account. Speech-to-text is done by your
        browser: on Chrome and Android the audio goes to Google, on iPhone to
        Apple. Your companion sees the list below so it can understand you
        better.
      </p>
    </div>
  );
}
