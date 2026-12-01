"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteConversation } from "@/app/(app)/companion/actions";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  created_at: string;
};

export function Chat({
  conversationId,
  modeLabel,
  modeBlurb,
  initialMessages,
}: {
  conversationId: string;
  modeLabel: string;
  modeBlurb: string;
  initialMessages: ChatMessage[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, startDelete] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, pending]);

  async function send() {
    const text = draft.trim();
    if (!text || pending) return;
    setError(null);
    setPending(text);
    setDraft("");

    try {
      const res = await fetch("/api/companion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversationId, message: text }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setDraft(text); // give their words back so nothing is lost
        return;
      }
      setMessages((prev) => [...prev, data.userMessage, data.reply]);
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
        <button
          type="button"
          onClick={onDelete}
          disabled={isDeleting}
          className="shrink-0 rounded-xl px-3 py-1.5 text-sm text-ink-soft transition hover:bg-surface-2 hover:text-clay disabled:opacity-50"
        >
          {isDeleting ? "Deleting…" : "Delete"}
        </button>
      </div>

      <div className="space-y-3" aria-live="polite">
        {messages.length === 0 && !pending ? (
          <div className="rounded-3xl border border-dashed border-line p-8 text-center text-sm text-ink-soft">
            Start wherever you are. A few words is plenty.
          </div>
        ) : null}

        {messages.map((m) => (
          <Bubble key={m.id} role={m.role} content={m.content} />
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

      {error ? (
        <p className="rounded-xl bg-clay/10 px-3 py-2 text-sm text-clay">
          {error}
        </p>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="sticky bottom-16 flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-sm md:bottom-4"
      >
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          rows={2}
          maxLength={8000}
          placeholder="Share what's on your mind…"
          aria-label="Your message"
          className="max-h-48 min-h-[2.75rem] flex-1 resize-y bg-transparent px-2 py-1.5 text-ink outline-none placeholder:text-ink-soft/70"
        />
        <button
          type="submit"
          disabled={!draft.trim() || pending !== null}
          className="rounded-xl bg-clay px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50 ease-gentle"
        >
          Send
        </button>
      </form>
    </div>
  );
}

function Bubble({
  role,
  content,
}: {
  role: "user" | "assistant";
  content: string;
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
      </div>
    </div>
  );
}
