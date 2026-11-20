import type { ImportSummary, KeyFileInfo, WalletsService } from "../wallets-service";

type Import = Pick<
  WalletsService,
  | "pickKeyFile"
  | "importKeys"
  | "cancelImport"
  | "onImportProgress"
  | "deleteKeyFile"
  | "forgetKeyFile"
>;

/** The file of the reference dialog (prototype `wallets.js`). */
export const DEMO_KEY_FILE: KeyFileInfo = { name: "keys-batch-03.txt", lines: 101 };

/** The report of the reference (prototype `D.importReport`). */
export const DEMO_IMPORT: ImportSummary = {
  accepted: 98,
  refused: [
    { line: 14, reason: "Format" },
    { line: 57, reason: "Duplicate" },
    { line: 91, reason: "Network" },
  ],
};

/** The all-rejected state adds lines 3 and 4 after the reference report, in its order. */
const ALL_REJECTED: ImportSummary = {
  accepted: 0,
  refused: [...DEMO_IMPORT.refused, { line: 3, reason: "Format" }, { line: 4, reason: "Format" }],
};

// The loading state of the reference reads «46 %».
const HELD = { done: 46, total: DEMO_KEY_FILE.lines };

/**
 * The stand-in import: the reference file; an import reports its progress and gives the reference report, the
 * all-rejected one in its state, and stands at 46 % until «Cancel» in the loading state.
 */
export function createStubImport(overlay: string | undefined): Import {
  const listeners = new Set<(done: number, total: number) => void>();
  let cancel: (() => void) | undefined;
  const tell = (done: number, total: number) => {
    for (const listener of listeners) listener(done, total);
  };
  return {
    pickKeyFile: () => Promise.resolve({ ...DEMO_KEY_FILE }),
    importKeys: () => {
      if (overlay === "import-loading") {
        tell(HELD.done, HELD.total);
        return new Promise<ImportSummary>((_, reject) => {
          cancel = () => reject("Cancelled");
        });
      }
      tell(DEMO_KEY_FILE.lines, DEMO_KEY_FILE.lines);
      return Promise.resolve(overlay === "import-allrejected" ? ALL_REJECTED : DEMO_IMPORT);
    },
    cancelImport: () => {
      cancel?.();
      return Promise.resolve();
    },
    onImportProgress: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    deleteKeyFile: () => Promise.resolve(),
    forgetKeyFile: () => Promise.resolve(),
  };
}
