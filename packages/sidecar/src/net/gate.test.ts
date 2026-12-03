import { describe, expect, it } from "vitest";
import { budgetOf, HostGate, RateLimited } from "./gate.ts";

/** A gate on a clock the test moves; `sleep` moves it at once. */
function clocked(limit = 3, maxWaitMs = 30_000) {
  let now = 1_000_000;
  const slept: number[] = [];
  const gate = new HostGate({
    now: () => now,
    sleep: async (ms) => {
      slept.push(ms);
      now += ms;
    },
    budget: () => ({ perMinute: limit }),
    maxWaitMs,
    jitter: () => 0,
  });
  return { gate, slept, advance: (ms: number) => (now += ms), at: () => now };
}

const ok = () => new Response("{}");
const limited = (headers: Record<string, string> = {}) =>
  new Response("", { status: 429, headers });

describe("the request gate (S02)", () => {
  it("lets the requests of a minute through and queues the next one until the oldest leaves the window", async () => {
    const { gate, slept } = clocked(3, 1_000);
    for (let i = 0; i < 3; i += 1) await gate.send("https://a.example/x", ok);
    expect(slept).toEqual([]);
    await gate.send("https://a.example/y", ok);
    expect(slept).toEqual([60_000]);
  });

  it("counts each host on its own and reports hosts, never paths or queries", async () => {
    const { gate } = clocked(3);
    await gate.send("https://a.example/v2/secret-key?api-key=k", ok);
    await gate.send("https://b.example/", ok);
    await gate.send("https://b.example/", ok);
    expect(gate.usage()).toEqual([
      { host: "a.example", used: 1, limit: 3, limitedUntil: null },
      { host: "b.example", used: 2, limit: 3, limitedUntil: null },
    ]);
    expect(JSON.stringify(gate.usage())).not.toContain("secret");
  });

  it("forgets requests older than a minute", async () => {
    const { gate, advance } = clocked(3);
    await gate.send("https://a.example/", ok);
    advance(60_001);
    expect(gate.usage()).toEqual([]);
  });

  it("backs off after a 429 for the time the host names and retries once", async () => {
    const { gate, slept } = clocked(100);
    let calls = 0;
    const answer = await gate.send("https://a.example/", () => {
      calls += 1;
      return calls === 1 ? limited({ "retry-after": "5" }) : ok();
    });
    expect(answer.status).toBe(200);
    expect(slept).toEqual([5_000]);
  });

  it("doubles the back-off while the host keeps refusing, up to a minute", async () => {
    const { gate, slept } = clocked(100, 120_000);
    await expect(gate.send("https://a.example/", () => limited())).resolves.toHaveProperty(
      "status",
      429,
    );
    await gate.send("https://a.example/", () => limited());
    await gate.send("https://a.example/", () => limited());
    await gate.send("https://a.example/", () => limited());
    expect(slept).toEqual([2_000, 4_000, 8_000, 16_000, 32_000, 60_000, 60_000]);
  });

  it("refuses at once instead of waiting longer than it may", async () => {
    const { gate } = clocked(100, 30_000);
    await gate.send("https://a.example/", () => limited({ "retry-after": "120" })).catch(() => {});
    await expect(gate.send("https://a.example/", ok)).rejects.toBeInstanceOf(RateLimited);
    expect(gate.usage()[0]?.limitedUntil).not.toBeNull();
  });

  it("a success after a refusal starts the back-off again from the shortest", async () => {
    const { gate, slept } = clocked(100);
    let calls = 0;
    await gate.send("https://a.example/", () => (++calls === 1 ? limited() : ok()));
    await gate.send("https://a.example/", () => (++calls === 3 ? limited() : ok()));
    expect(slept).toEqual([2_000, 2_000]);
  });
});

describe("a node that is down", () => {
  it("is not waited for: a 503 without a wait is an answer, a 503 with one is a refusal", async () => {
    const { gate, slept } = clocked(100);
    const down = await gate.send("https://a.example/", () => new Response("", { status: 503 }));
    expect(down.status).toBe(503);
    expect(slept).toEqual([]);
    let calls = 0;
    await gate.send("https://a.example/", () =>
      ++calls === 1 ? new Response("", { status: 503, headers: { "retry-after": "1" } }) : ok(),
    );
    expect(slept).toEqual([1_000]);
  });
});

describe("the budgets of the hosts", () => {
  it("keeps under the published limits of the public sources", () => {
    expect(budgetOf("api.mainnet-beta.solana.com").perMinute).toBe(50);
    expect(budgetOf("toncenter.com").perMinute).toBe(50);
    expect(budgetOf("ethereum-rpc.publicnode.com").perMinute).toBe(240);
    expect(budgetOf("coins.llama.fi").perMinute).toBe(60);
    expect(budgetOf("eth-mainnet.g.alchemy.com").perMinute).toBe(600);
  });

  it("gives an unknown host a small budget and a host on this machine none", () => {
    expect(budgetOf("rpc.unknown.example").perMinute).toBe(60);
    expect(budgetOf("127.0.0.1").perMinute).toBe(Number.POSITIVE_INFINITY);
    expect(budgetOf("localhost").perMinute).toBe(Number.POSITIVE_INFINITY);
    expect(budgetOf("127.0.0.1:8545").perMinute).toBe(Number.POSITIVE_INFINITY);
    expect(budgetOf("[::1]:8545").perMinute).toBe(Number.POSITIVE_INFINITY);
    expect(budgetOf("toncenter.com:443").perMinute).toBe(50);
  });
});

describe("net.usage", () => {
  it("answers the hosts of the gate", async () => {
    const { gate } = clocked(3);
    await gate.send("https://a.example/", ok);
    const { gateHandlers } = await import("./gate.ts");
    expect(await gateHandlers(gate)["net.usage"]()).toEqual({
      hosts: [{ host: "a.example", used: 1, limit: 3, limitedUntil: null }],
    });
  });
});
