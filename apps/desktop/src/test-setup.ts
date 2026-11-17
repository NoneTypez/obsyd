import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

// jsdom applies no stylesheet: the design tokens that code reads at run time (readTokenMs, readTokenPx: the
// tooltip delay, the gaps of menus and popovers) are set on the root element from tokens.css before each test.
const TOKENS = (() => {
  const css = readFileSync(join(import.meta.dirname, "ui", "tokens.css"), "utf8");
  const root = css.slice(css.indexOf(":root"), css.indexOf("}", css.indexOf(":root")));
  return [...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [
    name,
    value?.trim(),
  ]);
})();

beforeEach(() => {
  for (const [name, value] of TOKENS) {
    if (name && value) document.documentElement.style.setProperty(name, value);
  }
});

afterEach(() => {
  cleanup();
});
