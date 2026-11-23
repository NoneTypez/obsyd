import { afterEach, describe, expect, it, vi } from "vitest";
import { pacedFetch } from "./evm-data.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

// The pause promised to an explorer runs from the moment a request is sent. A request with no pause due goes out at
// once: a zero timer would send it late on a loaded machine (CI saw 12 ms) while the next one keeps its slot, and
// the two would leave less than the pause apart.
describe("pacedFetch", () => {
  it("sends a request with no pause due without waiting for a timer", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() => Promise.resolve(new Response("{}")));
    const timer = vi.spyOn(globalThis, "setTimeout");
    const paced = pacedFetch(350);
    void paced("http://explorer.test/a");
    await Promise.resolve();
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(timer.mock.calls.filter(([, ms]) => (ms ?? 0) <= 0)).toHaveLength(0);
  });

  it("holds the next request to the same host for the pause", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
    try {
      const fetched = vi
        .spyOn(globalThis, "fetch")
        .mockImplementation(() => Promise.resolve(new Response("{}")));
      const paced = pacedFetch(350);
      void paced("http://explorer.test/a");
      void paced("http://explorer.test/b");
      await Promise.resolve();
      expect(fetched).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(349);
      expect(fetched).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetched).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
