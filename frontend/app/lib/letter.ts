// Quality gate for generated cover letters.
//
// The letter is only ever as disciplined as whichever model in the fallback
// chain happened to answer, and the weaker ones drift straight back into
// template prose. So we check the output ourselves and hand the specific
// failures back to the model to fix, rather than trusting the prompt alone.

const MIN_WORDS = 200;
const MAX_WORDS = 340;
const LIFT_LENGTH = 7; // consecutive words copied from the posting before we call it a lift
const THIN_PARAGRAPH_WORDS = 25;

const BANNED_PHRASES: [RegExp, string][] = [
  [/\bI am writing to\b/i, `it opens with "I am writing to"`],
  [/\b(?:I am|I'm) (?:excited|thrilled|delighted|writing) to apply\b/i, `it uses "excited to apply"`],
  [/\bexpress my (?:interest|enthusiasm)\b/i, `it uses "express my interest"`],
  [/\bpassionate\b/i, `it uses the word "passionate"`],
  [/\bI (?:believe|am confident|feel) (?:that )?(?:I|my)\b/i, `it hedges with "I believe my..." instead of stating a fact`],
  [/\b(?:excited|thrilled|eager|keen|delighted) (?:about|for|to)\b/i, `it substitutes enthusiasm for evidence`],
  [/\bmy (?:skills and experience|experience and skills)\b/i, `it says "my skills and experience", which means nothing`],
  [/\bmeaningful (?:contribution|impact)\b/i, `it promises a "meaningful contribution" instead of naming one`],
  [/\blook(?:ing)? forward to (?:hearing|learning|discussing|exploring)\b/i, `it closes with filler`],
  [/\bunique (?:understanding|perspective|blend)\b/i, `it claims something "unique" it cannot evidence`],
  [/\bteam player\b/i, `it uses "team player"`],
  [/\bresults[- ]driven\b/i, `it uses "results-driven"`],
  [/\bdetail[- ]oriented\b/i, `it uses "detail-oriented"`],
  [/\bfast[- ]paced\b/i, `it uses "fast-paced"`],
  [/\btrack record\b/i, `it asserts a "track record" instead of showing one`],
  [/\bwealth of experience\b/i, `it uses "wealth of experience"`],
  [/\bhit the ground running\b/i, `it uses "hit the ground running"`],
  [/\bleverage my\b/i, `it uses "leverage my"`],
  [/\b(?:perfect|ideal|strong|great) (?:fit|candidate|match)\b/i, `it calls the candidate a "perfect/ideal/strong fit"`],
  [/\bgreat asset\b/i, `it uses "great asset"`],
  [/\bthank you for (?:considering|your time)\b/i, `it ends with gratitude padding`],
  [/\b(?:industry|market) leader\b/i, `it calls the company an "industry leader"`],
  [/\bexciting opportunity\b/i, `it uses "exciting opportunity"`],
  [/\bthis (?:skill|experience) (?:will be|is) (?:essential|crucial|valuable|key)\b/i, `it explains why an experience matters instead of showing the result`],
  [/\[[^\]]{2,40}\]/, `it contains an unfilled placeholder in square brackets`],
];

// We ask for an array of paragraphs because the weaker models in the chain
// reliably return one unbroken blob when asked for a string with line breaks in
// it — but they also rename the field, so accept the usual variants either way.
const LETTER_KEYS = ["paragraphs", "coverLetter", "cover_letter", "letter"];

/** Pulls the letter out of a model response, whatever shape it arrived in. */
export function letterFrom(res: unknown): string {
  if (!res || typeof res !== "object") return "";
  const obj = res as Record<string, unknown>;
  for (const key of LETTER_KEYS) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return tidyLetter(value);
    if (Array.isArray(value)) {
      const parts = value.filter((p): p is string => typeof p === "string" && p.trim().length > 0);
      if (parts.length) return tidyLetter(parts.join("\n\n"));
    }
  }
  return "";
}

// Models reach for typographic hyphens and thin spaces, which survive into the
// .docx and mangle "40 k" style numbers when pasted into an ATS form. Paragraph
// breaks come back as one or two newlines depending on the model, so we settle
// on a blank line between paragraphs.
function tidyLetter(text: string): string {
  return (text ?? "")
    .replace(/[\u2010\u2011\u2012]/g, "-")
    .replace(/(\d)[\u00A0\u2009\u202F](?=[kKmM]\b)/g, "$1")
    .replace(/[\u00A0\u2007\u2009\u202F]/g, " ")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

// Handing back the offending sentence makes the fix unambiguous — naming the
// phrase alone leaves a weaker model hunting for it. Paragraph breaks count as
// sentence boundaries, since a paragraph's last sentence has no trailing space.
function sentenceMatching(letter: string, re: RegExp): string | null {
  const hit = re.exec(letter);
  if (!hit) return null;

  const boundary = /[.!?]+(?=\s|$)|\n+/g;
  let start = 0;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(letter)) !== null) {
    const end = match[0].startsWith("\n") ? match.index : boundary.lastIndex;
    if (hit.index < end) return letter.slice(start, end).replace(/\s+/g, " ").trim();
    start = boundary.lastIndex;
  }
  return letter.slice(start).replace(/\s+/g, " ").trim();
}

function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function shingles(text: string, n: number): Set<string> {
  const w = wordsOf(text);
  const out = new Set<string>();
  for (let i = 0; i + n <= w.length; i++) out.add(w.slice(i, i + n).join(" "));
  return out;
}

const FIGURE = /\b\d[\d.,]*\s?%?/g;

// "6.2s", "6.2 seconds" and "40,000" all reduce to something we can compare
// against the source documents.
function normalizeFigure(raw: string): string {
  return raw.replace(/[,\s]/g, "").replace(/[.,]$/, "");
}

// A bare digit ("3 teams", "8 months") is too common to police, but a
// percentage or a decimal is a claim even when it is one digit long.
function figuresIn(text: string): string[] {
  return (text.match(FIGURE) ?? [])
    .map(normalizeFigure)
    .filter((n) => n.replace(/[^\d]/g, "").length >= 2 || /[%.]/.test(n));
}

// Any figure in the letter that appears in neither source document was invented
// by the model. This is the most damaging thing a cover letter can do: the
// candidate has to defend every number of it in the interview.
function inventedFigures(letter: string, resume: string, job: string): string[] {
  const source = (resume + " " + job).replace(/[,\s]/g, "");
  return [...new Set(figuresIn(letter).filter((n) => !source.includes(n)))];
}

// A metric of the candidate's own used twice means the letter ran out of things
// to say. Figures that come from the posting (a compliance version, a target,
// a headcount) are the employer's language and are fine to echo.
function repeatedFigures(letter: string, job: string): string[] {
  const fromJob = job.replace(/[,\s]/g, "");
  const counts = new Map<string, number>();
  for (const n of figuresIn(letter)) {
    if (fromJob.includes(n)) continue;
    counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts].filter(([, c]) => c > 1).map(([n]) => n);
}

/**
 * Returns a list of concrete, fixable complaints about a draft letter, phrased
 * as instructions so they can be fed straight back to the model. An empty list
 * means the draft is good enough to send.
 */
export function letterProblems(letter: string, job = "", resume = ""): string[] {
  const problems: string[] = [];
  const words = letter.split(/\s+/).filter(Boolean).length;
  const paragraphs = letter.split(/\n+/).map((p) => p.trim()).filter(Boolean);

  if (words < MIN_WORDS) {
    problems.push(
      `It is only ${words} words. Expand to 220-320 by giving each achievement the context that makes a stranger believe it — the situation, the constraint, the result — not by adding more claims.`
    );
  }
  if (words > MAX_WORDS) {
    problems.push(`It is ${words} words. Cut to 220-320 by dropping the weakest achievement entirely, not by trimming every sentence.`);
  }
  if (paragraphs.length < 3) {
    problems.push(
      `It has ${paragraphs.length} paragraph(s). It must be 3-4 paragraphs: a concrete hook, two proof paragraphs, and a close.`
    );
  }
  if (paragraphs.length > 4) {
    problems.push(`It has ${paragraphs.length} paragraphs. Merge them down to 3-4.`);
  }
  if (paragraphs.length > 1 && paragraphs.some((p) => p.split(/\s+/).length < THIN_PARAGRAPH_WORDS)) {
    problems.push(
      `At least one paragraph is a single stray sentence. Every body paragraph needs 3-5 sentences: the achievement, the detail that makes it real, and the tie to what this employer asked for.`
    );
  }

  // Grouped by sentence: one bad sentence usually trips several patterns, and
  // repeating it four times just crowds out the other problems.
  const offenders = new Map<string, string[]>();
  for (const [re, complaint] of BANNED_PHRASES) {
    const sentence = sentenceMatching(letter, re);
    if (sentence) offenders.set(sentence, [...(offenders.get(sentence) ?? []), complaint]);
  }
  for (const [sentence, complaints] of offenders) {
    problems.push(
      `Banned language — ${complaints.join("; ")}. Replace this sentence with a concrete fact, or cut it: "${sentence}"`
    );
  }

  const repeated = repeatedFigures(letter, job);
  if (repeated.length) {
    problems.push(
      `It reuses the same figure more than once (${repeated.join(", ")}). Make each achievement earn its own paragraph, or drop the weaker mention.`
    );
  }

  const invented = inventedFigures(letter, resume, job);
  if (invented.length) {
    problems.push(
      `It contains figures that appear in neither the resume nor the posting (${invented.join(", ")}). Remove every invented number, or state it exactly as the resume states it. Never compute, estimate or embellish a metric.`
    );
  }

  // Copying the posting back to them reads as padding, not research.
  if (job) {
    const fromJob = shingles(job, LIFT_LENGTH);
    const lifted = [...shingles(letter, LIFT_LENGTH)].find((s) => fromJob.has(s));
    if (lifted) {
      problems.push(
        `It copies a long phrase straight out of the job posting ("${lifted}"). Say it in the candidate's own words, from their side of the desk.`
      );
    }
  }

  return problems;
}
