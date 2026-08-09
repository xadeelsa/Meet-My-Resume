"use client";

import { memo, useEffect, useMemo, useState } from "react";
import type { AnalysisResult, ResumeSegment } from "../lib/types";
import { annotate, type Token } from "../lib/diff";
import { applyEditsToDocx, type DocxEdit } from "../lib/docxedit";

type Edit = Exclude<Token, { kind: "text" }>;
type OriginalDocx = { base64: string; name: string };

type Tab = "cover" | "resume" | "swot";

const TABS: { id: Tab; label: string }[] = [
  { id: "cover", label: "Cover letter" },
  { id: "resume", label: "Resume edits" },
  { id: "swot", label: "Strengths & gaps" },
];

export const ResultsTabs = memo(function ResultsTabs({
  result,
  originalDocx,
}: {
  result: AnalysisResult;
  originalDocx: OriginalDocx | null;
}) {
  const [tab, setTab] = useState<Tab>("cover");

  // A cover-letter-only run has nothing to show in the other two tabs.
  const tabs = result.mode === "cover" ? TABS.filter((t) => t.id === "cover") : TABS;
  const active = tabs.some((t) => t.id === tab) ? tab : "cover";

  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
        Results
      </p>

      {/* Underline tabs — horizontally swipeable on small screens */}
      {tabs.length > 1 && (
        <div
          className="no-scrollbar mt-3 flex gap-6 overflow-x-auto border-b border-neutral-200"
          role="tablist"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={active === t.id}
              onClick={() => setTab(t.id)}
              className={`relative whitespace-nowrap pb-3 text-sm transition-colors ${
                active === t.id
                  ? "font-medium text-neutral-900"
                  : "text-neutral-500 hover:text-neutral-900"
              }`}
            >
              {t.label}
              {active === t.id && (
                <span className="absolute inset-x-0 -bottom-px h-0.5 bg-neutral-900" />
              )}
            </button>
          ))}
        </div>
      )}

      <div className="pt-6">
        {active === "cover" && <CoverLetter text={result.coverLetter} />}
        {active === "resume" && (
          <OptimizedResume
            segments={result.resumeSegments}
            matched={result.matchedKeywords}
            missing={result.missingKeywords}
            originalDocx={originalDocx}
          />
        )}
        {active === "swot" && (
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
      <SectionHeader
        title="Tailored cover letter"
        copyText={text}
        downloadText={text}
        downloadName="cover-letter.docx"
      />
      <article className="mt-4 whitespace-pre-wrap rounded-lg border border-neutral-200 p-5 text-sm leading-7 sm:p-6 sm:text-[15px]">
        {text || "No cover letter was generated."}
      </article>
    </div>
  );
}

/* ------------------------------------------------------- optimized resume */

function OptimizedResume({
  segments,
  matched,
  missing,
  originalDocx,
}: {
  segments: ResumeSegment[];
  matched: string[];
  missing: string[];
  originalDocx: OriginalDocx | null;
}) {
  const tokens = useMemo(() => annotate(segments), [segments]);
  const edits = useMemo(
    () => tokens.filter((t): t is Edit => t.kind !== "text"),
    [tokens]
  );

  // Which suggestions the user has accepted. Default: none — the user opts in,
  // so we never change their resume without asking.
  const [accepted, setAccepted] = useState<boolean[]>(() => edits.map(() => false));
  useEffect(() => setAccepted(edits.map(() => false)), [edits]);

  const [downloadNote, setDownloadNote] = useState("");
  useEffect(() => setDownloadNote(""), [accepted]);

  const acceptedCount = accepted.filter(Boolean).length;
  const setOne = (i: number, val: boolean) =>
    setAccepted((a) => a.map((x, idx) => (idx === i ? val : x)));
  const setAll = (val: boolean) => setAccepted(edits.map(() => val));

  // Accepted edits mapped for in-place .docx patching (additions can't be placed).
  const docxEdits = useMemo<DocxEdit[]>(() => {
    const out: DocxEdit[] = [];
    edits.forEach((e, i) => {
      if (!accepted[i]) return;
      if (e.kind === "replace") out.push({ find: e.oldText, replace: e.newText });
      else if (e.kind === "delete") out.push({ find: e.oldText, replace: "" });
    });
    return out;
  }, [edits, accepted]);
  const skippedAdds = edits.filter((e, i) => accepted[i] && e.kind === "add").length;

  // Plain-text resume reflecting the user's current choices (used by Copy).
  const finalText = useMemo(() => {
    let e = -1;
    return tokens
      .map((t) => {
        if (t.kind === "text") return t.text;
        e++;
        const on = accepted[e];
        if (t.kind === "replace") return on ? t.newText : t.oldText;
        if (t.kind === "add") return on ? t.newText : "";
        return on ? "" : t.oldText; // delete
      })
      .join("");
  }, [tokens, accepted]);

  if (edits.length === 0) {
    return (
      <div>
        <SectionHeader
          title="Optimized resume"
          copyText={finalText}
          downloadText={finalText}
          downloadName="resume.docx"
        />
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          No edits were suggested for this run — this is likely a cached older result. Tap{" "}
          <span className="font-medium">Tailor my resume</span> again to regenerate.
        </p>
      </div>
    );
  }

  return (
    <div>
      <SectionHeader
        title="Review the suggested edits"
        copyText={finalText}
        downloadText={originalDocx ? undefined : finalText}
        downloadName="resume.docx"
        extra={
          originalDocx ? (
            <EditDocxButton
              originalDocx={originalDocx}
              edits={docxEdits}
              skippedAdds={skippedAdds}
              onDone={setDownloadNote}
            />
          ) : undefined
        }
      />
      <p className="mt-2 text-[13px] leading-relaxed text-neutral-500">
        {originalDocx ? (
          <>
            Download edits your original{" "}
            <span className="font-medium text-neutral-700">{originalDocx.name}</span> in place,
            keeping its formatting.
          </>
        ) : (
          <>Your resume was a PDF, so Download produces a clean new .docx of the accepted text.</>
        )}
      </p>
      {downloadNote && (
        <p className="mt-2 text-[13px] font-medium text-neutral-600">{downloadNote}</p>
      )}

      {/* Accept controls */}
      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-sm text-neutral-500">
          <span className="font-semibold tabular-nums text-neutral-900">
            {acceptedCount}/{edits.length}
          </span>{" "}
          accepted
        </p>
        <div className="flex gap-2">
          <button
            onClick={() => setAll(true)}
            className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-neutral-50"
          >
            Accept all
          </button>
          <button
            onClick={() => setAll(false)}
            className="rounded-md border border-neutral-200 px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-neutral-50"
          >
            Reset
          </button>
        </div>
        <span className="text-xs text-neutral-400">
          Copy &amp; download use only what you accept.
        </span>
      </div>

      {(matched.length > 0 || missing.length > 0) && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <KeywordBox title="Already in your resume" tone="green" words={matched} />
          <KeywordBox title="Missing from your resume" tone="amber" words={missing} />
        </div>
      )}

      <div className="mt-6 space-y-3">
        {edits.map((ed, i) => (
          <EditCard
            key={i}
            index={i}
            edit={ed}
            accepted={accepted[i]}
            onAccept={() => setOne(i, true)}
            onReject={() => setOne(i, false)}
          />
        ))}
      </div>

      <div className="mt-10">
        <p className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
          Final resume
        </p>
        <p className="mt-1 text-[13px] text-neutral-500">Reflects your choices above.</p>
        <div className="mt-3 whitespace-pre-wrap rounded-lg border border-neutral-200 bg-neutral-50 p-5 font-mono text-xs leading-relaxed sm:p-6">
          <ResumePreview tokens={tokens} accepted={accepted} />
        </div>
      </div>
    </div>
  );
}

function ResumePreview({ tokens, accepted }: { tokens: Token[]; accepted: boolean[] }) {
  let e = -1;
  return (
    <>
      {tokens.map((t, idx) => {
        if (t.kind === "text") return <span key={idx}>{t.text}</span>;
        e++;
        const on = accepted[e];
        const green = "rounded-sm bg-emerald-100/70 px-0.5 text-emerald-950";
        if (t.kind === "replace")
          return on ? (
            <span key={idx} className={green}>
              {t.newText}
            </span>
          ) : (
            <span key={idx}>{t.oldText}</span>
          );
        if (t.kind === "add")
          return on ? (
            <span key={idx} className={green}>
              {t.newText}
            </span>
          ) : null;
        // delete
        return on ? null : <span key={idx}>{t.oldText}</span>;
      })}
    </>
  );
}

function EditCard({
  index,
  edit,
  accepted,
  onAccept,
  onReject,
}: {
  index: number;
  edit: Edit;
  accepted: boolean;
  onAccept: () => void;
  onReject: () => void;
}) {
  const label =
    edit.kind === "replace" ? "Rewrite" : edit.kind === "add" ? "Addition" : "Removal";
  return (
    <div
      className={`rounded-lg border bg-white p-4 transition-colors sm:p-5 ${
        accepted ? "border-neutral-900" : "border-neutral-200"
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-widest text-neutral-400">
          Edit {index + 1} · {label}
        </span>
        {accepted && (
          <span className="flex items-center gap-1 text-xs font-medium text-emerald-600">
            <CheckIcon /> Accepted
          </span>
        )}
      </div>

      {edit.kind !== "add" && (
        <div className="mb-3">
          <p className="mb-1 text-[11px] font-medium uppercase tracking-widest text-neutral-400">
            Yours
          </p>
          <p className="text-sm leading-relaxed text-neutral-400 line-through decoration-neutral-300">
            {edit.oldText.trim()}
          </p>
        </div>
      )}
      {edit.kind !== "delete" && (
        <div>
          <p className="mb-1 text-[11px] font-medium uppercase tracking-widest text-neutral-400">
            {edit.kind === "add" ? "Suggested addition" : "Suggested"}
          </p>
          <p className="border-l-2 border-emerald-500 pl-3 text-sm leading-relaxed">
            {edit.newText.trim()}
          </p>
        </div>
      )}

      <div className="mt-4 flex w-full overflow-hidden rounded-lg border border-neutral-200 sm:inline-flex sm:w-auto">
        <button
          onClick={onAccept}
          className={`flex-1 px-4 py-2.5 text-[13px] font-medium transition-colors sm:flex-none sm:py-2 ${
            accepted
              ? "bg-neutral-900 text-white"
              : "bg-white text-neutral-600 hover:bg-neutral-50"
          }`}
        >
          Accept
        </button>
        <button
          onClick={onReject}
          className={`flex-1 border-l border-neutral-200 px-4 py-2.5 text-[13px] font-medium transition-colors sm:flex-none sm:py-2 ${
            !accepted
              ? "bg-neutral-900 text-white"
              : "bg-white text-neutral-600 hover:bg-neutral-50"
          }`}
        >
          Keep mine
        </button>
      </div>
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
      ? "bg-emerald-50 text-emerald-800"
      : "bg-amber-50 text-amber-800";
  return (
    <div>
      <p className="mb-2 text-[11px] font-medium uppercase tracking-widest text-neutral-400">
        {title}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {words.map((w, i) => (
          <span key={i} className={`rounded-md px-2 py-1 text-xs font-medium ${chip}`}>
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
    <div className="grid gap-10 md:grid-cols-2 md:gap-8">
      <div>
        <h3 className="mb-4 text-base font-semibold tracking-tight">
          Where you&rsquo;re strong
        </h3>
        <ul className="space-y-5">
          {strengths.length === 0 && <Empty>No strengths returned.</Empty>}
          {strengths.map((s, i) => (
            <li key={i} className="border-l-2 border-emerald-500 pl-4">
              <p className="text-sm font-medium">{s.point}</p>
              {s.detail && (
                <p className="mt-1 text-sm leading-relaxed text-neutral-500">{s.detail}</p>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-4 text-base font-semibold tracking-tight">Where the gaps are</h3>
        <ul className="space-y-5">
          {weaknesses.length === 0 && <Empty>No gaps returned.</Empty>}
          {weaknesses.map((w, i) => (
            <li key={i} className="border-l-2 border-amber-500 pl-4">
              <p className="text-sm font-medium">{w.point}</p>
              {w.suggestion && (
                <p className="mt-1 text-sm leading-relaxed text-neutral-500">
                  <span className="font-medium text-neutral-700">Try: </span>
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

function SectionHeader({
  title,
  copyText,
  downloadText,
  downloadName,
  extra,
}: {
  title: string;
  copyText: string;
  downloadText?: string;
  downloadName?: string;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
        {extra}
        {downloadText !== undefined && (
          <DownloadDocxButton text={downloadText} fileName={downloadName ?? "document.docx"} />
        )}
        <CopyButton text={copyText} />
      </div>
    </div>
  );
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

const DownloadIcon = () => (
  <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
    <path d="M12 3v12m0 0l-4-4m4 4l4-4" />
    <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
  </svg>
);

const actionBtnClass =
  "inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-[13px] font-medium transition-colors hover:bg-neutral-50 disabled:opacity-50";

// Generates a fresh .docx from plain text (used for cover letters and PDF-sourced resumes).
function DownloadDocxButton({ text, fileName }: { text: string; fileName: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        try {
          // Built in the browser so content never leaves the session; lazy-loaded.
          const { Document, Packer, Paragraph, TextRun } = await import("docx");
          const doc = new Document({
            sections: [
              {
                children: text
                  .split("\n")
                  .map((line) => new Paragraph({ children: line ? [new TextRun(line)] : [] })),
              },
            ],
          });
          downloadBlob(await Packer.toBlob(doc), fileName);
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy}
      className={actionBtnClass}
    >
      <DownloadIcon />
      {busy ? "Preparing…" : "Download .docx"}
    </button>
  );
}

// Edits the user's original .docx in place (preserving formatting) with accepted edits.
function EditDocxButton({
  originalDocx,
  edits,
  skippedAdds,
  onDone,
}: {
  originalDocx: OriginalDocx;
  edits: DocxEdit[];
  skippedAdds: number;
  onDone: (note: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      onClick={async () => {
        setBusy(true);
        onDone("");
        try {
          const bytes = Uint8Array.from(atob(originalDocx.base64), (c) => c.charCodeAt(0));
          const { blob, applied, unmatched } = await applyEditsToDocx(bytes, edits);
          downloadBlob(blob, originalDocx.name.replace(/\.docx$/i, "") + "-optimized.docx");
          const parts = [`Applied ${applied} of ${edits.length} accepted edits to your file`];
          if (unmatched.length) parts.push(`${unmatched.length} couldn’t be matched`);
          if (skippedAdds)
            parts.push(`${skippedAdds} new line${skippedAdds > 1 ? "s" : ""} not placed (add manually)`);
          onDone(parts.join(" · ") + ".");
        } catch {
          onDone("Couldn’t edit the file — use Copy or the plain download instead.");
        } finally {
          setBusy(false);
        }
      }}
      disabled={busy || edits.length === 0}
      className={actionBtnClass}
    >
      <DownloadIcon />
      {busy ? "Editing…" : "Download edited .docx"}
    </button>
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
      className={actionBtnClass}
    >
      {copied ? (
        <>
          <svg className="h-4 w-4 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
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

function CheckIcon() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <li className="text-sm text-neutral-400">{children}</li>;
}
