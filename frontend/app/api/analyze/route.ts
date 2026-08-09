import { NextResponse } from "next/server";
import { parseGeminiJson } from "@/app/lib/extract";
import type { AnalysisMode, AnalysisResult } from "@/app/lib/types";
import { letterFrom, letterProblems } from "@/app/lib/letter";

export const runtime = "nodejs";
export const maxDuration = 60;

// Provider-agnostic: any OpenAI-compatible endpoint. Defaults to OpenRouter.
// Swap providers by editing .env.local only — no code changes.
const BASE_URL = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");

// AI_MODEL may be a comma-separated fallback chain. We try each in order and
// skip past a model that's busy (429) / missing (404) / erroring (5xx).
// Default = Groq free tier. gpt-oss-120b is the strongest writer for resume
// rewrites (slower); llama-3.3-70b is a quality fallback if it's rate-limited.
const MODELS = (
  process.env.AI_MODEL ||
  "openai/gpt-oss-120b,llama-3.3-70b-versatile"
)
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

const MAX_CHARS = 15000; // keep each input bounded for tokens / free-tier limits
const OVERALL_DEADLINE_MS = 38000; // stop trying models past this; fail fast
const PER_ATTEMPT_MS = 20000;
// Past this point another pass at the cover letter risks the 60s route budget,
// so we ship the best version we have instead.
const REVISE_CUTOFF_MS = 25000;
const MAX_REVISIONS = 2;

const SYSTEM = `You are an expert career coach and ATS (Applicant Tracking System) optimization specialist.
You tailor resumes and write cover letters that get past ATS filters and impress human recruiters.
You are precise, honest about gaps, and never invent experience the candidate does not have.`;

const COVER_SYSTEM = `You are a hiring manager who has read ten thousand cover letters and remembers four of them.
You now write the letters you wish you had received: specific, self-aware, obviously written for this one job by someone who actually read the posting.
You find generic letters physically painful. You never pad, never flatter, never claim what the resume cannot back up.`;

// Shared by both prompts so the letter is equally good in either mode.
const COVER_LETTER_RULES = `HOW TO WRITE THE COVER LETTER
The bar is "the hiring manager reads it twice and remembers the candidate", not "a template with the company name pasted in". A letter that could be sent to a different company with two words changed is a failure.

GROUND EVERY SENTENCE IN THE TWO DOCUMENTS
- Every paragraph must contain BOTH something specific from the job description (their product, their users, their stack, a named responsibility, a problem they say they have) AND something specific from the resume (a real project, employer, system, number, or outcome). A paragraph with only one side is filler — rewrite it.
- Use the posting's own vocabulary for the things that matter to them. If they talk about "reducing checkout drop-off", write about checkout drop-off, not "driving business impact".
- If the posting names a company, product, team, or mission, use it by name. If it does not, write around it — never invent one, and never leave a placeholder like [Company] or [Hiring Manager].

NEVER DO THESE
- Never open with "I am writing to apply for", "I am excited to apply", "I am writing to express my interest", or any variant. That sentence tells the reader nothing they didn't know from the subject line.
- Never claim expertise the resume does not evidence, and never inflate baseline tools into an achievement. "I'm an expert in modern frontend technologies like HTML5, SCSS and Git" is exactly the sentence to avoid: those are table stakes, the claim is unearned, and it says nothing about this candidate. Name a tool ONLY when it is attached to something the candidate actually built or fixed with it.
- Never list skills. A cover letter that recites the resume is wasted paper — the resume is already attached. Show judgment, context, and results instead.
- Banned words and phrases: passionate, dynamic, results-driven, detail-oriented, team player, fast-paced environment, proven track record, wealth of experience, hit the ground running, leverage my skills, perfect fit, ideal candidate, I believe I would be a great asset, thank you for considering my application.
- No praise of the company that could apply to any company ("industry leader", "innovative culture", "exciting opportunity"). If you compliment them, it must be about something stated in the posting.
- No adjective stacks. One concrete fact beats three adjectives.
- Never use the same achievement, number or phrase twice. Each paragraph must bring information the reader does not already have.
- Never upgrade what the resume claims. Fixing audit issues is not "certification", contributing is not "leading", using a tool is not "specializing in" it. Stay at the resume's own level of claim.
- Use the resume's exact figures. If it says 6.2s to 1.8s, write 6.2s to 1.8s — never round it to "about six seconds to under two". Precision is credibility; vagueness reads as bluffing.
- Every number in the letter must appear in the resume or the posting. Do not calculate new ones (no "a 71% improvement", no "4.4 seconds saved per session"), do not estimate, do not embellish. An invented metric is the fastest way to lose the candidate an offer, because they cannot defend it in the interview.
- Never claim a responsibility just because the posting asks for it. If they want mentoring, or on-site visits, or a third language, and the resume shows none of it, the letter must not imply the candidate has done it. Sell what is real and let the rest go — the reader is comparing the letter to the resume as they read.
- Write in plain ASCII punctuation: ordinary hyphens, ordinary apostrophes. No markdown, no bullet points, no headers, no letterhead, no date or address block.

SHAPE — 3 to 4 paragraphs, one per array element, plain text with no markdown
1. A hook that earns the second paragraph: the candidate's single sharpest credential for THIS role, or an informed, specific observation about the problem this hire is being brought in to solve. Concrete detail in the first ten words.
2-3. Proof. Two or three real achievements from the resume, each written as: what they did → the outcome or scope → why that maps to a priority in this posting. Specific beats impressive.
4. Why this role in particular, then a short confident close proposing a conversation. No begging, no gratitude padding.

LENGTH — the finished letter must be 220 to 320 words. Count them.
Every body paragraph is 3 to 5 sentences: the achievement, the detail or number that makes it real, and the connection to what this employer said they need. A one-sentence paragraph is a wasted paragraph — it asserts something and then abandons it. If the letter comes out under 220 words you have stated your points without proving them; go back and give each achievement the context that makes a stranger believe it. If it runs over 320 you are repeating yourself; cut the weakest achievement entirely rather than trimming every sentence.

VOICE
First person, warm, direct, plain English. Contractions are fine. Vary sentence length — a short one lands harder after a long one. Sound like a competent person talking to another competent person, not like a template. Be memorable through specificity, not through gimmicks: no rhetorical questions, no quotes, no cute openers.
Truthfulness over impressiveness, always. A modest true letter beats an impressive false one, and the candidate has to defend every word of this in an interview.`;

function inputs(resume: string, job: string): string {
  return `

=== RESUME ===
${resume}

=== JOB DESCRIPTION ===
${job}`;
}

function buildFullPrompt(resume: string, job: string): string {
  return `Analyze the RESUME against the JOB DESCRIPTION and return ONLY a JSON object with exactly these fields, IN THIS ORDER (the earlier fields are your reading of the two documents — the cover letter must be built from them):

{
  "keywords": string[],          // the major skills/keywords/requirements extracted from the job description
  "matchedKeywords": string[],   // keywords from the job that already appear in the resume
  "missingKeywords": string[],   // important job keywords missing from the resume
  "strengths": [ { "point": string, "detail": string } ],   // where the candidate strongly matches the role, with the specific resume evidence
  "weaknesses": [ { "point": string, "suggestion": string } ], // gaps, each with a brief, actionable suggestion
  "paragraphs": string[],        // the tailored cover letter as 3-4 strings, ONE PER PARAGRAPH — see the rules below, and build it from the strengths you just listed
  "resumeSegments": [            // the candidate's resume rewritten/optimized, broken into ordered segments that concatenate back into a full readable resume
    { "text": string, "type": "unchanged" | "added" | "removed" }
  ]
}

Rules for resumeSegments (THIS IS THE MOST IMPORTANT PART — get it right):
- Reproduce the FULL resume in order; the segment texts must concatenate back into readable text.
- Actively HUNT for weak, vague, or passive phrasing in the EXISTING resume and REWRITE it in place. Do NOT just append new bullets at the end. Weak phrasing includes verbs/phrases like: "worked on", "responsible for", "helped", "did", "assisted with", "various tasks", "participated in", and any bullet with no metric, a weak verb, or missing job keywords.
- To rewrite weak text: emit it as a "removed" segment IMMEDIATELY followed by an "added" segment with a clearly STRONGER replacement (see rubric below).
- "removed" = weak phrasing to replace (rendered red). "added" right after it = the replacement. An "added" with no preceding "removed" = a brand-new line you are inserting — use sparingly; prefer rewriting existing lines.
- "unchanged" = text already strong and keyword-aligned, kept verbatim.
- You MUST produce several "removed"+"added" pairs unless the resume is genuinely flawless.
- Preserve line breaks with \\n. Do not drop whole sections.

STRONG-BULLET RUBRIC — every "added" rewrite must clearly BEAT the original. If your rewrite is not meaningfully better, leave the line "unchanged" instead.
  Formula: [strong action verb] + [what you built/did] + [scope or quantified impact] + [the specific job tools/keywords you credibly used].
- Replace weak verbs (worked on, helped, responsible for, assisted, did, handled, participated) with strong ones (built, led, shipped, automated, optimized, designed, architected, scaled, reduced, increased).
- WEAVE IN the job's important keywords — ESPECIALLY the ones you listed in "missingKeywords" — into the rewrites wherever the candidate can credibly claim them. This is the main way you close the gap to the job. Do not just restate the same sentence with synonyms.
- Quantify only with REAL or clearly-implied numbers. If no metric exists, do NOT invent specific figures — convey scope instead (e.g. "across 3 services", "for the company's main product", "used company-wide"). Truthfulness over impressiveness, always.

Example (stronger verb + scope + a job keyword woven in):
Original line: "Worked on the company web app and fixed bugs"
becomes two segments:
  { "text": "Worked on the company web app and fixed bugs", "type": "removed" },
  { "text": "Built and maintained the company's React/Node.js web app, resolving 50+ production bugs to improve reliability", "type": "added" }

${COVER_LETTER_RULES}

Do not let the cover letter restate the resume — the resume is attached. Never claim in the letter anything you listed under "weaknesses".

Return strictly valid JSON. No markdown, no commentary.${inputs(resume, job)}`;
}

function buildCoverPrompt(resume: string, job: string): string {
  return `Read the JOB DESCRIPTION closely, then write a cover letter for the candidate in the RESUME.

Return ONLY a JSON object with exactly these fields, IN THIS ORDER. The first four are your reading of the two documents — complete them before writing, and build the letter from them. Filling them in honestly is what stops the letter becoming generic. Keep them terse; the letter is the deliverable.

{
  "keywords": string[],        // the skills/tools/requirements the posting actually asks for
  "priorities": string[],      // the 2-4 things this person is really being hired to DO, in the posting's language — not the skills list, the actual job
  "evidence": [                // the bridge from resume to posting — real details only, at most 3
    { "priority": string,      // one of the priorities above
      "proof": string }        // the specific project, system, number or outcome in the RESUME that speaks to it
  ],
  "gap": string,               // the biggest thing they want that the resume genuinely cannot support, or "" if none
  "paragraphs": string[]       // the finished letter as 3-4 strings, ONE PER PARAGRAPH, built strictly from the fields above
}

Rules for the analysis fields:
- "priorities" must come from reading the whole posting, not from skimming the bullet list. What will this person be judged on in their first six months?
- "evidence" is the heart of the letter. Only include a pairing when the resume genuinely supports it — if a priority has no real proof, leave it out entirely rather than inventing or stretching one. Two strong pairings beat five weak ones.
- "gap" exists so you stop yourself claiming it. Do NOT address, excuse, or apologize for the gap in the letter — simply never claim that thing. Sell what is real.
- Anything you cannot find in the two documents does not exist. Do not infer the company's industry, size, or values from its name.
- Never skip "paragraphs". The analysis is worthless without the letter.

${COVER_LETTER_RULES}

Before you output "paragraphs", check the letter: does every paragraph carry a detail from the posting AND a detail from the resume? Does the opening line contain something concrete? Could this letter be sent to a different company unchanged? If any answer is wrong, fix the letter — output only the fixed version.

Do NOT rewrite or return the resume; the letter is the only deliverable.

Return strictly valid JSON. No markdown, no commentary.${inputs(resume, job)}`;
}

function buildRevisePrompt(draft: string, problems: string[], resume: string, job: string): string {
  return `The DRAFT cover letter below failed review. Rewrite it so that every problem listed is gone.

Problems found in the draft:
${problems.map((p) => `- ${p}`).join("\n")}

Hold the line on everything else: 3-4 paragraphs of 220-320 words total; every paragraph carries a real detail from the RESUME and a real detail from the JOB DESCRIPTION; every number appears verbatim in one of those two documents; no cliches, no skill lists, no flattery, and no claiming a responsibility the posting asks for that the resume does not show.

This is a revision, not a fresh start — keep what is already specific, true and well-aimed. If you need more words, add real context from the RESUME (what the situation was, what it took, what changed). Never pad with adjectives and never invent a fact that is not in the two documents below.

Return ONLY a JSON object: { "paragraphs": string[] } — the revised letter as 3-4 strings, one per paragraph.

=== DRAFT ===
${draft}${inputs(resume, job)}`;
}

type Attempt =
  | { ok: true; content: string }
  | { ok: false; status: number; message: string };

type Recipe = { system: string; prompt: string; temperature: number };

async function callModel(model: string, apiKey: string, recipe: Recipe): Promise<Attempt> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "X-Title": "MeetMyResume", // shows in the OpenRouter dashboard; ignored elsewhere
      },
      body: JSON.stringify({
        model,
        temperature: recipe.temperature,
        // The letter is the last field the model writes, so it is the first
        // casualty if the completion runs out of room.
        max_tokens: 6000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: recipe.system },
          { role: "user", content: recipe.prompt },
        ],
      }),
      signal: AbortSignal.timeout(PER_ATTEMPT_MS),
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return { ok: false, status: timedOut ? 408 : 0, message: timedOut ? "timeout" : "network error" };
  }

  if (!res.ok) {
    let message = "";
    try {
      const body = await res.json();
      message = body?.error?.message || body?.error || "";
    } catch {
      /* non-JSON error body */
    }
    return { ok: false, status: res.status, message };
  }

  try {
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    if (!content.trim()) return { ok: false, status: 502, message: "empty response" };
    return { ok: true, content };
  } catch {
    return { ok: false, status: 502, message: "unreadable response" };
  }
}

type Completion =
  | { ok: true; raw: string }
  | { ok: false; status: number; message: string };

// Try each model in the chain until one answers; skip busy/missing ones.
async function complete(apiKey: string, recipe: Recipe, deadline: number): Promise<Completion> {
  let last: { status: number; message: string } = { status: 502, message: "" };
  for (const model of MODELS) {
    if (Date.now() > deadline) break;
    const attempt = await callModel(model, apiKey, recipe);
    if (attempt.ok) return { ok: true, raw: attempt.content };
    last = { status: attempt.status, message: attempt.message };
    // Account-level failures won't improve with a different model — stop early.
    if (attempt.status === 401 || attempt.status === 403 || attempt.status === 402) break;
  }
  return { ok: false, ...last };
}

// Run the draft past the quality gate and, if it fails, spend one more call
// fixing exactly what failed. Falls back to the better of the two.
async function polishLetter(
  draft: string,
  apiKey: string,
  resume: string,
  job: string,
  deadline: number
): Promise<string> {
  let best = draft;
  let bestProblems = letterProblems(draft, job, resume);

  for (let round = 0; round < MAX_REVISIONS; round++) {
    if (!best || bestProblems.length === 0 || Date.now() > deadline) break;

    const revision = await complete(
      apiKey,
      {
        system: COVER_SYSTEM,
        prompt: buildRevisePrompt(best, bestProblems, resume, job),
        temperature: 0.7,
      },
      deadline
    );
    if (!revision.ok) break;

    let revised = "";
    try {
      revised = letterFrom(parseGeminiJson<{ paragraphs?: unknown }>(revision.raw));
    } catch {
      break;
    }
    if (!revised) break;

    // Keep whichever version has fewer problems, but keep trying while there is
    // budget — a single pass rarely clears a long list.
    const revisedProblems = letterProblems(revised, job, resume);
    if (revisedProblems.length < bestProblems.length) {
      best = revised;
      bestProblems = revisedProblems;
    }
  }

  return best;
}

export async function POST(req: Request) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Server is missing AI_API_KEY. Add it to .env.local and restart." },
      { status: 500 }
    );
  }

  let resumeText: string, jobText: string, rawMode: string | undefined;
  try {
    ({ resumeText, jobText, mode: rawMode } = await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const mode: AnalysisMode = rawMode === "cover" ? "cover" : "full";

  if (!resumeText?.trim() || resumeText.trim().length < 30) {
    return NextResponse.json({ error: "Resume text is missing or too short." }, { status: 400 });
  }
  if (!jobText?.trim() || jobText.trim().length < 30) {
    return NextResponse.json({ error: "Job description is missing or too short." }, { status: 400 });
  }

  const resume = resumeText.slice(0, MAX_CHARS);
  const job = jobText.slice(0, MAX_CHARS);
  // A letter needs more room to find a voice than a resume rewrite does, which
  // wants to stay close to the candidate's own wording.
  const recipe: Recipe =
    mode === "cover"
      ? { system: COVER_SYSTEM, prompt: buildCoverPrompt(resume, job), temperature: 0.75 }
      : { system: SYSTEM, prompt: buildFullPrompt(resume, job), temperature: 0.6 };

  const started = Date.now();
  const draft = await complete(apiKey, recipe, started + OVERALL_DEADLINE_MS);
  if (!draft.ok) {
    return NextResponse.json(aggregateError(draft), { status: draft.status === 429 ? 429 : 502 });
  }

  let result: AnalysisResult;
  try {
    result = parseGeminiJson<AnalysisResult>(draft.raw);
  } catch {
    return NextResponse.json(
      { error: "The AI response could not be parsed. Try a different AI_MODEL." },
      { status: 502 }
    );
  }

  // In cover mode an empty letter is a failed generation, not a result — the
  // model occasionally returns the analysis fields and stops. Try once more.
  let letter = letterFrom(result);
  if (mode === "cover" && !letter) {
    const retry = await complete(apiKey, recipe, started + OVERALL_DEADLINE_MS);
    if (retry.ok) {
      try {
        const retried = parseGeminiJson<AnalysisResult>(retry.raw);
        const retriedLetter = letterFrom(retried);
        if (retriedLetter) {
          result = retried;
          letter = retriedLetter;
        }
      } catch {
        /* keep the first result and fall through to the error below */
      }
    }
    if (!letter) {
      return NextResponse.json(
        { error: "The AI returned an empty cover letter. Please try again." },
        { status: 502 }
      );
    }
  }

  // Only start a revision if there's room for it inside the route's budget.
  const coverLetter = await polishLetter(
    letter,
    apiKey,
    resume,
    job,
    started + REVISE_CUTOFF_MS
  );

  if (mode === "cover") {
    return NextResponse.json({
      mode,
      keywords: result.keywords ?? [],
      matchedKeywords: [],
      missingKeywords: [],
      coverLetter,
      resumeSegments: [],
      strengths: [],
      weaknesses: [],
    } satisfies AnalysisResult);
  }

  // The model's matched/missing split is unreliable — correct any "missing"
  // keyword that literally appears in the resume (e.g. "APIs" in "REST APIs").
  const resumeLower = resumeText.toLowerCase();
  const matchedSet = new Set((result.matchedKeywords ?? []).filter(Boolean));
  const missingKeywords: string[] = [];
  for (const kw of result.missingKeywords ?? []) {
    if (!kw) continue;
    if (resumeLower.includes(kw.toLowerCase())) matchedSet.add(kw);
    else missingKeywords.push(kw);
  }

  // Defensive defaults so the UI never crashes on a partial response.
  return NextResponse.json({
    mode,
    keywords: result.keywords ?? [],
    matchedKeywords: [...matchedSet],
    missingKeywords,
    coverLetter,
    resumeSegments: result.resumeSegments?.length
      ? result.resumeSegments
      : [{ text: resumeText, type: "unchanged" }],
    strengths: result.strengths ?? [],
    weaknesses: result.weaknesses ?? [],
  } satisfies AnalysisResult);
}

function aggregateError({ status, message }: { status: number; message: string }): { error: string } {
  if (status === 429) {
    return {
      error:
        "Rate limited by the AI provider (too many requests or tokens this minute). Wait a minute and try again.",
    };
  }
  if (status === 401 || status === 403) {
    return { error: "The AI provider rejected the API key. Check AI_API_KEY in .env.local." };
  }
  if (status === 402) {
    return { error: "This model requires paid credits. Set AI_MODEL to a free model in .env.local." };
  }
  if (status === 408) {
    return { error: "The AI took too long to respond. Please try again." };
  }
  console.error("AI provider error:", status, message);
  return { error: message ? `AI service error: ${message}` : "The AI service failed. Please try again." };
}
