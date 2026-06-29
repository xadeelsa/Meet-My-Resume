// Runnable self-check (no framework): `npm run selfcheck` (node strips the types).
import assert from "node:assert";
import { htmlToJobText, collapseWhitespace, parseGeminiJson } from "./extract.ts";

// htmlToJobText drops scripts/nav and keeps <main> content.
const html = `<html><head><style>.x{}</style></head><body>
  <nav>Home About</nav>
  <main><h1>Senior Engineer</h1><script>evil()</script><p>Build   things.</p></main>
  <footer>© 2026</footer></body></html>`;
const job = htmlToJobText(html);
assert(job.includes("Senior Engineer"), "keeps heading");
assert(job.includes("Build things"), "collapses inner whitespace");
assert(!job.includes("evil"), "drops scripts");
assert(!job.includes("Home About"), "drops nav");
assert(!job.includes("©"), "drops footer");

// whitespace collapsing
assert(collapseWhitespace("a\r\n\n\n\nb   c") === "a\n\nb c", "collapse whitespace");

// parseGeminiJson handles raw, fenced, and wrapped output.
assert(parseGeminiJson<{ a: number }>('{"a":1}').a === 1, "raw json");
assert(parseGeminiJson<{ a: number }>('```json\n{"a":2}\n```').a === 2, "fenced json");
assert(parseGeminiJson<{ a: number }>('here you go: {"a":3} thanks').a === 3, "wrapped json");
assert.throws(() => parseGeminiJson("not json at all"), "throws on garbage");

console.log("extract.check.ts: all assertions passed ✓");
