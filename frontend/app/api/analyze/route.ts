import { NextResponse } from "next/server";
import { parseGeminiJson } from "@/app/lib/extract";
import type { AnalysisResult } from "@/app/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

// Provider-agnostic: any OpenAI-compatible endpoint. Defaults to OpenRouter.
// Swap providers by editing .env.local only — no code changes.
const BASE_URL = (process.env.AI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/$/, "");

// AI_MODEL may be a comma-separated fallback chain. We try each in order and
// skip past a model that's busy (429) / missing (404) / erroring (5xx).
// Default = Groq's free tier: 70b for quality, 8b-instant as a fast fallback if
// 70b hits its per-minute token limit.
const MODELS = (
  process.env.AI_MODEL ||
  "llama-3.3-70b-versatile,llama-3.1-8b-instant"
)
  .split(",")
  .map((m) => m.trim())
  .filter(Boolean);

const MAX_CHARS = 15000; // keep each input bounded for tokens / free-tier limits
const OVERALL_DEADLINE_MS = 38000; // stop trying models past this; fail fast
const PER_ATTEMPT_MS = 20000;

const SYSTEM = `You are an expert career coach and ATS (Applicant Tracking System) optimization specialist.
You tailor resumes and write cover letters that get past ATS filters and impress human recruiters.
You are precise, honest about gaps, and never invent experience the candidate does not have.`;

function buildPrompt(resume: string, job: string): string {
  return `Analyze the RESUME against the JOB DESCRIPTION and return ONLY a JSON object with exactly these fields:

{
  "keywords": string[],          // the major skills/keywords/requirements extracted from the job description
  "matchedKeywords": string[],   // keywords from the job that already appear in the resume
  "missingKeywords": string[],   // important job keywords missing from the resume
  "coverLetter": string,         // a tailored, professional cover letter, 3-4 paragraphs, specific to this role and company. Use real details from the resume; do NOT fabricate. Plain text with \\n line breaks, no markdown.
  "resumeSegments": [            // the candidate's resume rewritten/optimized, broken into ordered segments that concatenate back into a full readable resume
    { "text": string, "type": "unchanged" | "added" | "removed" }
  ],
  "strengths": [ { "point": string, "detail": string } ],   // where the candidate strongly matches the role
  "weaknesses": [ { "point": string, "suggestion": string } ] // gaps, each with a brief, actionable suggestion
}

Rules for resumeSegments:
- Together the segment texts must read as the complete optimized resume in order.
- type "added" = new ATS keywords/phrasing you are inserting (these render highlighted green).
- type "removed" = weak/vague phrasing you recommend replacing (rendered struck-through). Put the replacement right after as an "added" segment.
- type "unchanged" = text kept as-is from the original resume.
- Preserve line breaks inside segment text using \\n. Do not drop whole sections of the resume.
- Only insert keywords the candidate can credibly claim based on their resume — never fabricate experience.

Return strictly valid JSON. No markdown, no commentary.

=== RESUME ===
${resume}

=== JOB DESCRIPTION ===
${job}`;
}

type Attempt =
  | { ok: true; content: string }
  | { ok: false; status: number; message: string };

async function callModel(model: string, apiKey: string, prompt: string): Promise<Attempt> {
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
        temperature: 0.6,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: prompt },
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

export async function POST(req: Request) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Server is missing AI_API_KEY. Add it to .env.local and restart." },
      { status: 500 }
    );
  }

  let resumeText: string, jobText: string;
  try {
    ({ resumeText, jobText } = await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!resumeText?.trim() || resumeText.trim().length < 30) {
    return NextResponse.json({ error: "Resume text is missing or too short." }, { status: 400 });
  }
  if (!jobText?.trim() || jobText.trim().length < 30) {
    return NextResponse.json({ error: "Job description is missing or too short." }, { status: 400 });
  }

  const prompt = buildPrompt(resumeText.slice(0, MAX_CHARS), jobText.slice(0, MAX_CHARS));

  // Try each model until one succeeds; skip busy/missing ones.
  let raw = "";
  let last: { status: number; message: string } = { status: 502, message: "" };
  const deadline = Date.now() + OVERALL_DEADLINE_MS;
  for (const model of MODELS) {
    if (Date.now() > deadline) break;
    const attempt = await callModel(model, apiKey, prompt);
    if (attempt.ok) {
      raw = attempt.content;
      break;
    }
    last = { status: attempt.status, message: attempt.message };
    // Account-level failures won't improve with a different model — stop early.
    if (attempt.status === 401 || attempt.status === 403 || attempt.status === 402) break;
  }

  if (!raw) {
    return NextResponse.json(aggregateError(last), { status: last.status === 429 ? 429 : 502 });
  }

  let result: AnalysisResult;
  try {
    result = parseGeminiJson<AnalysisResult>(raw);
  } catch {
    return NextResponse.json(
      { error: "The AI response could not be parsed. Try a different AI_MODEL." },
      { status: 502 }
    );
  }

  // Defensive defaults so the UI never crashes on a partial response.
  return NextResponse.json({
    keywords: result.keywords ?? [],
    matchedKeywords: result.matchedKeywords ?? [],
    missingKeywords: result.missingKeywords ?? [],
    coverLetter: result.coverLetter ?? "",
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
