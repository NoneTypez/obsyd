// Reads design tokens from the document at run time, for values that code (not CSS) needs.

/** A time token such as `--dur-delay: 280ms` as a number of milliseconds. */
export function readTokenMs(name: string): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (raw === "") throw new Error(`the design token ${name} is not defined`);
  const match = /^(\d*\.?\d+)(ms|s)$/.exec(raw);
  if (!match)
    throw new Error(`the design token ${name} is "${raw}", which is not a time (ms or s)`);
  return Number(match[1]) * (match[2] === "s" ? 1000 : 1);
}

/** A length token in pixels such as `--space-3: 12px` as a number (for libraries that take numbers). */
export function readTokenPx(name: string): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (raw === "") throw new Error(`the design token ${name} is not defined`);
  const match = /^(\d*\.?\d+)px$/.exec(raw);
  if (!match)
    throw new Error(`the design token ${name} is "${raw}", which is not a length in pixels`);
  return Number(match[1]);
}
