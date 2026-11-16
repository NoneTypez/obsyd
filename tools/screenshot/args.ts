export type Lang = "en" | "ru";

export interface Size {
  width: number;
  height: number;
}

export interface ScreenshotArgs {
  /** Either a state name, or a screen with a state. */
  name?: string;
  screen?: string;
  state?: string;
  /** Extra reference URL parameters (overlay, tab, target and so on). */
  params: Record<string, string>;
  langs: Lang[];
  size: Size;
}

// URL parameters of the reference that a command line may set (the same list as the reference registry).
const PARAMS = new Set([
  "overlay",
  "tab",
  "target",
  "net",
  "group",
  "ex",
  "owner",
  "step",
  "sort",
  "by",
  "run",
  "sel",
  "src",
  "dir",
  "tok",
  "amt",
  "seed",
  "sub",
  "acc",
]);

export const DEFAULT_SIZE: Size = { width: 1440, height: 900 };

function parseSize(text: string): Size {
  const match = /^(\d+)x(\d+)$/.exec(text);
  if (!match) throw new Error(`--size must look like 1440x900, got "${text}"`);
  return { width: Number(match[1]), height: Number(match[2]) };
}

function parseLangs(text: string): Lang[] {
  if (text === "both") return ["en", "ru"];
  if (text === "en" || text === "ru") return [text];
  throw new Error(`--lang must be en, ru or both, got "${text}"`);
}

export function parseArgs(argv: string[]): ScreenshotArgs {
  const params: Record<string, string> = {};
  const options: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`--${key} needs a value`);
    i++;
    if (PARAMS.has(key)) params[key] = value;
    else if (["state", "lang", "size", "name"].includes(key)) options[key] = value;
    else throw new Error(`unknown option --${key}`);
  }
  const common = {
    params,
    langs: parseLangs(options.lang ?? "both"),
    size: options.size ? parseSize(options.size) : DEFAULT_SIZE,
  };
  if (options.name) return { ...common, name: options.name };
  const screen = positional[0];
  if (!screen)
    throw new Error(
      "give a screen (pnpm screenshot <screen> --state <state>) or --name <state name>",
    );
  if (!options.state) throw new Error(`--state is required for screen "${screen}"`);
  return { ...common, screen, state: options.state };
}
