import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerCopyProblems } from "./answer-page.ts";

const copy = {
  metaTitle: "Couples budgeting app",
  metaDescription: "a".repeat(130),
  answer: "Yes.",
  updated: "2026-12-22",
  comparison: { columns: ["App", "Price"], rows: [{ cells: ["Fluxo", "Free"] }] },
};

describe("answer page copy", () => {
  it("accepts a sound page and one without a comparison", () => {
    assert.deepEqual(answerCopyProblems(copy), []);
    assert.deepEqual(answerCopyProblems({ ...copy, comparison: undefined }), []);
  });

  it("names a title Google cuts, a short description, a long answer, a bad date and a broken row", () => {
    const broken = {
      ...copy,
      metaTitle: "a".repeat(61),
      metaDescription: "short",
      answer: "a".repeat(421),
      updated: "today",
      comparison: { columns: ["App", "Price"], rows: [{ cells: ["Fluxo"] }] },
    };
    assert.equal(answerCopyProblems(broken).length, 5);
  });
});
