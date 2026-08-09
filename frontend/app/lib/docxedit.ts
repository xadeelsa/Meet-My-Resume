// Edit an uploaded .docx IN PLACE: swap accepted weak bullets for their rewrites
// while preserving the document's original formatting. We only change the TEXT
// inside matched paragraphs — styles, bullets, fonts, sections stay untouched.
//
// ponytail: paragraph-level match + replace, not general mid-run surgery. Works
// because each edit's `find` is a whole bullet we already extracted. A replaced
// paragraph takes its first run's formatting; good enough for resume bullets.

export type DocxEdit = { find: string; replace: string }; // replace "" = delete the line

const norm = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

function decodeXml(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}
function encodeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Visible text of a single <w:p>…</w:p> (concatenated <w:t> nodes). */
export function paragraphText(pXml: string): string {
  return [...pXml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)]
    .map((m) => decodeXml(m[1]))
    .join("");
}

/** Put `newText` into the paragraph's first <w:t>, empty the rest (keeps formatting). */
function setParagraphText(pXml: string, newText: string): string {
  let first = true;
  return pXml.replace(
    /(<w:t\b)([^>]*)(>)([\s\S]*?)(<\/w:t>)/g,
    (_full, open, attrs, gt, _body, close) => {
      if (first) {
        first = false;
        const a = /xml:space=/.test(attrs) ? attrs : `${attrs} xml:space="preserve"`;
        return `${open}${a}${gt}${encodeXml(newText)}${close}`;
      }
      return `${open}${attrs}${gt}${close}`;
    }
  );
}

/**
 * Apply edits to a word/document.xml string. Each edit matches the first not-yet-used
 * paragraph whose normalized text equals (or contains) the edit's `find`.
 */
export function patchDocumentXml(
  xml: string,
  edits: DocxEdit[]
): { xml: string; applied: number; unmatched: DocxEdit[] } {
  const pending = edits.map((e) => ({ ...e, done: false }));
  let applied = 0;

  const patched = xml.replace(/<w:p\b[\s\S]*?<\/w:p>/g, (p) => {
    const full = paragraphText(p);
    const text = norm(full);
    if (!text) return p;
    for (const e of pending) {
      if (e.done) continue;
      const f = norm(e.find);
      if (!f) continue;
      if (text === f) {
        e.done = true;
        applied++;
        return setParagraphText(p, e.replace);
      }
      if (text.includes(f)) {
        e.done = true;
        applied++;
        if (e.replace === "") return setParagraphText(p, "");
        // substring rewrite: swap inside the full paragraph text
        const re = new RegExp(escapeRegExp(e.find.trim()), "i");
        return setParagraphText(p, full.replace(re, e.replace));
      }
    }
    return p;
  });

  return { xml: patched, applied, unmatched: pending.filter((e) => !e.done) };
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Browser/Node: load the original .docx bytes, patch word/document.xml, re-zip.
 * Returns the new file as a Blob plus how many edits matched.
 */
export async function applyEditsToDocx(
  data: ArrayBuffer | Uint8Array,
  edits: DocxEdit[]
): Promise<{ blob: Blob; applied: number; unmatched: DocxEdit[] }> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new Error("Not a valid .docx (missing word/document.xml).");
  const xml = await docFile.async("string");
  const { xml: patched, applied, unmatched } = patchDocumentXml(xml, edits);
  zip.file("word/document.xml", patched);
  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  return { blob, applied, unmatched };
}
