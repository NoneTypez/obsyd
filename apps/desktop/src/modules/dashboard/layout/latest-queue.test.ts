import { describe, expect, it, vi } from "vitest";
import { createLatestQueue } from "./latest-queue";

function deferred() {
  let resolve: () => void = () => undefined;
  let reject: (e: unknown) => void = () => undefined;
  const promise = new Promise<void>((ok, fail) => {
    resolve = ok;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe("a queue where the latest job wins", () => {
  it("runs one job at a time and, of the jobs that waited, only the latest", async () => {
    const started: string[] = [];
    const runs: ReturnType<typeof deferred>[] = [];
    const queue = createLatestQueue<string>((job) => {
      started.push(job);
      const run = deferred();
      runs.push(run);
      return run.promise;
    }, vi.fn());
    queue.push("a");
    queue.push("b");
    queue.push("c");
    expect(started).toEqual(["a"]);
    runs[0]?.resolve();
    await vi.waitFor(() => expect(started).toEqual(["a", "c"]));
    runs[1]?.resolve();
    await queue.idle();
    expect(started).toEqual(["a", "c"]);
  });

  it("tells a failed job and goes on with the next one", async () => {
    const failed = vi.fn();
    let first = true;
    const queue = createLatestQueue<string>(async () => {
      if (first) {
        first = false;
        throw new Error("refused");
      }
    }, failed);
    queue.push("a");
    queue.push("b");
    await queue.idle();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(failed).toHaveBeenCalledWith(expect.any(Error), "a");
  });
});
