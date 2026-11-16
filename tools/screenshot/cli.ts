import { parseArgs } from "./args.ts";
import { buildStub, takeScreenshots } from "./run.ts";
import { loadStates, resolveEntry } from "./select.ts";

try {
  const args = parseArgs(process.argv.slice(2));
  const entry = resolveEntry(loadStates(), args);
  buildStub();
  const files = await takeScreenshots({ entry, langs: args.langs, size: args.size });
  for (const file of files) console.log(file);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
