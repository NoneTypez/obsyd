// Puts the installed `playwright-core` beside the sidecar bundle (PL03, ADR 0093): `dist/node_modules/playwright-core`,
// which the bundle's `import "playwright-core"` finds as Node resolves packages, and which the installer carries as a
// resource next to `sidecar.mjs`. The package is copied as it is (it has no dependencies of its own), without the
// `.bin` links pnpm puts in its folder.
import { cpSync, realpathSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const source = dirname(realpathSync(require.resolve("playwright-core/package.json")));
const target = join(
  dirname(fileURLToPath(import.meta.url)),
  "dist",
  "node_modules",
  "playwright-core",
);

rmSync(target, { recursive: true, force: true });
cpSync(source, target, {
  recursive: true,
  dereference: true,
  filter: (path) => relative(source, path).split(sep)[0] !== "node_modules",
});
console.log(`sidecar: playwright-core -> ${target}`);
