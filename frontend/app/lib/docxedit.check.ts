// Runnable self-check (no framework): part of `npm run selfcheck`.
import assert from "node:assert";
import { paragraphText, patchDocumentXml } from "./docxedit.ts";

const para = (text: string) =>
  `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>${text}</w:t></w:r></w:p>`;

// paragraphText concatenates <w:t> nodes (incl. split runs)
assert.equal(
  paragraphText(`<w:p><w:r><w:t>Worked on </w:t></w:r><w:r><w:t>the app</w:t></w:r></w:p>`),
  "Worked on the app"
);

const xml =
  "<w:body>" +
  para("Worked on the company web app") +
  para("Strong unchanged line") +
  para("Responsible for fixing bugs") +
  "</w:body>";

const res = patchDocumentXml(xml, [
  { find: "Worked on the company web app", replace: "Built and scaled the company web app, cutting load time 40%" },
  { find: "Responsible for fixing bugs", replace: "Resolved 50+ production bugs" },
]);

assert.equal(res.applied, 2, "both edits applied");
assert.equal(res.unmatched.length, 0, "nothing unmatched");
assert.ok(res.xml.includes("Built and scaled the company web app"), "rewrite text present");
assert.ok(!res.xml.includes("Worked on the company web app"), "old text gone");
assert.ok(res.xml.includes("Strong unchanged line"), "untouched line preserved");
assert.ok(res.xml.includes('w:pStyle w:val="ListParagraph"'), "paragraph style (bullet) preserved");
assert.ok(res.xml.includes("<w:b/>"), "run formatting (bold) preserved");

// XML-special chars in replacement are escaped
const esc = patchDocumentXml(para("old line"), [{ find: "old line", replace: "A & B <ok>" }]);
assert.ok(esc.xml.includes("A &amp; B &lt;ok&gt;"), "replacement is xml-escaped");

// unmatched edit is reported, not crashed
const um = patchDocumentXml(para("hello"), [{ find: "not present", replace: "x" }]);
assert.equal(um.applied, 0);
assert.equal(um.unmatched.length, 1);

// delete (replace "") empties the line text
const del = patchDocumentXml(para("remove me"), [{ find: "remove me", replace: "" }]);
assert.ok(!del.xml.includes("remove me"), "deleted text gone");

console.log("docxedit.check.ts: all assertions passed ✓");
