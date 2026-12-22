#!/usr/bin/env tsx
// npm run links:publish — declares the /go links of the site's SEO pages (@site/data/seo-links.ts) to
// MindAI: the backend creates, updates or leaves each one, next to the links of social posts. See
// lib/pages/seo-links.ts for what a link is.
//
//   npm run links:plan                                 what would change, writes nothing
//   npm run links:publish                              plan and apply; stops before writing when a link
//                                                      would be removed (its click history goes with it)
//   npm run links:publish -- --allow-destructive       remove it too
//
// Env: CATALOG_API_URL and CATALOG_PUBLISH_KEY, the same as catalog-publish.ts.
// Args: --app fluxo|dzing.
import path from "node:path";
import process from "node:process";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { z } from "zod";
import { seoLinkProblems } from "../lib/pages/seo-links";

const SOURCE = "src/data/seo-links.ts";

const { values } = parseArgs({
  options: {
    app: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    "allow-destructive": { type: "boolean", default: false },
  },
});

const envSchema = z.object({
  CATALOG_API_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  CATALOG_PUBLISH_KEY: z.string().min(32),
});

const sourceSchema = z.object({
  seoLinks: z.array(z.object({ slug: z.string(), landingPath: z.string(), note: z.string() })).min(1),
});

const reportSchema = z.object({
  applied: z.boolean(),
  blocked: z.array(z.string()),
  changes: z.array(
    z.object({ slug: z.string(), action: z.enum(["create", "update", "same", "remove"]), destructive: z.string().nullable() }),
  ),
});

const problemSchema = z.object({ message: z.string().optional(), problems: z.array(z.string()).optional() });

const run = async (): Promise<void> => {
  const app = z.enum(["fluxo", "dzing"]).parse(values.app);
  const env = envSchema.parse(process.env);
  const { seoLinks } = sourceSchema.parse(await import(pathToFileURL(path.resolve(SOURCE)).href));
  const mistakes = seoLinkProblems(seoLinks);
  if (mistakes.length > 0) throw new Error(`${SOURCE}:\n${mistakes.join("\n")}`);

  const response = await fetch(`${env.CATALOG_API_URL}/admin/marketing/links/seo/${app}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "x-catalog-key": env.CATALOG_PUBLISH_KEY },
    body: JSON.stringify({ links: seoLinks, dryRun: values["dry-run"], allowDestructive: values["allow-destructive"] }),
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const problem = problemSchema.safeParse(json);
    const reasons = problem.success ? [problem.data.message ?? "", ...(problem.data.problems ?? [])].filter(Boolean) : [];
    throw new Error(`the backend answered ${response.status}\n${reasons.join("\n")}`);
  }
  const report = reportSchema.parse(json);
  const moved = report.changes.filter((change) => change.action !== "same");
  process.stdout.write(moved.map((change) => `  ${change.action.padEnd(6)} /go/${change.slug}/\n`).join(""));
  process.stdout.write(`${app}: ${seoLinks.length} links, ${moved.length} changed\n`);
  if (values["dry-run"]) process.stdout.write("plan only, nothing was written\n");
  else if (!report.applied)
    throw new Error(`nothing was written; run again with --allow-destructive to apply:\n${report.blocked.join("\n")}`);
};

run().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
