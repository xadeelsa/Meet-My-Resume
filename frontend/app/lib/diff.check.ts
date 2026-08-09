// Runnable self-check (no framework): part of `npm run selfcheck`.
import assert from "node:assert";
import { annotate } from "./diff.ts";
import type { ResumeSegment } from "./types.ts";

const seg = (text: string, type: ResumeSegment["type"]): ResumeSegment => ({ text, type });

// removed followed by added -> a single "replace" token (added run is consumed)
let t = annotate([
  seg("Led ", "unchanged"),
  seg("stuff", "removed"),
  seg("a team of 5", "added"),
  seg(".", "unchanged"),
]);
assert.deepEqual(t.map((x) => x.kind), ["text", "replace", "text"], "pairs removed+added");
assert.equal((t[1] as { newText: string }).newText, "a team of 5");
assert.equal((t[1] as { oldText: string }).oldText, "stuff");

// multiple added after a removed are concatenated into one replacement
t = annotate([seg("x", "removed"), seg("a", "added"), seg("b", "added")]);
assert.equal(t.length, 1, "consumes the whole added run");
assert.equal((t[0] as { newText: string }).newText, "ab");

// removed with no following added -> delete suggestion
t = annotate([seg("filler", "removed"), seg(" end", "unchanged")]);
assert.equal(t[0].kind, "delete", "lone removed = delete");

// standalone added -> add token
t = annotate([seg("Skills: ", "unchanged"), seg("Docker", "added")]);
assert.deepEqual(t.map((x) => x.kind), ["text", "add"], "standalone added");

// whitespace-only "added" after removed counts as delete, not replace
t = annotate([seg("old", "removed"), seg("   ", "added")]);
assert.equal(t[0].kind, "delete", "blank replacement = delete");

console.log("diff.check.ts: all assertions passed ✓");
