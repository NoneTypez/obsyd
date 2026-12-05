import { existsSync, readFileSync } from "node:fs";
import type { Browser } from "playwright-core";
import { DEFAULT_SIZE, type Lang } from "./args.ts";
import { captureState } from "./capture.ts";
import { type Diff, diffImages } from "./diff.ts";
import { type Fit, measureFit } from "./fit.ts";
import { currentPath, referencePath } from "./paths.ts";
import { decodePng } from "./png.ts";
import type { StateEntry } from "./select.ts";
import { type Agreed, judge, type Verdict } from "./verdict.ts";

const LANGS: Lang[] = ["en", "ru"];

export interface StateResult {
  name: string;
  verdict: Verdict;
  diff: Partial<Record<Lang, Diff>>;
  fit: Partial<Record<Lang, Fit>>;
  error?: string;
}

export interface SweepContext {
  browser: Browser;
  baseUrl: string;
  referenceDir: string;
  outRoot: string;
  agreed: Agreed;
  /** Check 1200×800 too (on by default). */
  fit: boolean;
}

function compare(context: SweepContext, entry: StateEntry, lang: Lang): Diff {
  const reference = referencePath(context.referenceDir, entry, lang);
  if (!existsSync(reference)) throw new Error(`no reference shot ${entry.shots[lang]}`);
  const current = currentPath(context.outRoot, entry, lang, DEFAULT_SIZE);
  // A one-pixel shift of anti-aliasing is not a difference (Z01): text moved by a subpixel, the same screen.
  return diffImages(decodePng(readFileSync(reference)), decodePng(readFileSync(current)), {
    shift: 1,
  });
}

/** Shoots one state in both languages, compares it with the reference and checks the smallest window. */
export async function sweepState(context: SweepContext, entry: StateEntry): Promise<StateResult> {
  const result: StateResult = { name: entry.name, verdict: "error", diff: {}, fit: {} };
  try {
    for (const lang of LANGS) {
      const file = currentPath(context.outRoot, entry, lang, DEFAULT_SIZE);
      await captureState(context.browser, context.baseUrl, entry, lang, DEFAULT_SIZE, file);
      result.diff[lang] = compare(context, entry, lang);
      result.fit[lang] = context.fit
        ? await measureFit(context.browser, context.baseUrl, entry, lang)
        : { ok: true, problems: [] };
    }
  } catch (error) {
    result.error = error instanceof Error ? error.message.split("\n")[0] : String(error);
  }
  result.verdict = judge(
    entry.name,
    {
      en: result.diff.en?.pixels ?? 0,
      ru: result.diff.ru?.pixels ?? 0,
      fit: { en: result.fit.en?.ok ?? false, ru: result.fit.ru?.ok ?? false },
      ...(result.error ? { error: result.error } : {}),
    },
    context.agreed,
  );
  return result;
}

/** Runs `work` over the items with at most `jobs` at a time, keeping the order of the items in the result. */
export async function pool<T, R>(
  items: T[],
  jobs: number,
  work: (item: T) => Promise<R>,
  onDone?: (done: number) => void,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index] as T);
      onDone?.(++done);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(jobs, items.length)) }, worker));
  return results;
}
