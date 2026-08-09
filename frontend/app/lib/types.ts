// Shared types between the API routes and the client UI.

export type ResumeSegment = {
  text: string;
  // "unchanged" = kept as-is, "added" = new ATS keyword/phrase to insert,
  // "removed" = weak phrasing the model suggests replacing.
  type: "unchanged" | "added" | "removed";
};

export type Strength = { point: string; detail: string };
export type Weakness = { point: string; suggestion: string };

// "full" = rewrite the resume + cover letter + gap analysis.
// "cover" = cover letter only; the resume fields come back empty.
export type AnalysisMode = "full" | "cover";

export type AnalysisResult = {
  mode: AnalysisMode;
  keywords: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  coverLetter: string;
  resumeSegments: ResumeSegment[];
  strengths: Strength[];
  weaknesses: Weakness[];
};
