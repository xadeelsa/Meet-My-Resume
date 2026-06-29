"use client";

import { memo, useMemo, useState } from "react";
import type { AnalysisResult, ResumeSegment } from "../lib/types";

type Tab = "cover" | "resume" | "swot";

const TABS: { id: Tab; label: string }[] = [
  { id: "cover", label: "Cover Letter" },
  { id: "resume", label: "Optimized Resume" },
  { id: "swot", label: "Strengths & Weaknesses" },
];

export const ResultsTabs = memo(function ResultsTabs({ result }: { result: AnalysisResult }) {
  const [tab, setTab] = useState<Tab>("cover");

  // The plain-text optimized resume = everything except "removed" segments.
  const optimizedResumeText = useMemo(
    () =>
      result.resumeSegments
        .filter((s) => s.type !== "removed")
        .map((s) => s.text)
        .join(""),
    [result.resumeSegments]
  );

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap gap-1 border-b border-slate-200 p-2" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.id
                ? "bg-indigo-600 text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-5 sm:p-6">
        {tab === "cover" && <CoverLetter text={result.coverLetter} />}
        {tab === "resume" && (
          <OptimizedResume
            segments={result.resumeSegments}
            copyText={optimizedResumeText}
            matched={result.matchedKeywords}
            missing={result.missingKeywords}
          />
        )}
        {tab === "swot" && (
          <Swot strengths={result.strengths} weaknesses={result.weaknesses} />
        )}
      </div>
    </div>
  );
});

/* ---------------------------------------------------------- cover letter */

function CoverLetter({ text }: { text: string }) {
  return (
    <div>
      <SectionHeader title="Tailored cover letter" copyText={text} />
      <article className="mt-4 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-5 text-[15px] leading-7 text-slate-800">
        {text || "No cover letter was generated."}
      </article>
    </div>
  );
}

/* ------------------------------------------------------- optimized resume */

function OptimizedResume({
  segments,
  copyText,
  matched,
  missing,
}: {
  segments: ResumeSegment[];
  copyText: string;
  matched: string[];
  missing: string[];
}) {
  return (
    <div>
      <SectionHeader title="ATS-optimized resume" copyText={copyText} />

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 rounded bg-green-100 ring-1 ring-green-300" />
          Added keywords
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3 w-4 rounded bg-red-50 ring-1 ring-red-200" />
          Suggested replacement
        </span>
      </div>

      {(matched.length > 0 || missing.length > 0) && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <KeywordBox title="Already in your resume" tone="green" words={matched} />
          <KeywordBox title="Were missing (now added)" tone="amber" words={missing} />
        </div>
      )}

      <div className="mt-4 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-5 font-mono text-[13px] leading-relaxed text-slate-800">
        {segments.map((seg, i) => {
          if (seg.type === "added") {
            return (
              <span key={i} className="rounded bg-green-100 px-0.5 text-green-900 ring-1 ring-green-300">
                {seg.text}
              </span>
            );
          }
          if (seg.type === "removed") {
            return (
              <span key={i} className="rounded bg-red-50 px-0.5 text-red-400 line-through decoration-red-300">
                {seg.text}
              </span>
            );
          }
          return <span key={i}>{seg.text}</span>;
        })}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        Copy uses the optimized text (additions kept, struck-through phrases dropped).
      </p>
    </div>
  );
}

function KeywordBox({
  title,
  tone,
  words,
}: {
  title: string;
  tone: "green" | "amber";
  words: string[];
}) {
  if (words.length === 0) return null;
  const chip =
    tone === "green"
      ? "bg-green-50 text-green-700 ring-green-200"
      : "bg-amber-50 text-amber-700 ring-amber-200";
  return (
    <div className="rounded-lg border border-slate-200 p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {words.map((w, i) => (
          <span key={i} className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${chip}`}>
            {w}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------- strengths & weaknesses */

function Swot({
  strengths,
  weaknesses,
}: {
  strengths: AnalysisResult["strengths"];
  weaknesses: AnalysisResult["weaknesses"];
}) {
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-green-700">
          <Dot className="bg-green-500" /> Strengths
        </h3>
        <ul className="space-y-3">
          {strengths.length === 0 && <Empty>No strengths returned.</Empty>}
          {strengths.map((s, i) => (
            <li key={i} className="rounded-lg border border-green-200 bg-green-50/60 p-3">
              <p className="text-sm font-semibold text-slate-900">{s.point}</p>
              {s.detail && <p className="mt-1 text-sm text-slate-600">{s.detail}</p>}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-amber-700">
          <Dot className="bg-amber-500" /> Weaknesses & gaps
        </h3>
        <ul className="space-y-3">
          {weaknesses.length === 0 && <Empty>No gaps returned.</Empty>}
          {weaknesses.map((w, i) => (
            <li key={i} className="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
              <p className="text-sm font-semibold text-slate-900">{w.point}</p>
              {w.suggestion && (
                <p className="mt-1 text-sm text-slate-600">
                  <span className="font-medium text-amber-700">Suggestion: </span>
                  {w.suggestion}
                </p>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- shared */

function SectionHeader({ title, copyText }: { title: string; copyText: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <CopyButton text={copyText} />
    </div>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard blocked — no-op */
        }
      }}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
    >
      {copied ? (
        <>
          <svg className="h-4 w-4 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M5 13l4 4L19 7" />
          </svg>
          Copied
        </>
      ) : (
        <>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M5 15V5a2 2 0 012-2h10" />
          </svg>
          Copy
        </>
      )}
    </button>
  );
}

function Dot({ className }: { className: string }) {
  return <span className={`inline-block h-2 w-2 rounded-full ${className}`} />;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <li className="text-sm text-slate-400">{children}</li>;
}
