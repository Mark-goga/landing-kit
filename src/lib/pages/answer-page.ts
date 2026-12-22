/**
 * An answer page (components/pages/AnswerPage.astro): one question people ask Google or an AI
 * assistant, answered in the first paragraph, then the facts in plain words, a comparison when the
 * question asks for one, and the store buttons. A landing keeps one `AnswerCopy` per page.
 */
type Cell = string;

export type AnswerCopy = {
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly eyebrow: string;
  readonly title: string;
  /** The answer itself, two or three sentences: what an assistant can quote. */
  readonly answer: string;
  /** The day the facts were last checked, YYYY-MM-DD, after its label ("Updated"). */
  readonly updatedLabel: string;
  readonly updated: string;
  readonly breadcrumb: string;
  readonly facts: { readonly title: string; readonly rows: readonly (readonly [name: string, value: Cell])[] };
  readonly comparison?: {
    readonly title: string;
    readonly lead: string;
    readonly columns: readonly string[];
    /** The first cell is the name; `href` is where its facts come from. */
    readonly rows: readonly { readonly cells: readonly Cell[]; readonly href?: string; readonly own?: boolean }[];
    readonly note: string;
  };
  readonly sections: readonly {
    readonly title: string;
    readonly paragraphs?: readonly string[];
    readonly points?: readonly string[];
    readonly links?: readonly { readonly label: string; readonly href: string }[];
  }[];
  readonly stores: { readonly title: string; readonly lead: string };
  readonly faqTitle: string;
  readonly faq: readonly { readonly question: string; readonly answer: string }[];
};

/** A review somebody left in a store, quoted as written. */
export type StoreReview = {
  readonly title: string;
  readonly text: string;
  readonly author: string;
  readonly date: string;
  readonly rating: number;
  /** The language it is written in. */
  readonly lang: string;
};

/** The mistakes an answer page must never ship; empty when the copy is sound. */
export function answerCopyProblems(copy: AnswerCopy): string[] {
  const widths = copy.comparison?.rows.filter((row) => row.cells.length !== copy.comparison?.columns.length) ?? [];
  return [
    ...(copy.metaTitle.length > 60 ? [`title has ${copy.metaTitle.length} characters, the limit is 60`] : []),
    ...(copy.metaDescription.length < 120 || copy.metaDescription.length > 155
      ? [`description has ${copy.metaDescription.length} characters, it needs 120–155`]
      : []),
    ...(copy.answer.length > 420 ? [`the answer has ${copy.answer.length} characters, keep it under 420`] : []),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(copy.updated) ? [] : [`updated is not a date: ${copy.updated}`]),
    ...widths.map((row) => `comparison row "${row.cells[0]}" does not match its columns`),
  ];
}
