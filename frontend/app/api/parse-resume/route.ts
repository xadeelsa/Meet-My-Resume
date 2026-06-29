import { NextResponse } from "next/server";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import { collapseWhitespace } from "@/app/lib/extract";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected a file upload." }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "File is too large. Please upload a resume under 10 MB." },
      { status: 413 }
    );
  }

  const name = file.name.toLowerCase();
  const isPdf = file.type === "application/pdf" || name.endsWith(".pdf");
  const isDocx =
    file.type ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx");

  if (!isPdf && !isDocx) {
    return NextResponse.json(
      { error: "Unsupported file type. Please upload a PDF or DOCX." },
      { status: 415 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());

  let text = "";
  try {
    if (isPdf) {
      const parser = new PDFParse({ data: new Uint8Array(buf) });
      try {
        const result = await parser.getText();
        text = result.text;
      } finally {
        await parser.destroy();
      }
    } else {
      const result = await mammoth.extractRawText({ buffer: buf });
      text = result.value;
    }
  } catch (err) {
    console.error("resume parse failed:", err);
    return NextResponse.json(
      { error: "Could not read that file — it may be corrupted or password-protected." },
      { status: 422 }
    );
  }

  text = collapseWhitespace(text);
  if (text.length < 30) {
    return NextResponse.json(
      {
        error:
          "Almost no text was found. If this is a scanned/image-only PDF, please upload a text-based resume.",
      },
      { status: 422 }
    );
  }

  return NextResponse.json({ text });
}
