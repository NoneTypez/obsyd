// The browser in the trial before a run (PL03, RN03b): no browser starts and nothing is typed. Each call is judged as
// in a run — the URL's host, the selector, the account — and then answers as if done: text is empty, waits and play
// end at once. The core is never asked for a password.
import { describe, expect, it } from "vitest";
import { DryBrowser } from "./dry.ts";

const signal = new AbortController().signal;

function dry(dir: string | null = "/profiles/p1") {
  return new DryBrowser({
    dir,
    hosts: ["x.com"],
    accounts: [{ service: "twitter", login: "farm014" }],
    deadlineMs: Date.now() + 60_000,
  });
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

describe("DryBrowser", () => {
  it("answers every call of a good plugin as if it were done", async () => {
    const browser = dry();
    const { page } = (await browser.call("open", {}, signal)) as { page: number };
    await browser.call("goto", { page, url: "https://x.com/login" }, signal);
    await browser.call("fill", { page, selector: "#name", text: "Farm" }, signal);
    const fill = { page, selector: "#password", account: "twitter", field: "password" };
    await browser.call("fillAccount", fill, signal);
    await browser.call("click", { page, selector: "#send" }, signal);
    await browser.call("waitFor", { page, selector: "#result", timeoutMs: 60_000 }, signal);
    expect(await browser.call("text", { page, selector: "#result" }, signal)).toBe("");
    const started = Date.now();
    await browser.call("play", { page, selector: "#clip", seconds: 30 }, signal);
    expect(Date.now() - started).toBeLessThan(1_000);
    await browser.call("close", { page }, signal);
  });

  it("refuses what a run would refuse", async () => {
    const browser = dry();
    const { page } = (await browser.call("open", {}, signal)) as { page: number };
    const goto = { page, url: "https://evil.example/" };
    expect(await codeOf(browser.call("goto", goto, signal))).toBe("hostNotAllowed");
    expect(await codeOf(browser.call("click", { page, selector: "a >> b" }, signal))).toBe(
      "invalid",
    );
    const other = { page, selector: "#l", account: "discord", field: "login" };
    expect(await codeOf(browser.call("fillAccount", other, signal))).toBe("missing");
    expect(await codeOf(browser.call("click", { page: 9, selector: "#a" }, signal))).toBe(
      "invalid",
    );
    expect(await codeOf(dry(null).call("open", {}, signal))).toBe("missing");
  });
});
