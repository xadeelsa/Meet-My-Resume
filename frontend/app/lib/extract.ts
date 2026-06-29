import * as cheerio from "cheerio";

/**
 * Turn a fetched job-posting HTML page into readable plain text.
 * Naive but effective: drop non-content elements, prefer <main>/<article>,
 * collapse whitespace. ponytail: heuristic scrape, not per-site parsers —
 * good enough for most job boards; add site-specific selectors only if a
 * real target page parses badly.
 */
export function htmlToJobText(html: string): string {
  const $ = cheerio.load(html);
  $("script, style, noscript, svg, header, footer, nav, form, iframe").remove();

  // Prefer the main content container if the page marks one up.
  const main = $("main").first();
  const article = $("article").first();
  const root = article.length ? article : main.length ? main : $("body");

  const text = root.text();
  return collapseWhitespace(text);
}

export function collapseWhitespace(text: string): string {
  return text
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}

/**
 * Gemini in JSON mode normally returns clean JSON, but defensively strip any
 * ```json fences and parse the first {...} block so a stray wrapper doesn't
 * blow up the request.
 */
export function parseGeminiJson<T = unknown>(raw: string): T {
  let s = raw.trim();
  // Remove markdown code fences if the model added them.
  s = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(s) as T;
  } catch {
    // Fall back to the first balanced-looking {...} span.
    const start = s.indexOf("{");
    const end = s.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(s.slice(start, end + 1)) as T;
    }
    throw new Error("Gemini did not return valid JSON.");
  }
}
