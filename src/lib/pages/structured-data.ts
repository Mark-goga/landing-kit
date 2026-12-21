import { absoluteUrl, siteConfig } from "../../config/site";

/** schema.org objects for the registry's pages; the shell puts them in a JSON-LD script. */
const provider = () => ({ "@type": "Organization", name: siteConfig.name, url: absoluteUrl("/") });

type WebApplicationInput = {
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly inLanguage: string;
  /** schema.org applicationCategory: "FinanceApplication", "EducationalApplication". */
  readonly category: string;
};

export const webApplicationLd = (input: WebApplicationInput) => ({
  "@type": "WebApplication",
  name: input.name,
  description: input.description,
  url: absoluteUrl(input.path),
  inLanguage: input.inLanguage,
  applicationCategory: input.category,
  operatingSystem: "Any",
  isAccessibleForFree: true,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  provider: provider(),
});

type Question = { readonly question: string; readonly answer: string };

export const faqPageLd = (questions: readonly Question[]) => ({
  "@type": "FAQPage",
  mainEntity: questions.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: { "@type": "Answer", text: item.answer },
  })),
});

/** One JSON-LD document for several objects, the way the shell embeds them. */
export const jsonLdGraph = (...nodes: readonly Record<string, unknown>[]) => ({
  "@context": "https://schema.org",
  "@graph": nodes,
});
