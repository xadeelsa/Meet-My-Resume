import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

// Job search via JSearch (RapidAPI) — aggregates Google-for-Jobs results, which
// include LinkedIn/Indeed/Glassdoor postings. Key stays server-side.
// Note: JSearch retired /search; /search-v2 returns { data: { jobs: [...] } }.
const JSEARCH_URL = "https://jsearch.p.rapidapi.com/search-v2";

export type JobListing = {
  title: string;
  company: string;
  location: string;
  remote: boolean;
  postedAt: string | null; // ISO date
  applyLink: string;
  publisher: string; // e.g. "LinkedIn", "Indeed"
  employmentType: string | null; // e.g. "FULLTIME"
};

export async function POST(req: Request) {
  const apiKey = process.env.RAPIDAPI_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "Server is missing RAPIDAPI_KEY. Add it to .env.local and restart." },
      { status: 500 }
    );
  }

  let query: string, location: string;
  try {
    ({ query, location = "" } = await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!query?.trim()) {
    return NextResponse.json({ error: "Enter at least one keyword to search." }, { status: 400 });
  }

  const q = location.trim() ? `${query.trim()} in ${location.trim()}` : query.trim();
  const url = `${JSEARCH_URL}?query=${encodeURIComponent(q)}&page=1&num_pages=1`;

  let res: Response;
  try {
    res = await fetch(url, {
      headers: {
        "X-RapidAPI-Key": apiKey,
        "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
      },
      signal: AbortSignal.timeout(25000), // observed ~9s upstream; leave headroom
    });
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return NextResponse.json(
      { error: timedOut ? "Job search took too long. Try again." : "Couldn't reach the job search service." },
      { status: 502 }
    );
  }

  if (res.status === 429) {
    return NextResponse.json(
      { error: "Job search quota reached for this month (free tier). Try again later." },
      { status: 429 }
    );
  }
  if (res.status === 401 || res.status === 403) {
    return NextResponse.json(
      { error: "The job search API rejected the key. Check RAPIDAPI_KEY in .env.local." },
      { status: 502 }
    );
  }
  if (!res.ok) {
    return NextResponse.json({ error: "Job search failed. Please try again." }, { status: 502 });
  }

  let raw: unknown[];
  try {
    const body = await res.json();
    // v2 shape: { data: { jobs: [...] } }; tolerate the old flat array too.
    raw = Array.isArray(body?.data?.jobs)
      ? body.data.jobs
      : Array.isArray(body?.data)
        ? body.data
        : [];
  } catch {
    return NextResponse.json({ error: "Job search returned an unreadable response." }, { status: 502 });
  }

  const jobs: JobListing[] = raw.slice(0, 20).map((j) => {
    const job = j as Record<string, unknown>;
    const city = (job.job_city as string) || "";
    const country = (job.job_country as string) || "";
    return {
      title: (job.job_title as string) || "Untitled role",
      company: (job.employer_name as string) || "Unknown company",
      location: [city, country].filter(Boolean).join(", ") || "Not specified",
      remote: Boolean(job.job_is_remote),
      postedAt: (job.job_posted_at_datetime_utc as string) || null,
      applyLink: (job.job_apply_link as string) || "",
      publisher: (job.job_publisher as string) || "",
      employmentType: (job.job_employment_type as string) || null,
    };
  });

  return NextResponse.json({ jobs });
}
