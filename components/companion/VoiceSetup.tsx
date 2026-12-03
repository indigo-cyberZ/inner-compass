"use client";

import { useState, useTransition } from "react";
import {
  clearCorrections,
  deleteCorrection,
  saveSetupCorrections,
} from "@/app/(app)/companion/voice/actions";
import {
  AUTO_APPLY_AFTER,
  learnCorrections,
  normalise,
  type SpeechCorrection,
} from "@/lib/speech";
import { joinText, useSpeechToText } from "./useVoice";

const PHRASES = [
  "I'm feeling okay today.",
  "I had a really hard day.",
  "I feel anxious and tired.",
  "Can you help me calm down?",
  "I want to talk about my family.",
  "I'm not sure what I'm feeling.",
  "Thank you, that helps.",
];

type Result = "match" | "learned" | "hard" | null;

export function VoiceSetup({
  corrections,
}: {
  corrections: SpeechCorrection[];
}) {
  // PHRASES.length means the "say it your own way" step.
  const [step, setStep] = useState(0);
  const [heard, setHeard] = useState("");
  const [meant, setMeant] = useState("");
  const [result, setResult] = useState<Result>(null);
  const [saving, startSave] = useTransition();
  const [savedOwn, setSavedOwn] = useState(false);

  const voice = useSpeechToText((text) => setHeard((h) => joinText(h, text)));
  const onOwnStep = step >= PHRASES.length;
  const phrase = PHRASES[step];

  function reset() {
    setHeard("");
    setMeant("");
    setResult(null);
    setSavedOwn(false);
  }

  function next() {
    reset();
    setStep((s) => Math.min(s + 1, PHRASES.length));
  }

  function startListening() {
    reset();
    voice.start();
  }

  function check() {
    if (!heard.trim()) return;
    if (normalise(heard) === normalise(phrase)) {
      setResult("match");
      return;
    }
    const pairs = learnCorrections(heard, phrase);
    if (pairs.length === 0) {
      setResult("hard");
      return;
    }
    setResult("learned");
    startSave(() => saveSetupCorrections(pairs));
  }

  function saveOwn() {
    const pairs = learnCorrections(heard, meant);
    if (pairs.length === 0) {
      setSavedOwn(true);
      return;
    }
    startSave(async () => {
      await saveSetupCorrections(pairs);
      setSavedOwn(true);
    });
  }

  if (!voice.supported) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-soft shadow-sm">
        This browser doesn&apos;t offer speech-to-text. Try Chrome, Edge or
        Safari (on iPhone, Safari works best).
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-sm">
        <p className="text-xs font-semibold text-dusk">
          {onOwnStep
            ? "Last step — say it your own way"
            : `Phrase ${step + 1} of ${PHRASES.length}`}
        </p>

        {onOwnStep ? (
          <p className="text-sm text-ink-soft">
            Say anything you might want to tell your companion — names, places,
            words you use a lot. Then type what you actually said, and the app
            will learn the difference.
          </p>
        ) : (
          <p className="text-xl font-semibold text-ink">“{phrase}”</p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={voice.listening ? voice.stop : startListening}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold shadow-sm transition ease-gentle ${
              voice.listening
                ? "bg-clay text-white"
                : "border border-line bg-surface-2 text-ink hover:border-clay-soft"
            }`}
          >
            {voice.listening
              ? "■ I'm done"
              : heard
                ? "🎤 Try again"
                : "🎤 Say it"}
          </button>
          {!onOwnStep ? (
            <button
              type="button"
              onClick={next}
              className="rounded-xl px-3 py-2 text-sm text-ink-soft hover:bg-surface-2"
            >
              Skip
            </button>
          ) : null}
        </div>

        {voice.listening ? (
          <p className="text-sm text-ink-soft">
            <span className="font-semibold text-clay">Listening…</span>{" "}
            {joinText(heard, voice.interim) || "take your time."}
          </p>
        ) : null}

        {voice.error ? (
          <p className="rounded-xl bg-clay/10 px-3 py-2 text-sm text-clay">
            {voice.error}
          </p>
        ) : null}

        {!voice.listening && heard && !onOwnStep ? (
          <div className="space-y-3">
            <p className="text-sm text-ink">
              <span className="text-ink-soft">It heard:</span> “{heard}”
            </p>
            {result === null ? (
              <button
                type="button"
                onClick={check}
                className="rounded-xl bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-sm"
              >
                Check it
              </button>
            ) : (
              <>
                <p className="text-sm text-ink-soft">
                  {result === "match"
                    ? "✓ It heard you exactly."
                    : result === "learned"
                      ? saving
                        ? "Remembering the difference…"
                        : "✓ Got it — I'll remember what you meant."
                      : "That one was tricky for it to hear. That's okay — your companion will still do its best to understand you."}
                </p>
                <button
                  type="button"
                  onClick={next}
                  disabled={saving}
                  className="rounded-xl bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
                >
                  Next
                </button>
              </>
            )}
          </div>
        ) : null}

        {!voice.listening && heard && onOwnStep ? (
          <div className="space-y-3">
            <p className="text-sm text-ink">
              <span className="text-ink-soft">It heard:</span> “{heard}”
            </p>
            <label className="block text-sm text-ink-soft">
              What did you actually say?
              <textarea
                value={meant}
                onChange={(e) => {
                  setMeant(e.target.value);
                  setSavedOwn(false);
                }}
                rows={2}
                maxLength={500}
                className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-ink outline-none focus:border-clay-soft"
              />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={saveOwn}
                disabled={!meant.trim() || saving}
                className="rounded-xl bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-sm disabled:opacity-50"
              >
                {saving ? "Saving…" : "Save"}
              </button>
              {savedOwn ? (
                <span className="text-sm text-ink-soft">
                  ✓ Saved. Say another one any time.
                </span>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-dusk">
            Words it has learned
          </h2>
          {corrections.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Clear everything it has learned?")) {
                  startSave(() => clearCorrections());
                }
              }}
              className="text-xs text-ink-soft hover:text-clay"
            >
              Clear all
            </button>
          ) : null}
        </div>
        {corrections.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line p-5 text-center text-sm text-ink-soft">
            Nothing yet. As you speak and fix words, they&apos;ll show up here.
          </p>
        ) : (
          <ul className="space-y-2">
            {corrections.map((c) => (
              <li
                key={c.heard}
                className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm"
              >
                <span className="min-w-0 text-ink">
                  <span className="text-ink-soft">“{c.heard}”</span> → “
                  {c.meant}”
                  {c.times < AUTO_APPLY_AFTER ? (
                    <span className="ml-2 text-xs text-ink-soft">
                      (learning)
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  onClick={() => startSave(() => deleteCorrection(c.heard))}
                  aria-label={`Forget "${c.heard}"`}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs text-ink-soft hover:bg-surface-2 hover:text-clay"
                >
                  Forget
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
