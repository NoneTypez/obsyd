import type { GenerationReport, WalletsService } from "../wallets-service";

type Generation = Pick<
  WalletsService,
  "networks" | "generate" | "cancelGenerate" | "onGenerateProgress"
>;

// The networks of the reference dialog, in its order; the real core offers those it can make keys for (EVM).
const NETWORKS = ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"];
// The progress state of the reference stands at 38 of 60.
const HELD = { done: 38, total: 60 };

/**
 * The stand-in generation: the six networks of the reference; a batch reports its progress to the total and
 * succeeds, except in the progress state, where it stands at 38 of 60 until «Cancel».
 */
export function createStubGeneration(overlay: string | undefined): Generation {
  const listeners = new Set<(done: number, total: number) => void>();
  let cancel: (() => void) | undefined;
  const tell = (done: number, total: number) => {
    for (const listener of listeners) listener(done, total);
  };
  return {
    networks: () => Promise.resolve([...NETWORKS]),
    generate: (request) => {
      if (overlay === "gen-progress") {
        tell(HELD.done, HELD.total);
        return new Promise<GenerationReport>((_, reject) => {
          cancel = () => reject("Cancelled");
        });
      }
      const total = request.chains.length * request.count;
      tell(total, total);
      const created = request.chains.map((chain) => ({ chain, count: request.count }));
      return Promise.resolve({ created } as GenerationReport);
    },
    cancelGenerate: () => {
      cancel?.();
      return Promise.resolve();
    },
    onGenerateProgress: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
