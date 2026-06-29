"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AnalysisResult } from "./lib/types";
import { ResultsTabs } from "./components/ResultsTabs";

const STORE_KEY = "meetmyresume.session.v1";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const ANALYZE_STAGES = [
  "Reading your resume…",
  "Extracting job keywords…",
  "Writing your tailored cover letter…",
  "Optimizing your resume for ATS…",
  "Analyzing strengths & gaps…",
];

type Persisted = {
  resumeText: string;
  resumeFileName: string;
  jobText: string;
  jobMode: "paste" | "url";
  jobUrl: string;
  result: AnalysisResult | null;
};

export default function Home() {
  const [resumeText, setResumeText] = useState("");
  const [resumeFileName, setResumeFileName] = useState("");
  const [jobText, setJobText] = useState("");
  const [jobMode, setJobMode] = useState<"paste" | "url">("paste");
  const [jobUrl, setJobUrl] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const [parsing, setParsing] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [stage, setStage] = useState(0);

  const [resumeError, setResumeError] = useState("");
  const [jobError, setJobError] = useState("");
  const [analyzeError, setAnalyzeError] = useState("");

  const [hydrated, setHydrated] = useState(false);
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
        setResult(s.result ?? null);
      }
    } catch {
      /* ignore corrupt session data */
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const snapshot: Persisted = { resumeText, resumeFileName, jobText, jobMode, jobUrl, result };
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(snapshot));
    } catch {
      /* quota — non-fatal */
    }
  }, [hydrated, resumeText, resumeFileName, jobText, jobMode, jobUrl, result]);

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
    // streaming isn't worth an SSE pipeline for one Gemini call.
    const ticker = setInterval(
      () => setStage((s) => Math.min(s + 1, ANALYZE_STAGES.length - 1)),
      1600
    );
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, jobText }),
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
  }, [resumeText, jobText]);

  const resetAll = useCallback(() => {
    setResumeText("");
    setResumeFileName("");
    setJobText("");
    setJobUrl("");
    setResult(null);
    setResumeError("");
    setJobError("");
    setAnalyzeError("");
    sessionStorage.removeItem(STORE_KEY);
  }, []);

  const canAnalyze = resumeText.trim().length >= 30 && jobText.trim().length >= 30 && !analyzing;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              M
            </div>
            <span className="text-lg font-semibold tracking-tight text-slate-900">
              MeetMyResume
            </span>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600 sm:flex">
            <LockIcon />
            Private to your session
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="mb-8">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            Tailor your resume to any job
          </h1>
          <p className="mt-2 max-w-2xl text-slate-600">
            Upload your resume and a job description. Get a tailored cover letter, an ATS-optimized
            resume with highlighted edits, and an honest strengths &amp; weaknesses breakdown.
          </p>
          <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-500">
            <LockIcon />
            Your data is never stored on a server. Everything lives in this browser session only.
          </p>
        </div>

        {/* Step 1 — Resume */}
        <Card step={1} title="Upload your resume" done={!!resumeText}>
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={onDrop}
            onClick={() => fileInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/40"
          >
            <UploadIcon />
            <p className="mt-2 text-sm font-medium text-slate-700">
              {parsing ? "Parsing resume…" : "Drop your resume here, or click to browse"}
            </p>
            <p className="mt-1 text-xs text-slate-500">PDF or DOCX, up to 10 MB</p>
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
            <div className="mt-4 animate-fade-in">
              <div className="mb-2 flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                  <CheckIcon />
                  Parsed preview{resumeFileName ? ` · ${resumeFileName}` : ""}
                </label>
                <span className="text-xs text-slate-400">Editable — fix anything that parsed wrong</span>
              </div>
              <textarea
                value={resumeText}
                onChange={(e) => setResumeText(e.target.value)}
                spellCheck={false}
                className="h-44 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>
          )}
        </Card>

        {/* Step 2 — Job */}
        <Card step={2} title="Add the job description" done={jobText.trim().length >= 30}>
          <div className="mb-3 inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-sm">
            <ToggleButton active={jobMode === "paste"} onClick={() => setJobMode("paste")}>
              Paste text
            </ToggleButton>
            <ToggleButton active={jobMode === "url"} onClick={() => setJobMode("url")}>
              Enter URL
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
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
              <button
                onClick={fetchJob}
                disabled={fetching || !jobUrl}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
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
            className="h-44 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-800 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
          {jobError && <ErrorLine>{jobError}</ErrorLine>}
        </Card>

        {/* Generate */}
        <div className="mt-6 flex flex-col items-start gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={analyze}
              disabled={!canAnalyze}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {analyzing ? <Spinner /> : <SparkleIcon />}
              {analyzing ? "Analyzing…" : "Analyze & generate"}
            </button>
            {(resumeText || jobText || result) && (
              <button
                onClick={resetAll}
                className="text-sm font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
              >
                Clear everything
              </button>
            )}
          </div>

          {analyzing && (
            <div className="w-full max-w-md animate-fade-in rounded-lg border border-indigo-100 bg-indigo-50 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-indigo-900">
                <Spinner className="text-indigo-600" />
                {ANALYZE_STAGES[stage]}
              </div>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-700 ease-out"
                  style={{ width: `${((stage + 1) / ANALYZE_STAGES.length) * 100}%` }}
                />
              </div>
            </div>
          )}

          {analyzeError && <ErrorLine>{analyzeError}</ErrorLine>}
        </div>

        {/* Results */}
        {result && (
          <div id="results" className="mt-10 animate-fade-in">
            <ResultsTabs result={result} />
          </div>
        )}
      </main>

      <footer className="border-t border-slate-200 py-6 text-center text-sm text-slate-400">
        MeetMyResume · Processed in-memory, stored only in your browser session.
      </footer>
    </div>
  );
}

/* ---------------------------------------------------------------- helpers */

function Card({
  step,
  title,
  done,
  children,
}: {
  step: number;
  title: string;
  done?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-center gap-3">
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
            done ? "bg-green-100 text-green-700" : "bg-indigo-100 text-indigo-700"
          }`}
        >
          {done ? <CheckIcon /> : step}
        </span>
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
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
      className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
        active ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
      }`}
    >
      {children}
    </button>
  );
}

function ErrorLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-2 flex items-center gap-1.5 text-sm text-red-600" role="alert">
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
    <svg className="h-8 w-8 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M12 16V4m0 0l-4 4m4-4l4 4" />
      <path d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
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

function SparkleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 2l1.9 4.9L19 9l-5.1 2.1L12 16l-1.9-4.9L5 9l5.1-2.1L12 2z" />
    </svg>
  );
}
