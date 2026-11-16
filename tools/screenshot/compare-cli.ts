import { parseArgs } from "./args.ts";
import { composeComparison } from "./compare.ts";
import { comparePath, currentPath, referencePath } from "./paths.ts";
import { buildStub, REPO_ROOT, takeScreenshots } from "./run.ts";
import { loadStates, resolveEntry } from "./select.ts";

// The reference screenshots live outside the repository (they are large); their folder comes from the environment.
try {
  const referenceDir = process.env.OBSYD_REFERENCE_DIR;
  if (!referenceDir) {
    throw new Error(
      "set OBSYD_REFERENCE_DIR to the folder with the reference screenshots (see README)",
    );
  }
  const args = parseArgs(process.argv.slice(2));
  if (args.size.width !== 1440 || args.size.height !== 900) {
    throw new Error("the reference screenshots exist only at 1440x900");
  }
  const entry = resolveEntry(loadStates(), args);
  buildStub();
  await takeScreenshots({ entry, langs: args.langs, size: args.size });
  for (const lang of args.langs) {
    const out = comparePath(REPO_ROOT, entry, lang, args.size);
    await composeComparison(
      referencePath(referenceDir, entry, lang),
      currentPath(REPO_ROOT, entry, lang, args.size),
      out,
    );
    console.log(out);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
