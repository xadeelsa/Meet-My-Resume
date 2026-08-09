import type { ResumeSegment } from "./types";

// A render token for the annotated resume view.
export type Token =
  | { kind: "text"; text: string }
  | { kind: "add"; newText: string }
  | { kind: "replace"; oldText: string; newText: string }
  | { kind: "delete"; oldText: string };

/**
 * Pair each "removed" phrase with the run of "added" segments right after it
 * (the model emits the replacement there) so the UI can show old→new on hover.
 * A "removed" with no following "added" becomes a deletion suggestion.
 */
export function annotate(segments: ResumeSegment[]): Token[] {
  const out: Token[] = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (s.type === "removed") {
      let j = i + 1;
      let repl = "";
      while (j < segments.length && segments[j].type === "added") {
        repl += segments[j].text;
        j++;
      }
      out.push(
        repl.trim()
          ? { kind: "replace", oldText: s.text, newText: repl }
          : { kind: "delete", oldText: s.text }
      );
      i = j - 1; // skip the added segments we just consumed
    } else if (s.type === "added") {
      out.push({ kind: "add", newText: s.text });
    } else {
      out.push({ kind: "text", text: s.text });
    }
  }
  return out;
}
