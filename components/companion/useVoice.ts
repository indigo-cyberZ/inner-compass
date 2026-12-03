"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/*
 * Browser speech: speech-to-text (SpeechRecognition) and read-aloud
 * (speechSynthesis). Both are built into the browser and free. Note: on
 * Chrome/Android the browser sends audio to Google to transcribe; on
 * iPhone/Safari it goes to Apple.
 */

type RecognitionResult = { isFinal: boolean; 0: { transcript: string } };
type RecognitionEvent = {
  resultIndex: number;
  results: { length: number; [i: number]: RecognitionResult };
};
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const ERROR_TEXT: Record<string, string> = {
  "not-allowed":
    "Microphone access is off. Allow the microphone for this site in your browser settings, then try again.",
  "service-not-allowed":
    "Microphone access is off. Allow the microphone for this site in your browser settings, then try again.",
  "no-speech": "I didn't catch anything. Tap the mic and try again whenever you're ready.",
  "audio-capture": "No microphone was found.",
  network: "Speech-to-text needs an internet connection. Please try again.",
};

/** Speech-to-text. `onFinal` receives each finished chunk of speech. */
export function useSpeechToText(onFinal: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recognition | null>(null);
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  useEffect(() => {
    setSupported(getRecognitionCtor() !== null);
    return () => recRef.current?.abort();
  }, []);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor || recRef.current) return;
    setError(null);
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    // Keep listening through pauses — people shouldn't be rushed.
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        const text = r[0].transcript.trim();
        if (!text) continue;
        if (r.isFinal) onFinalRef.current(text);
        else live += (live ? " " : "") + text;
      }
      setInterim(live);
    };
    rec.onerror = (e) => {
      if (e.error === "aborted") return;
      setError(ERROR_TEXT[e.error] ?? "Speech-to-text stopped. Please try again.");
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
      setInterim("");
    };
    recRef.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      recRef.current = null;
      setError("Couldn't start the microphone. Please try again.");
    }
  }, []);

  return { supported, listening, interim, error, start, stop };
}

/** Read text aloud with the device's built-in voice. */
export function useReadAloud() {
  const [supported, setSupported] = useState(false);
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);

  useEffect(() => {
    setSupported(typeof window !== "undefined" && "speechSynthesis" in window);
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stop = useCallback(() => {
    window.speechSynthesis?.cancel();
    setSpeakingKey(null);
  }, []);

  const speak = useCallback((key: string, text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.95;
    u.onend = () => setSpeakingKey((k) => (k === key ? null : k));
    u.onerror = () => setSpeakingKey((k) => (k === key ? null : k));
    setSpeakingKey(key);
    window.speechSynthesis.speak(u);
  }, []);

  return { supported, speakingKey, speak, stop };
}

/** Join two pieces of text with a single space. */
export function joinText(a: string, b: string): string {
  if (!a.trim()) return b;
  if (!b.trim()) return a;
  return `${a.replace(/\s+$/, "")} ${b.replace(/^\s+/, "")}`;
}
