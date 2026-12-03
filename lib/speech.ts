/**
 * Personal speech corrections. Pure helpers shared by the browser and server.
 *
 * Speech-to-text can't be retrained per person, so instead we learn from the
 * fixes someone makes: "it heard X, I meant Y". Repeated fixes are applied
 * automatically, and the list is shared with the companion as context.
 */

export type SpeechCorrection = { heard: string; meant: string; times: number };

/** A fix is applied automatically once it has been confirmed this many times. */
export const AUTO_APPLY_AFTER = 2;
/** Longest phrase (in words) we learn as one fix. */
const MAX_PHRASE_WORDS = 4;

/** Lower-case and strip punctuation so "Anxious," and "anxious" match. */
export function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function words(text: string): string[] {
  const n = normalise(text);
  return n ? n.split(" ") : [];
}

/**
 * Compare what speech-to-text heard with what the person finally sent and
 * return the replaced phrases. Pure additions or deletions are ignored — only
 * "this was heard where that was meant" counts as a mishearing.
 */
export function learnCorrections(
  heard: string,
  meant: string,
): { heard: string; meant: string }[] {
  const a = words(heard);
  const b = words(meant);
  if (a.length === 0 || b.length === 0) return [];

  // Longest-common-subsequence table over words.
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] =
        a[i] === b[j]
          ? lcs[i + 1][j + 1] + 1
          : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }

  const out: { heard: string; meant: string }[] = [];
  let i = 0;
  let j = 0;
  let gapA: string[] = [];
  let gapB: string[] = [];
  const flush = () => {
    if (
      gapA.length > 0 &&
      gapB.length > 0 &&
      gapA.length <= MAX_PHRASE_WORDS &&
      gapB.length <= MAX_PHRASE_WORDS
    ) {
      const h = gapA.join(" ");
      const m = gapB.join(" ");
      if (h !== m && !out.some((c) => c.heard === h)) {
        out.push({ heard: h, meant: m });
      }
    }
    gapA = [];
    gapB = [];
  };

  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      flush();
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      gapA.push(a[i++]);
    } else {
      gapB.push(b[j++]);
    }
  }
  gapA.push(...a.slice(i));
  gapB.push(...b.slice(j));
  flush();
  return out;
}

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replace known mishearings in freshly transcribed text. Only fixes confirmed
 * at least AUTO_APPLY_AFTER times are used, longest phrases first.
 */
export function applyCorrections(
  text: string,
  corrections: SpeechCorrection[],
): string {
  const usable = corrections
    .filter((c) => c.times >= AUTO_APPLY_AFTER && c.heard && c.meant)
    .sort((x, y) => y.heard.length - x.heard.length);
  let result = text;
  for (const c of usable) {
    const pattern = c.heard.split(" ").map(escapeRegExp).join("[\\s,.!?]+");
    const re = new RegExp(`(?<![\\p{L}\\p{N}'])${pattern}(?![\\p{L}\\p{N}'])`, "giu");
    result = result.replace(re, c.meant);
  }
  return result;
}

/**
 * A short note for the companion so it reads dictated messages generously.
 * Returns "" when the person has no corrections yet.
 */
export function speechNote(corrections: SpeechCorrection[]): string {
  if (corrections.length === 0) return "";
  const list = corrections
    .slice(0, 40)
    .map((c) => `- "${c.heard}" usually means "${c.meant}"`)
    .join("\n");
  return [
    "Voice: this person sometimes speaks their messages, and speech-to-text can mishear them. Read their messages generously and work out what they most likely meant. If you genuinely can't tell, ask kindly and briefly — never comment on how they speak or correct their wording.",
    "Words speech-to-text has misheard for them before:",
    list,
  ].join("\n");
}
