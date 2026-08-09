"use client";

import { memo, useEffect, useMemo, useState } from "react";
import type { JobListing } from "../api/jobs/route";

const JOBS_KEY = "meetmyresume.jobs.v1"; // cache last search — the free tier is ~200 searches/month

type Cached = { keywords: string; location: string; jobs: JobListing[] };

// LinkedIn deep links: no API for feed posts / job search, so we open LinkedIn's
// own search pre-filled. Renders in the user's logged-in session — no scraping,
// no account risk. network=["F","S"] = 1st & 2nd degree connections.
function linkedInPostsUrl(keyword: string): string {
  const params = new URLSearchParams({
    keywords: `hiring ${keyword}`,
    network: '["F","S"]',
    sortBy: '"date_posted"',
  });
  return `https://www.linkedin.com/search/results/content/?${params.toString()}`;
}
function linkedInJobsUrl(keyword: string): string {
  // f_TPR=r604800 = posted in the past week
  const params = new URLSearchParams({ keywords: keyword, f_TPR: "r604800" });
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (Number.isNaN(days) || days < 0) return "";
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

export const JobsFinder = memo(function JobsFinder({
  defaultKeywords,
}: {
  defaultKeywords: string[];
}) {
  const [keywords, setKeywords] = useState("");
  const [location, setLocation] = useState("");
  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hydrated, setHydrated] = useState(false);

  // Restore the last search (protects the monthly quota), else prefill from analysis.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(JOBS_KEY);
      if (raw) {
        const c = JSON.parse(raw) as Cached;
        setKeywords(c.keywords ?? "");
        setLocation(c.location ?? "");
        setJobs(c.jobs ?? []);
        setSearched((c.jobs ?? []).length > 0);
        setHydrated(true);
        return;
      }
    } catch {
      /* ignore corrupt cache */
    }
    if (defaultKeywords.length) setKeywords(defaultKeywords.slice(0, 4).join(", "));
    setHydrated(true);
  }, [defaultKeywords]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      sessionStorage.setItem(JOBS_KEY, JSON.stringify({ keywords, location, jobs } satisfies Cached));
    } catch {
      /* quota — non-fatal */
    }
  }, [hydrated, keywords, location, jobs]);

  const keywordList = useMemo(
    () =>
      keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .slice(0, 6),
    [keywords]
  );

  const search = async () => {
    setError("");
    if (!keywordList.length) {
      setError("Enter at least one keyword, e.g. “react developer”.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: keywordList.join(" "), location }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Job search failed.");
      setJobs(data.jobs ?? []);
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Job search failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Find open roles.</h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-neutral-500">
        Search live job listings by keyword, and jump straight to hiring posts from your
        LinkedIn network.
      </p>

      {/* Search controls */}
      <div className="mt-8 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={keywords}
          onChange={(e) => setKeywords(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !loading && search()}
          placeholder="Keywords, e.g. react, node.js, frontend"
          className="flex-1 rounded-lg border border-neutral-200 bg-white px-3.5 py-3 text-base outline-none transition-colors focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 sm:py-2.5 sm:text-sm"
        />
        <input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !loading && search()}
          placeholder="Location (optional)"
          className="rounded-lg border border-neutral-200 bg-white px-3.5 py-3 text-base outline-none transition-colors focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 sm:w-44 sm:py-2.5 sm:text-sm"
        />
        <button
          onClick={search}
          disabled={loading}
          className="rounded-lg bg-neutral-900 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 sm:py-2.5"
        >
          {loading ? "Searching…" : "Search"}
        </button>
      </div>
      {defaultKeywords.length > 0 && (
        <p className="mt-2 text-xs text-neutral-400">
          Prefilled from your last analysis — edit freely.
        </p>
      )}
      {error && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {error}
        </p>
      )}

      {/* Recruiter posts on LinkedIn */}
      {keywordList.length > 0 && (
        <div className="mt-10">
          <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
            Recruiter posts on LinkedIn
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-neutral-500">
            LinkedIn doesn&rsquo;t let apps read your feed, so these open LinkedIn&rsquo;s own
            search — hiring posts from your 1st &amp; 2nd degree network, newest first.
          </p>
          <div className="mt-3 space-y-2">
            {keywordList.map((kw) => (
              <div
                key={kw}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3.5 py-2.5"
              >
                <span className="text-sm font-medium">{kw}</span>
                <span className="flex gap-2">
                  <a
                    href={linkedInPostsUrl(kw)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-neutral-50"
                  >
                    Network posts ↗
                  </a>
                  <a
                    href={linkedInJobsUrl(kw)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-neutral-50"
                  >
                    LinkedIn Jobs ↗
                  </a>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Job listings */}
      <div className="mt-10">
        <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
          Job listings
        </p>
        {!searched && !loading && (
          <p className="mt-3 text-sm text-neutral-400">
            Search to see live listings from LinkedIn, Indeed, Glassdoor and more.
          </p>
        )}
        {searched && jobs.length === 0 && !loading && (
          <p className="mt-3 text-sm text-neutral-400">
            No listings found for those keywords. Try fewer or broader terms.
          </p>
        )}
        <ul className="mt-3 space-y-3">
          {jobs.map((job, i) => (
            <li key={i} className="rounded-lg border border-neutral-200 p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-snug">{job.title}</p>
                  <p className="mt-1 text-[13px] text-neutral-500">
                    {job.company} · {job.location}
                    {job.remote && (
                      <span className="ml-1.5 rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-800">
                        Remote
                      </span>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-neutral-400">
                    {[job.publisher, timeAgo(job.postedAt), job.employmentType?.toLowerCase()]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
                {job.applyLink && (
                  <a
                    href={job.applyLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-neutral-200 px-3 py-2 text-[13px] font-medium transition-colors hover:bg-neutral-50"
                  >
                    View ↗
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
});
