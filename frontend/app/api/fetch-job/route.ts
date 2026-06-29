import { NextResponse } from "next/server";
import { htmlToJobText } from "@/app/lib/extract";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(req: Request) {
  let url: string;
  try {
    ({ url } = await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json({ error: "That doesn't look like a valid URL." }, { status: 400 });
  }
  // ponytail: protocol allowlist only. Single-user local tool, so no private-IP
  // SSRF filtering — add it if this is ever exposed to untrusted users.
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return NextResponse.json({ error: "Only http(s) URLs are supported." }, { status: 400 });
  }

  let html: string;
  try {
    const res = await fetch(parsed, {
      headers: {
        // Some job boards 403 requests without a browser-ish UA.
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: `Couldn't fetch the page (HTTP ${res.status}). Try pasting the text instead.` },
        { status: 502 }
      );
    }
    html = (await res.text()).slice(0, 2_000_000); // cap at ~2 MB of HTML
  } catch (err) {
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    return NextResponse.json(
      {
        error: timedOut
          ? "The page took too long to load. Try pasting the text instead."
          : "Couldn't reach that URL. Try pasting the job description instead.",
      },
      { status: 502 }
    );
  }

  const text = htmlToJobText(html);
  if (text.length < 50) {
    return NextResponse.json(
      { error: "Couldn't extract a job description from that page. Please paste the text instead." },
      { status: 422 }
    );
  }

  // Keep the preview/AI input bounded.
  return NextResponse.json({ text: text.slice(0, 20000) });
}
