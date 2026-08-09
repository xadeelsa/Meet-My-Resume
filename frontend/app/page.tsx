"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnalysisMode, AnalysisResult } from "./lib/types";
import { ResultsTabs } from "./components/ResultsTabs";
import { JobsFinder } from "./components/JobsFinder";

const STORE_KEY = "meetmyresume.session.v1";
const DOCX_KEY = "meetmyresume.docx.v1"; // original .docx bytes (base64), kept separately

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(((r.result as string).split(",")[1]) ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const ANALYZE_STAGES: Record<AnalysisMode, string[]> = {
  full: [
    "Reading your resume…",
    "Extracting job keywords…",
    "Writing your tailored cover letter…",
    "Optimizing your resume for ATS…",
    "Analyzing strengths & gaps…",
  ],
  cover: [
    "Reading your resume…",
    "Extracting job keywords…",
    "Writing your tailored cover letter…",
  ],
};

type Persisted = {
  resumeText: string;
  resumeFileName: string;
  jobText: string;
  jobMode: "paste" | "url";
  jobUrl: string;
  mode: AnalysisMode;
  result: AnalysisResult | null;
};

export default function Home() {
  const [resumeText, setResumeText] = useState("");
  const [resumeFileName, setResumeFileName] = useState("");
  const [jobText, setJobText] = useState("");
  const [jobMode, setJobMode] = useState<"paste" | "url">("paste");
  const [jobUrl, setJobUrl] = useState("");
  const [mode, setMode] = useState<AnalysisMode>("full");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  // Original .docx so we can edit it in place on download (null for PDF uploads).
  const [originalDocx, setOriginalDocx] = useState<{ base64: string; name: string } | null>(null);

  const [parsing, setParsing] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [stage, setStage] = useState(0);

  const [resumeError, setResumeError] = useState("");
  const [jobError, setJobError] = useState("");
  const [analyzeError, setAnalyzeError] = useState("");

  const [hydrated, setHydrated] = useState(false);
  const [view, setView] = useState<"tailor" | "jobs">("tailor");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- sessionStorage: load once, then persist on change -------------------
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as Persisted;
        setResumeText(s.resumeText ?? "");
        setResumeFileName(s.resumeFileName ?? "");
        setJobText(s.jobText ?? "");
        setJobMode(s.jobMode ?? "paste");
        setJobUrl(s.jobUrl ?? "");
        setMode(s.mode ?? "full");
        setResult(s.result ?? null);
      }
      const docxRaw = sessionStorage.getItem(DOCX_KEY);
      if (docxRaw) setOriginalDocx(JSON.parse(docxRaw));
    } catch {
      /* ignore corrupt session data */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const snapshot: Persisted = {
      resumeText,
      resumeFileName,
      jobText,
      jobMode,
      jobUrl,
      mode,
      result,
    };
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(snapshot));
    } catch {
      /* quota — non-fatal */
    }
  }, [hydrated, resumeText, resumeFileName, jobText, jobMode, jobUrl, mode, result]);

  // --- resume upload -------------------------------------------------------
  const uploadResume = useCallback(async (file: File) => {
    setResumeError("");
    const name = file.name.toLowerCase();
    const okType =
      name.endsWith(".pdf") ||
      name.endsWith(".docx") ||
      file.type === "application/pdf" ||
      file.type ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    if (!okType) {
      setResumeError("Unsupported file type. Please upload a PDF or DOCX.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setResumeError("File is too large. Please upload a resume under 10 MB.");
      return;
    }

    setParsing(true);
    setResult(null); // a new resume invalidates old results
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/parse-resume", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not parse the resume.");
      setResumeText(data.text);
      setResumeFileName(file.name);

      // Keep the original .docx so downloads can edit it in place (PDF can't be).
      const isDocx =
        name.endsWith(".docx") ||
        file.type ===
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      if (isDocx) {
        const docx = { base64: await fileToBase64(file), name: file.name };
        setOriginalDocx(docx);
        try {
          sessionStorage.setItem(DOCX_KEY, JSON.stringify(docx));
        } catch {
          /* too big for sessionStorage — keep in memory only */
        }
      } else {
        setOriginalDocx(null);
        sessionStorage.removeItem(DOCX_KEY);
      }
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : "Could not parse the resume.");
    } finally {
      setParsing(false);
    }
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files?.[0];
      if (file) uploadResume(file);
    },
    [uploadResume]
  );

  // --- job URL fetch -------------------------------------------------------
  const fetchJob = useCallback(async () => {
    setJobError("");
    try {
      new URL(jobUrl);
    } catch {
      setJobError("Please enter a valid URL (including https://).");
      return;
    }
    setFetching(true);
    setResult(null);
    try {
      const res = await fetch("/api/fetch-job", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: jobUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not fetch the job description.");
      setJobText(data.text);
    } catch (err) {
      setJobError(err instanceof Error ? err.message : "Could not fetch the job description.");
    } finally {
      setFetching(false);
    }
  }, [jobUrl]);

  // --- analyze -------------------------------------------------------------
  const analyze = useCallback(async () => {
    setAnalyzeError("");
    if (resumeText.trim().length < 30) {
      setAnalyzeError("Please upload a resume first.");
      return;
    }
    if (jobText.trim().length < 30) {
      setAnalyzeError("Please add a job description first.");
      return;
    }

    setAnalyzing(true);
    setStage(0);
    setResult(null);
    // ponytail: cosmetic stage ticker over a single request — real per-stage
    // streaming isn't worth an SSE pipeline for one AI call.
    const stages = ANALYZE_STAGES[mode];
    const ticker = setInterval(
      () => setStage((s) => Math.min(s + 1, stages.length - 1)),
      1600
    );
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, jobText, mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Analysis failed.");
      setResult(data as AnalysisResult);
      setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (err) {
      setAnalyzeError(err instanceof Error ? err.message : "Analysis failed.");
    } finally {
      clearInterval(ticker);
      setAnalyzing(false);
    }
  }, [resumeText, jobText, mode]);

  const resetAll = useCallback(() => {
    setResumeText("");
    setResumeFileName("");
    setJobText("");
    setJobUrl("");
    setMode("full");
    setResult(null);
    setResumeError("");
    setJobError("");
    setAnalyzeError("");
    setOriginalDocx(null);
    sessionStorage.removeItem(STORE_KEY);
    sessionStorage.removeItem(DOCX_KEY);
  }, []);

  const canAnalyze = resumeText.trim().length >= 30 && jobText.trim().length >= 30 && !analyzing;

  return (
    <div className="min-h-screen">
      <header className="border-b border-neutral-200">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-4 sm:px-6">
          <div className="flex items-center gap-6">
            <span className="text-[15px] font-semibold tracking-tight">MeetMyResume</span>
            <nav className="flex gap-4 text-sm">
              <button
                onClick={() => setView("tailor")}
                className={
                  view === "tailor"
                    ? "font-medium text-neutral-900"
                    : "text-neutral-400 transition-colors hover:text-neutral-900"
                }
              >
                Tailor
              </button>
              <button
                onClick={() => setView("jobs")}
                className={
                  view === "jobs"
                    ? "font-medium text-neutral-900"
                    : "text-neutral-400 transition-colors hover:text-neutral-900"
                }
              >
                Find jobs
              </button>
            </nav>
          </div>
          <span className="hidden items-center gap-1.5 text-xs text-neutral-500 sm:flex">
            <LockIcon />
            Private to this tab
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 pb-24 pt-12 sm:px-6 sm:pt-16">
        {view === "jobs" && <JobsFinder defaultKeywords={result?.keywords ?? []} />}

        <div className={view === "tailor" ? "" : "hidden"}>
        {/* Hero */}
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Make your resume fit the job.
          </h1>
          <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-neutral-500">
            Upload your resume and the job posting, then pick what you need: the full tailoring
            treatment, or just a cover letter.
          </p>
          <p className="mt-4 flex items-center gap-1.5 text-[13px] text-neutral-400">
            <LockIcon />
            Nothing is stored on a server — everything lives in this tab.
          </p>
        </div>

        {/* Step 1 — Resume */}
        <Step number="1" title="Your resume" done={!!resumeText}>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-6 py-10 text-center transition-colors hover:border-neutral-900 hover:bg-white"
          >
            <UploadIcon />
            <p className="mt-3 text-sm font-medium">
              {parsing ? "Reading your resume…" : "Drop your resume here, or tap to browse"}
            </p>
            <p className="mt-1 text-xs text-neutral-400">PDF or Word (.docx), up to 10 MB</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadResume(f);
                e.target.value = ""; // allow re-uploading the same file
              }}
            />
          </div>

          {resumeError && <ErrorLine>{resumeError}</ErrorLine>}

          {resumeText && (
            <div className="mt-5 animate-fade-in">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-emerald-600">
                  <CheckIcon />
                  {resumeFileName || "Resume loaded"}
                </span>
                <span className="text-xs text-neutral-400">
                  Editable — fix anything that parsed wrong
                </span>
              </div>
              <textarea
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                spellCheck={false}
                className="h-44 w-full resize-y rounded-lg border border-neutral-200 bg-white p-3.5 font-mono text-base leading-relaxed outline-none transition-colors focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 sm:text-xs"
              />
            </div>
          )}
        </Step>

        {/* Step 2 — Job */}
        <Step number="2" title="The job" done={jobText.trim().length >= 30}>
          <div className="mb-4 inline-flex rounded-lg bg-neutral-100 p-0.5 text-sm">
            <ToggleButton active={jobMode === "paste"} onClick={() => setJobMode("paste")}>
              Paste text
            </ToggleButton>
            <ToggleButton active={jobMode === "url"} onClick={() => setJobMode("url")}>
              From a URL
            </ToggleButton>
          </div>

          {jobMode === "url" && (
            <div className="mb-3 flex flex-col gap-2 sm:flex-row">
              <input
                type="url"
                value={jobUrl}
                onChange={(e) => setJobUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !fetching && fetchJob()}
                placeholder="https://company.com/careers/role"
                className="flex-1 rounded-lg border border-neutral-200 bg-white px-3.5 py-3 text-base outline-none transition-colors focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 sm:py-2.5 sm:text-sm"
              />
              <button
                onClick={fetchJob}
                disabled={fetching || !jobUrl}
                className="rounded-lg bg-neutral-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 sm:py-2.5"
              >
                {fetching ? "Fetching…" : "Fetch"}
              </button>
            </div>
          )}

          <textarea
            value={jobText}
            onChange={(e) => setJobText(e.target.value)}
            placeholder={
              jobMode === "url"
                ? "The extracted job description will appear here. You can edit it before analyzing."
                : "Paste the full job description here…"
            }
            className="h-44 w-full resize-y rounded-lg border border-neutral-200 bg-white p-3.5 text-base leading-relaxed outline-none transition-colors focus:border-neutral-400 focus:ring-2 focus:ring-neutral-900/5 sm:text-sm"
          />
          {jobError && <ErrorLine>{jobError}</ErrorLine>}
        </Step>

        {/* Step 3 — What to generate */}
        <Step number="3" title="What you want">
          <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="What to generate">
            <OptionCard
              active={mode === "full"}
              onClick={() => setMode("full")}
              title="Tailor my whole resume"
              description="Rewritten bullets you approve one by one, ATS keywords, strengths and gaps — and a cover letter."
            />
            <OptionCard
              active={mode === "cover"}
              onClick={() => setMode("cover")}
              title="Just a cover letter"
              description="A cover letter written for this role only. Quicker, and your resume is left alone."
            />
          </div>
        </Step>

        {/* Generate */}
        <div className="mt-12 border-t border-neutral-200 pt-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <button
              onClick={analyze}
              disabled={!canAnalyze}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-neutral-900 px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-30 sm:w-auto"
            >
              {analyzing ? (
                <>
                  <Spinner /> Working on it…
                </>
              ) : (
                <>
                  {mode === "cover" ? "Write my cover letter" : "Tailor my resume"}{" "}
                  <span aria-hidden>→</span>
                </>
              )}
            </button>
            {(resumeText || jobText || result) && !analyzing && (
              <button
                onClick={resetAll}
                className="text-[13px] text-neutral-400 underline-offset-4 hover:text-neutral-900 hover:underline"
              >
                Start over
              </button>
            )}
          </div>

          {analyzing && (
            <div className="mt-6 max-w-sm animate-fade-in">
              <p className="text-[13px] text-neutral-500">{ANALYZE_STAGES[mode][stage]}</p>
              <div className="mt-2 h-0.5 w-full rounded-full bg-neutral-100">
                <div
                  className="h-0.5 rounded-full bg-neutral-900 transition-all duration-700 ease-out"
                  style={{ width: `${((stage + 1) / ANALYZE_STAGES[mode].length) * 100}%` }}
                />
              </div>
            </div>
          )}

          {analyzeError && <ErrorLine>{analyzeError}</ErrorLine>}
        </div>

        {/* Results */}
        {result && (
          <div id="results" className="mt-14 animate-fade-in scroll-mt-6">
            <ResultsTabs result={result} originalDocx={originalDocx} />
          </div>
        )}
        </div>
      </main>

      <footer className="border-t border-neutral-200 py-8 text-center text-xs text-neutral-400">
        MeetMyResume — processed in memory, never stored.
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- helpers */

function Step({
  number,
  title,
  done,
  children,
}: {
  number: string;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-12 border-t border-neutral-200 pt-8">
      <div className="mb-5 flex items-end justify-between">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
            Step {number}
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight">{title}</h2>
        </div>
        {done && (
          <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
            <CheckIcon /> Done
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function ToggleButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-md px-3.5 py-1.5 font-medium transition-all ${
        active
          ? "bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200"
          : "text-neutral-500 hover:text-neutral-900"
      }`}
    >
      {children}
    </button>
  );
}

function OptionCard({
  active,
  onClick,
  title,
  description,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`rounded-lg border bg-white p-4 text-left transition-colors ${
        active
          ? "border-neutral-900 ring-1 ring-neutral-900"
          : "border-neutral-200 hover:border-neutral-400"
      }`}
    >
      <span className="flex items-center gap-2">
        <span
          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
            active ? "border-neutral-900" : "border-neutral-300"
          }`}
        >
          {active && <span className="h-2 w-2 rounded-full bg-neutral-900" />}
        </span>
        <span className="text-sm font-medium">{title}</span>
      </span>
      <span className="mt-2 block text-[13px] leading-relaxed text-neutral-500">
        {description}
      </span>
    </button>
  );
}

function ErrorLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-3 flex items-center gap-1.5 text-sm text-red-600" role="alert">
      <WarnIcon />
      {children}
    </p>
  );
}

function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg className={`h-4 w-4 animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.4 0 0 5.4 0 12h4z" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 018 0v4" />
    </svg>
  );
}

function UploadIcon() {
  return (
    <svg className="h-6 w-6 text-neutral-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
      <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

function WarnIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <path d="M12 9v4m0 4h.01M10.3 3.9l-8 14A2 2 0 004 21h16a2 2 0 001.7-3l-8-14a2 2 0 00-3.4 0z" />
    </svg>
  );
}
