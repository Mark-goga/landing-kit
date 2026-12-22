#!/usr/bin/env tsx
// npm run catalog:publish — the site's files are the official catalog of its app (Fluxo decks,
// Dzing blueprints). This declares every file to MindAI: the backend checks each item with the
// app's own schema, compiles it every way the app opens it, and creates, updates or leaves it.
// A file you deleted is removed from the catalog. Nothing is deployed on the backend for it.
//
//   npm run catalog:plan                      what would change in the catalog, writes nothing
//   npm run catalog:publish                   plan, then apply; stops before writing when a change
//                                             is destructive (a removal, a changed language, an
//                                             update that drops over 30% of the parts)
//   npm run catalog:publish -- --allow-destructive   apply those too
//   npm run catalog:publish -- --watch        keep publishing every saved file (the stand runs this)
//
// Env: CATALOG_API_URL (the backend, e.g. https://api.fluxo.today or the stand's local API) and
// CATALOG_PUBLISH_KEY (the backend's CATALOG_PUBLISH_KEY; CI keeps it as a GitHub secret).
// Args: --app fluxo|dzing --dir <folder of JSON files> --endpoint <the app's items endpoint>
//       [--slug <the item's slug key, default slug>] [--field <key that holds the item in each
//       file>] [--omit <key>,<key>].
import { readdirSync, readFileSync, watch } from "node:fs";
import path from "node:path";
import process from "node:process";
import { z } from "zod";

const BATCH_MAX = 40;
const BATCH_BYTES = 600_000;
const WATCH_SETTLE_MS = 400;

const changeSchema = z.object({
  slug: z.string(),
  action: z.enum(["create", "update", "same", "remove"]),
  itemId: z.string().nullable(),
  version: z.number().nullable(),
  added: z.number(),
  dropped: z.number(),
  changed: z.number(),
  parts: z.number(),
  destructive: z.string().nullable(),
});

const reportSchema = z.object({
  applied: z.boolean(),
  blocked: z.array(z.string()),
  changes: z.array(changeSchema),
});

const problemSchema = z.object({
  message: z.string().optional(),
  problems: z.array(z.string()).optional(),
  details: z
    .object({ fields: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])), message: z.string() })) })
    .optional(),
});

type Change = z.infer<typeof changeSchema>;

const argsSchema = z.object({
  app: z.enum(["fluxo", "dzing"]),
  dir: z.string().min(1),
  endpoint: z.string().min(1),
  field: z.string().min(1).optional(),
  slug: z.string().min(1).default("slug"),
  omit: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(",").filter(Boolean) : [])),
  dryRun: z.boolean(),
  allowDestructive: z.boolean(),
  watch: z.boolean(),
});

type Args = z.infer<typeof argsSchema>;

const valueOf = (argv: readonly string[], name: string): string | undefined => {
  const index = argv.indexOf(`--${name}`);
  return index === -1 ? undefined : argv[index + 1];
};

const parseArgs = (argv: readonly string[]): Args =>
  argsSchema.parse({
    app: valueOf(argv, "app"),
    dir: valueOf(argv, "dir"),
    endpoint: valueOf(argv, "endpoint"),
    field: valueOf(argv, "field"),
    slug: valueOf(argv, "slug"),
    omit: valueOf(argv, "omit"),
    dryRun: argv.includes("--dry-run"),
    allowDestructive: argv.includes("--allow-destructive"),
    watch: argv.includes("--watch"),
  });

const envSchema = z.object({
  CATALOG_API_URL: z.url().transform((url) => url.replace(/\/+$/, "")),
  CATALOG_PUBLISH_KEY: z.string().min(32),
});

class PublishError extends Error {}

/** The items the site declares, one per JSON file, in file order. */
const readItems = (args: Args): unknown[] => {
  const dir = path.resolve(args.dir);
  return readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .toSorted((left, right) => left.localeCompare(right))
    .map((file) => {
      const parsed: unknown = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
      const record = z.record(z.string(), z.unknown()).parse(parsed);
      const item = args.field === undefined ? record : z.record(z.string(), z.unknown()).parse(record[args.field]);
      return Object.fromEntries(Object.entries(item).filter(([key]) => !args.omit.includes(key)));
    });
};

/** Batches small enough for the backend's request limit. */
const batchesOf = (items: readonly unknown[]): unknown[][] =>
  items.reduce<unknown[][]>((batches, item) => {
    const last = batches.at(-1);
    const size = (batch: readonly unknown[]) => JSON.stringify(batch).length;
    if (last !== undefined && last.length < BATCH_MAX && size([...last, item]) < BATCH_BYTES) {
      return [...batches.slice(0, -1), [...last, item]];
    }
    return [...batches, [item]];
  }, []);

/** The backend's reasons, each field problem named by the file's slug instead of its index in the batch. */
const reasonsOf = (json: unknown, slugs: readonly string[]): string[] => {
  const problem = problemSchema.safeParse(json);
  if (!problem.success) return [JSON.stringify(json)];
  const fields = (problem.data.details?.fields ?? []).map(({ path: where, message }) => {
    const [first, index, ...rest] = where;
    const slug = first === "items" && typeof index === "number" ? slugs[index] : undefined;
    const field = rest.length > 0 ? ` ${rest.join(".")}` : "";
    return slug === undefined ? `${where.join(".")}: ${message}` : `${slug}${field}: ${message}`;
  });
  return [problem.data.message ?? "", ...(problem.data.problems ?? []), ...fields].filter(Boolean);
};

const put = async (url: string, key: string, body: unknown, slugs: readonly string[] = []) => {
  const response = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "x-catalog-key": key, "ngrok-skip-browser-warning": "1" },
    body: JSON.stringify(body),
  });
  const json: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new PublishError(`${url}: ${response.status}\n  ${reasonsOf(json, slugs).join("\n  ")}`);
  }
  return reportSchema.parse(json);
};

type Run = { readonly dryRun: boolean; readonly allowDestructive: boolean };

/** One pass over every file: the items in batches, then the slugs, which removes deleted files. */
const declare = async (args: Args, items: readonly unknown[], slugs: readonly string[], run: Run) => {
  const env = envSchema.parse(process.env);
  const reports = await batchesOf(items).reduce<Promise<z.infer<typeof reportSchema>[]>>(async (previous, batch) => {
    const done = await previous;
    const batchSlugs = batch.map((item) => slugOf(args, item));
    return [...done, await put(`${env.CATALOG_API_URL}/${args.endpoint}`, env.CATALOG_PUBLISH_KEY, { items: batch, ...run }, batchSlugs)];
  }, Promise.resolve([]));
  const pruned = await put(`${env.CATALOG_API_URL}/admin/catalog/official/${args.app}/slugs`, env.CATALOG_PUBLISH_KEY, { slugs, ...run });
  return [...reports, pruned];
};

const describe = (change: Change): string => {
  const counts = change.action === "remove" ? `${change.dropped} parts` : `${change.parts} parts (+${change.added} −${change.dropped} ~${change.changed})`;
  const version = change.version === null ? "" : ` v${change.version}`;
  const warning = change.destructive === null ? "" : `  !! ${change.destructive}`;
  return `${change.action.padEnd(6)} ${change.slug}${version}: ${counts}${warning}`;
};

const print = (changes: readonly Change[], label: string) => {
  const moving = changes.filter((change) => change.action !== "same");
  moving.forEach((change) => console.log(`  ${describe(change)}`));
  console.log(`${label}: ${moving.length} to change, ${changes.length - moving.length} the same.`);
};

const slugOf = (args: Args, item: unknown): string => {
  const record = z.record(z.string(), z.unknown()).parse(item);
  return z.string().min(1).parse(record[args.slug]);
};

const publishOnce = async (args: Args, run: Run): Promise<boolean> => {
  const items = readItems(args);
  const slugs = items.map((item) => slugOf(args, item));
  const plan = (await declare(args, items, slugs, { dryRun: true, allowDestructive: run.allowDestructive })).flatMap(
    (report) => report.changes,
  );
  print(plan, run.dryRun ? "Plan" : "Planned");
  const blocked = plan.filter((change) => change.destructive !== null);
  if (run.dryRun) return true;
  if (blocked.length > 0 && !run.allowDestructive) {
    console.error(`Stopped before writing: ${blocked.length} destructive change(s) above. Check them, then run with --allow-destructive.`);
    return false;
  }
  if (plan.every((change) => change.action === "same")) return true;
  const applied = (await declare(args, items, slugs, run)).flatMap((report) => report.changes);
  print(applied, "Published");
  return true;
};

const attempt = async (args: Args, run: Run): Promise<boolean> => {
  try {
    return await publishOnce(args, run);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    return false;
  }
};

// Saves are published one pass at a time, in the order they settle: two passes at once would
// plan against the same catalog and publish the same change twice.
const watchFiles = (args: Args, run: Run) => {
  let timer: NodeJS.Timeout | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  console.log(`Watching ${args.dir}: every saved file is published.`);
  watch(path.resolve(args.dir), (_event, file) => {
    if (file === null || !file.endsWith(".json")) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      queue = queue.then(() => attempt(args, run));
    }, WATCH_SETTLE_MS);
  });
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const run = { dryRun: args.dryRun, allowDestructive: args.allowDestructive };
  const ok = await attempt(args, run);
  if (args.watch) {
    watchFiles(args, run);
    return;
  }
  if (!ok) process.exit(1);
};

void main();
