import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import type { Lang, Size } from "./args.ts";
import { captureState } from "./capture.ts";
import { currentPath } from "./paths.ts";
import type { StateEntry } from "./select.ts";
import { serveDirectory } from "./serve.ts";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const STUB_BUILD = join(REPO_ROOT, "apps", "desktop", "dist-stub");

/** Builds the app in the stub mode: the stub core, no Rust. */
export function buildStub(): void {
  execFileSync("pnpm", ["--filter", "@obsyd/desktop", "build:stub"], {
    cwd: REPO_ROOT,
    stdio: "pipe",
    // Vitest runs with NODE_ENV=test, and Vite would then bundle the development build of React (slower, and
    // not what the app ships): the stub build is always a production build.
    env: { ...process.env, NODE_ENV: "production" },
    // On Windows pnpm is pnpm.cmd, which Node starts only through a shell.
    shell: process.platform === "win32",
  });
}

export interface ShotRequest {
  entry: StateEntry;
  langs: Lang[];
  size: Size;
  /** Where screenshots/ lives; the repository root by default. */
  outRoot?: string;
}

/** Takes one screenshot per language and returns the written files. */
export async function takeScreenshots(request: ShotRequest): Promise<string[]> {
  const server = await serveDirectory(STUB_BUILD);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const files: string[] = [];
    for (const lang of request.langs) {
      const file = currentPath(request.outRoot ?? REPO_ROOT, request.entry, lang, request.size);
      await captureState(browser, server.url, request.entry, lang, request.size, file);
      files.push(file);
    }
    return files;
  } finally {
    await browser.close();
    await server.close();
  }
}
