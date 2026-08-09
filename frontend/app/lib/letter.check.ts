// Runnable self-check (no framework): part of `npm run selfcheck`.
// The samples below are real output from the models in the fallback chain.
import assert from "node:assert";
import { letterFrom, letterProblems } from "./letter.ts";

const resume = `SAAD IQBAL
Frontend Developer
- Worked on the customer portal used by around 40,000 monthly users
- Helped migrate the legacy jQuery dashboard to React over 8 months
- Fixed accessibility issues flagged in an external audit, got the portal to WCAG AA
- Built a component library used by 3 product teams
- Cut the dashboard's initial load from 6.2s to 1.8s by code splitting and lazy loading images`;

const job = `Senior Frontend Engineer — Ternary Health, used by 300+ clinics
Cut time-to-interactive on the scheduling grid, our slowest and most used screen
Lead the migration of our remaining legacy views into our React + TypeScript codebase
Get us to WCAG 2.1 AA compliance ahead of the European Accessibility Act deadline
Mentor two mid-level engineers and set frontend standards for the team`;

const has = (problems: string[], fragment: string) =>
  problems.some((p) => p.toLowerCase().includes(fragment.toLowerCase()));

// --- letterFrom: accepts whatever shape the model returned --------------------
assert.equal(letterFrom({ paragraphs: ["one", "two"] }), "one\n\ntwo", "joins paragraphs");
assert.equal(letterFrom({ coverLetter: "one\ntwo" }), "one\n\ntwo", "blank line between paragraphs");
assert.equal(letterFrom({ cover_letter: ["a"] }), "a", "tolerates snake_case");
assert.equal(letterFrom({ paragraphs: [] }), "", "empty array is no letter");
assert.equal(letterFrom(null), "", "no response is no letter");
assert.equal(letterFrom({ paragraphs: ["  x  "] }), "x", "trims");

// Typographic hyphens and thin spaces break when pasted into an ATS form.
assert.equal(letterFrom({ coverLetter: "code\u2011splitting" }), "code-splitting", "plain hyphens");
assert.equal(letterFrom({ coverLetter: "40\u202Fk users" }), "40k users", "no split numbers");

// --- the quality gate ---------------------------------------------------------
const good = `Reducing the initial load of our customer portal from 6.2s to 1.8s taught me how much a hundred milliseconds matters when someone is waiting at a desk. At Bitwise Solutions the portal served around 40,000 monthly users, many on hardware the company had no plans to replace, so the only lever was the code itself: code splitting, lazy loaded images, and a hard look at what actually needed to render first.

The migration behind that work took eight months, moving a legacy jQuery dashboard onto React without pausing feature delivery. I sequenced it view by view so the team could keep shipping, which is the same constraint you will hit moving your remaining legacy views across.

Accessibility came the same way. An external audit flagged issues across the portal and I worked through them until we reached WCAG AA, not by running a linter but by fixing the markup and the interaction patterns underneath. That is the depth the European Accessibility Act deadline is going to demand.

The component library I built now backs three product teams, which is the closest I have come to setting standards at your scale. It was the part of the job I enjoyed most, because the argument for consistency has to be won once and then held. I would like to talk about the scheduling grid.`;

assert.deepEqual(letterProblems(good, job, resume), [], "a good letter has no problems");

// Invented metrics are the most damaging failure: the candidate cannot defend them.
const invented = good.replace("to 1.8s", "to 1.8s, a 71% improvement");
assert.ok(has(letterProblems(invented, job, resume), "71%"), "catches an invented figure");

// Percentages count even when a single digit long.
const inventedSmall = good.replace("waiting at a desk", "waiting, keeping errors under 4%");
assert.ok(has(letterProblems(inventedSmall, job, resume), "4%"), "catches a one-digit percentage");

// Figures the posting itself supplies are fair game.
assert.deepEqual(
  letterProblems(good.replace("your scale", "the scale of 300+ clinics"), job, resume),
  [],
  "figures from the posting are not inventions"
);

const banned = good.replace("I would like to talk", "I believe my skills and experience make me a strong fit and would like to talk");
const bannedProblems = letterProblems(banned, job, resume);
assert.ok(has(bannedProblems, "banned language"), "catches cliches");
assert.ok(has(bannedProblems, "I believe my skills"), "quotes the offending sentence back");
assert.equal(
  bannedProblems.filter((p) => p.startsWith("Banned language")).length,
  1,
  "groups every cliche in one sentence into a single problem"
);

const lifted = good.replace(
  "moving your remaining legacy views across",
  "lead the migration of our remaining legacy views into our React + TypeScript codebase"
);
assert.ok(has(letterProblems(lifted, job, resume), "copies a long phrase"), "catches verbatim lifts");

const repeated = good.replace("The migration behind that work", "That same 6.2s problem is why the migration");
assert.ok(has(letterProblems(repeated, job, resume), "reuses the same figure"), "catches repeated metrics");

assert.ok(has(letterProblems("Too short.", job, resume), "only 2 words"), "catches a thin letter");
assert.ok(
  has(letterProblems(good.split("\n\n").slice(0, 2).join("\n\n"), job, resume), "paragraph"),
  "catches a letter with too few paragraphs"
);
assert.ok(
  has(letterProblems(good.replace("Accessibility came the same way.", "[Company] is great."), job, resume), "placeholder"),
  "catches unfilled placeholders"
);

console.log("letter.check.ts: all assertions passed ✓");
