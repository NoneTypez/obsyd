import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { DEFAULT_SIZE, type Lang } from "./args.ts";
import { composeComparison } from "./compare.ts";
import { parseExceptions } from "./exceptions.ts";
import { comparePath, currentPath, referencePath } from "./paths.ts";
import { counts, markdown, summary } from "./report.ts";
import { buildStub, REPO_ROOT, STUB_BUILD } from "./run.ts";
import { loadStates } from "./select.ts";
import { serveDirectory } from "./serve.ts";
import { pool, type StateResult, sweepState } from "./sweep.ts";
import { parseSweepArgs, pickStates } from "./sweep-args.ts";
import { parseAgreed } from "./verdict.ts";

// `pnpm screenshot:sweep` (Z01): every reference state (or a part) in EN and RU at 1440×900 against the reference,
// and at 1200×800 for fit and accessibility (Z02); the report goes to screenshots/sweep/, side-by-side pictures of what differs to
// screenshots/compare/. Exits with 1 when a state is new, does not fit or failed.
const referenceDir = process.env.OBSYD_REFERENCE_DIR;
if (!referenceDir)
  throw new Error("set OBSYD_REFERENCE_DIR to the folder of the reference screenshots");
const args = parseSweepArgs(process.argv.slice(2));
const states = loadStates();
const entries = pickStates(states, args);
const agreedFile = join(REPO_ROOT, "tools", "screenshot", "agreed.json");
const agreed = parseAgreed(readFileSync(agreedFile, "utf8"), new Set(states.map((s) => s.name)));
const exceptions = parseExceptions(
  readFileSync(join(REPO_ROOT, "tools", "screenshot", "a11y-exceptions.json"), "utf8"),
);

const started = Date.now();
buildStub();
const server = await serveDirectory(STUB_BUILD);
const browser = await chromium.launch({ channel: "chrome", headless: true });
let results: StateResult[];
try {
  const context = {
    browser,
    baseUrl: server.url,
    referenceDir,
    outRoot: REPO_ROOT,
    agreed,
    fit: args.fit,
    a11y: args.a11y,
    exceptions,
    seen: new Set<string>(),
  };
  results = await pool(
    entries,
    args.jobs,
    (entry) => sweepState(context, entry),
    (done) => {
      if (done % 25 === 0 || done === entries.length)
        process.stdout.write(`${done}/${entries.length}\n`);
    },
  );
} finally {
  await browser.close();
  await server.close();
}

const out = join(REPO_ROOT, "screenshots", "sweep");
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "report.json"), `${JSON.stringify(results, null, 2)}\n`);
writeFileSync(join(out, "report.md"), markdown(results, agreed, exceptions));
if (args.compare)
  for (const result of results.filter((r) => r.verdict === "new")) {
    const entry = entries.find((e) => e.name === result.name);
    if (!entry) continue;
    for (const lang of ["en", "ru"] as Lang[])
      await composeComparison(
        referencePath(referenceDir, entry, lang),
        currentPath(REPO_ROOT, entry, lang, DEFAULT_SIZE),
        comparePath(REPO_ROOT, entry, lang, DEFAULT_SIZE),
      );
  }
process.stdout.write(
  `${summary(results)} in ${Math.round((Date.now() - started) / 1000)} s\n${join(out, "report.md")}\n`,
);
const all = counts(results);
process.exitCode = all.new + all["fit-fail"] + all["a11y-fail"] + all.error > 0 ? 1 : 0;
