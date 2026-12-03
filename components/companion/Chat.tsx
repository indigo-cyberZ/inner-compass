"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteConversation } from "@/app/(app)/companion/actions";
import { applyCorrections, type SpeechCorrection } from "@/lib/speech";
import { joinText, useReadAloud, useSpeechToText } from "./useVoice";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

const AUTO_READ_KEY = "ic-auto-read";

export function Chat({
  conversationId,
  modeLabel,
  modeBlurb,
  initialMessages,
  corrections,
}: {
  conversationId: string;
  modeLabel: string;
  modeBlurb: string;
  initialMessages: ChatMessage[];
  corrections: SpeechCorrection[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [draft, setDraft] = useState("");
  // Exactly what speech-to-text heard, before any fixes. Sent with the message
  // so the app can learn from words the person corrected.
  const [heard, setHeard] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoRead, setAutoRead] = useState(false);
  const [isDeleting, startDelete] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  const voice = useSpeechToText((text) => {
    setHeard((h) => joinText(h, text));
    setDraft((d) => joinText(d, applyCorrections(text, corrections)));
  });
  const reader = useReadAloud();

  useEffect(() => {
    try {
      setAutoRead(localStorage.getItem(AUTO_READ_KEY) === "1");
    } catch {
      // Storage unavailable — default stays off.
    }
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending, voice.interim]);

  function toggleAutoRead() {
    const next = !autoRead;
    setAutoRead(next);
    if (!next) reader.stop();
    try {
      localStorage.setItem(AUTO_READ_KEY, next ? "1" : "0");
    } catch {
      // Not saved; still works for this visit.
    }
  }

  function onDraftChange(value: string) {
    setDraft(value);
    if (!value.trim()) setHeard("");
  }

  async function send() {
    const text = draft.trim();
    if (!text || pending) return;
    if (voice.listening) voice.stop();
    setError(null);
    setPending(text);
    setDraft("");
    const spoken = heard;
    // Learn from this attempt once only, even if they need to retry.
    setHeard("");

    try {
      const res = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversationId,
          message: text,
          ...(spoken ? { heard: spoken } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setDraft(text); // give their words back so nothing is lost
        return;
      }
      setMessages((prev) => [...prev, data.userMessage, data.reply]);
      if (autoRead && reader.supported) {
        reader.speak(data.reply.id, data.reply.content);
      }
    } catch {
      setError("Couldn't reach the companion. Check your connection.");
      setDraft(text);
    } finally {
      setPending(null);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  function onDelete() {
    if (!window.confirm("Delete this conversation? This can't be undone.")) {
      return;
    }
    startDelete(() => deleteConversation(conversationId));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">{modeLabel}</h1>
          <p className="mt-0.5 text-sm text-ink-soft">{modeBlurb}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {reader.supported ? (
            <button
              type="button"
              onClick={toggleAutoRead}
              aria-pressed={autoRead}
              className={`rounded-xl px-3 py-1.5 text-sm transition hover:bg-surface-2 ${
                autoRead ? "text-clay" : "text-ink-soft"
              }`}
            >
              {autoRead ? "🔊 Reading aloud" : "🔈 Read aloud"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onDelete}
            disabled={isDeleting}
            className="rounded-xl px-3 py-1.5 text-sm text-ink-soft transition hover:bg-surface-2 hover:text-clay disabled:opacity-50"
          >
            {isDeleting ? "Deleting…" : "Delete"}
          </button>
        </div>
      </div>

      <div className="space-y-3" aria-live="polite">
        {messages.length === 0 && !pending ? (
          <div className="rounded-3xl border border-dashed border-line p-8 text-center text-sm text-ink-soft">
            Start wherever you are. A few words is plenty — type, or tap 🎤 to
            speak.
          </div>
        ) : null}

        {messages.map((m) => (
          <Bubble
            key={m.id}
            role={m.role}
            content={m.content}
            speaking={reader.speakingKey === m.id}
            onSpeak={
              m.role === "assistant" && reader.supported
                ? () =>
                    reader.speakingKey === m.id
                      ? reader.stop()
                      : reader.speak(m.id, m.content)
                : undefined
            }
          />
        ))}

        {pending ? (
          <>
            <Bubble role="user" content={pending} />
            <div className="flex">
              <div className="rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3 text-sm text-ink-soft">
                <span className="animate-pulse">Thinking it over…</span>
              </div>
            </div>
          </>
        ) : null}
        <div ref={endRef} />
      </div>

      {error || voice.error ? (
        <p className="rounded-xl bg-clay/10 px-3 py-2 text-sm text-clay">
          {error ?? voice.error}
        </p>
      ) : null}

      <div className="sticky bottom-16 space-y-1.5 md:bottom-4">
        {voice.listening ? (
          <p className="rounded-xl bg-surface px-3 py-2 text-sm text-ink-soft shadow-sm">
            <span className="font-semibold text-clay">Listening…</span>{" "}
            {voice.interim || "take your time. Tap ■ when you're done."}
          </p>
        ) : heard ? (
          <p className="px-1 text-xs text-ink-soft">
            Fix any words it got wrong before sending — I&apos;ll remember for
            next time.
          </p>
        ) : null}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm"
        >
          <textarea
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={8000}
            placeholder="Share what's on your mind…"
            aria-label="Your message"
            className="max-h-48 min-h-[2.75rem] flex-1 resize-y bg-transparent px-2 py-1.5 text-ink outline-none placeholder:text-ink-soft/70"
          />
          {voice.supported ? (
            <button
              type="button"
              onClick={voice.listening ? voice.stop : voice.start}
              disabled={pending !== null}
              aria-label={voice.listening ? "Stop listening" : "Speak your message"}
              aria-pressed={voice.listening}
              className={`rounded-xl px-3 py-2.5 text-sm font-semibold shadow-sm transition disabled:opacity-50 ease-gentle ${
                voice.listening
                  ? "bg-clay text-white"
                  : "border border-line bg-surface-2 text-ink hover:border-clay-soft"
              }`}
            >
              {voice.listening ? "■" : "🎤"}
            </button>
          ) : null}
          <button
            type="submit"
            disabled={!draft.trim() || pending !== null}
            className="rounded-xl bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50 ease-gentle"
          >
            Send
          </button>
        </form>

        {voice.supported && corrections.length === 0 ? (
          <p className="px-1 text-xs text-ink-soft">
            Speaking?{" "}
            <Link href="/companion/voice" className="text-dusk underline">
              Teach it how you speak
            </Link>{" "}
            so it understands you better.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Bubble({
  role,
  content,
  speaking,
  onSpeak,
}: {
  role: "user" | "assistant";
  content: string;
  speaking?: boolean;
  onSpeak?: () => void;
}) {
  const mine = role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : ""}`}>
      <div
        className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-3 text-sm leading-relaxed ${
          mine
            ? "rounded-br-md bg-clay/15 text-ink"
            : "rounded-bl-md bg-surface-2 text-ink"
        }`}
      >
        {content}
        {onSpeak ? (
          <button
            type="button"
            onClick={onSpeak}
            aria-label={speaking ? "Stop reading aloud" : "Read this aloud"}
            className="mt-2 block text-xs font-medium text-dusk hover:underline"
          >
            {speaking ? "■ Stop" : "🔊 Listen"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
