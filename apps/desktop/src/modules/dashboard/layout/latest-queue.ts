// Writes of the layout go one at a time and only the latest waiting one is kept: two quick arrow presses can
// never reach the core in the wrong order, and a burst of steps is one or two writes, not one per step.

export interface LatestQueue<T> {
  push: (job: T) => void;
  /** Resolves once nothing runs and nothing waits. */
  idle: () => Promise<void>;
}

export function createLatestQueue<T>(
  run: (job: T) => Promise<unknown>,
  failed: (error: unknown, job: T) => void,
): LatestQueue<T> {
  let running: Promise<void> | null = null;
  let waiting: { job: T } | null = null;

  const start = (job: T): Promise<void> =>
    run(job).then(
      () => undefined,
      (error: unknown) => failed(error, job),
    );

  const drain = async (job: T): Promise<void> => {
    let next: T | null = job;
    while (next !== null) {
      await start(next);
      next = waiting ? waiting.job : null;
      waiting = null;
    }
    running = null;
  };

  return {
    push: (job) => {
      if (running) {
        waiting = { job };
        return;
      }
      running = drain(job);
    },
    idle: async () => {
      while (running) await running;
    },
  };
}
