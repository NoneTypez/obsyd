// The browser of one target (PL03, ADR 0093) on the system Chrome: pages of the manifest's hosts only, through the
// profile's proxy and never around it, the profile's own cookies kept for the next target, a video played, and the
// account's login and password typed by the host — the password only into a password field of a page whose host the
// core accepts, and never readable back from the page or the profile folder.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { forwarder } from "../host/host.testing.ts";
import { Refused } from "../host/refusal.ts";
import { browserSite, profileDir, testPool } from "./browser.testing.ts";
import { BrowserSession, type PasswordAsk } from "./session.ts";

const PASSWORD = "fictional-twitter-pass-7Qw!";
const HOSTS = ["forms.example.org", "x.com"];
const SLOW = { timeout: 90_000 };

const socksAt = (port: number) =>
  ({ scheme: "socks5", host: "127.0.0.1", port, login: null, password: null }) as const;

async function sessionOf(options: { proxyPort?: number; dir?: string | null; hosts?: string[] }) {
  const site = await browserSite();
  const proxyPort = options.proxyPort ?? (await forwarder(site.port));
  const asked: PasswordAsk[] = [];
  const session = new BrowserSession({
    pool: testPool(),
    dir: options.dir === undefined ? profileDir() : options.dir,
    proxy: socksAt(proxyPort),
    hosts: options.hosts ?? HOSTS,
    accounts: [{ service: "twitter", login: "farm014" }],
    deadlineMs: Date.now() + 120_000,
    password: async (ask) => {
      asked.push(ask);
      if (ask.host !== "x.com") throw new Refused("hostNotAllowed");
      return PASSWORD;
    },
  });
  const signal = new AbortController().signal;
  const call = (method: string, params: object = {}) => session.call(method, params, signal);
  return { site, session, asked, call };
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

/** Every file under a folder, as bytes. */
function filesOf(dir: string): Buffer[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    const stat = statSync(path, { throwIfNoEntry: false });
    if (stat === undefined) return [];
    return stat.isDirectory() ? filesOf(path) : stat.isFile() ? [readFileSync(path)] : [];
  });
}

describe("BrowserSession", () => {
  it(
    "opens a page through the profile's proxy, fills the form, sends it and reads the answer",
    SLOW,
    async () => {
      const { site, session, call } = await sessionOf({});
      const { page } = (await call("open")) as { page: number };
      await call("goto", { page, url: "https://forms.example.org/form" });
      await call("fill", { page, selector: "#name", text: "Farm 014" });
      await call("click", { page, selector: "#send" });
      await call("waitFor", { page, selector: "#result" });
      expect(await call("text", { page, selector: "#result" })).toBe("thanks Farm 014");
      expect(site.seen.forms).toEqual([{ name: "Farm 014", login: "", password: "", plain: "" }]);
      expect(site.seen.requests[0]).toEqual({ host: "forms.example.org", path: "/form" });
      await session.dispose();
    },
  );

  it(
    "plays a video for the seconds asked and refuses an element that is not one",
    SLOW,
    async () => {
      const { session, call } = await sessionOf({});
      const { page } = (await call("open")) as { page: number };
      await call("goto", { page, url: "https://forms.example.org/video" });
      const started = Date.now();
      await call("play", { page, selector: "#clip", seconds: 2 });
      expect(Date.now() - started).toBeGreaterThanOrEqual(2_000);
      expect(await codeOf(call("play", { page, selector: "#still", seconds: 1 }))).toBe("invalid");
      await session.dispose();
    },
  );

  it(
    "types the account's login and password; the password reaches the site only",
    SLOW,
    async () => {
      const dir = profileDir();
      const { site, session, asked, call } = await sessionOf({ dir });
      const { page } = (await call("open")) as { page: number };
      await call("goto", { page, url: "https://x.com/login" });
      await call("fillAccount", { page, selector: "#login", account: "twitter", field: "login" });
      await call("fillAccount", {
        page,
        selector: "#password",
        account: "twitter",
        field: "password",
      });
      expect(asked).toEqual([{ service: "twitter", login: null, host: "x.com" }]);
      expect(await call("text", { page, selector: "#password" })).toBe("");
      expect(await call("text", { page, selector: "form" })).not.toContain(PASSWORD);
      await call("click", { page, selector: "#send" });
      await call("waitFor", { page, selector: "#result" });
      expect(await call("text", { page, selector: "body" })).not.toContain(PASSWORD);
      expect(site.seen.forms).toEqual([
        { name: "", login: "farm014", password: PASSWORD, plain: "" },
      ]);
      await session.dispose();
      const kept = filesOf(dir).filter((bytes) => bytes.includes(Buffer.from(PASSWORD)));
      expect(kept).toHaveLength(0);
    },
  );

  it(
    "types a password only into a password field and only where the core accepts the host",
    SLOW,
    async () => {
      const { session, asked, call } = await sessionOf({});
      const { page } = (await call("open")) as { page: number };
      await call("goto", { page, url: "https://x.com/login" });
      const plain = { page, selector: "#plain", account: "twitter", field: "password" };
      expect(await codeOf(call("fillAccount", plain))).toBe("invalid");
      expect(asked).toEqual([]);
      await call("goto", { page, url: "https://forms.example.org/form" });
      const field = { page, selector: "#password", account: "twitter", field: "password" };
      expect(await codeOf(call("fillAccount", field))).toBe("hostNotAllowed");
      const other = { page, selector: "#login", account: "discord", field: "login" };
      expect(await codeOf(call("fillAccount", other))).toBe("missing");
      await session.dispose();
    },
  );

  it(
    "goes only to the manifest's hosts over https, and acts only while the page stays there",
    SLOW,
    async () => {
      const { site, session, call } = await sessionOf({ hosts: ["forms.example.org"] });
      const { page } = (await call("open")) as { page: number };
      expect(await codeOf(call("goto", { page, url: "https://x.com/login" }))).toBe(
        "hostNotAllowed",
      );
      expect(await codeOf(call("goto", { page, url: "http://forms.example.org/" }))).toBe(
        "hostNotAllowed",
      );
      expect(site.seen.requests).toEqual([]);
      expect(await codeOf(call("goto", { page, url: "https://forms.example.org/away" }))).toBe(
        "hostNotAllowed",
      );
      expect(await codeOf(call("click", { page, selector: "#send" }))).toBe("hostNotAllowed");
      await session.dispose();
    },
  );

  it("keeps the profile's cookies for the next target of the same profile", SLOW, async () => {
    const dir = profileDir();
    const first = await sessionOf({ dir });
    const one = (await first.call("open")) as { page: number };
    await first.call("goto", { page: one.page, url: "https://forms.example.org/visit" });
    await first.session.dispose();
    const second = await sessionOf({ dir });
    const two = (await second.call("open")) as { page: number };
    await second.call("goto", { page: two.page, url: "https://forms.example.org/whoami" });
    expect(await second.call("text", { page: two.page, selector: "#who" })).toBe("known");
    await second.session.dispose();
  });

  it(
    "fails with proxy when the profile's proxy does not answer and never goes straight",
    SLOW,
    async () => {
      const { site, session, call } = await sessionOf({ proxyPort: 9 });
      const { page } = (await call("open")) as { page: number };
      expect(await codeOf(call("goto", { page, url: "https://forms.example.org/form" }))).toBe(
        "proxy",
      );
      expect(site.seen.requests).toEqual([]);
      await session.dispose();
    },
  );

  it("has no browser for a wallet of the pool and opens at most four pages", SLOW, async () => {
    const pool = await sessionOf({ dir: null });
    expect(await codeOf(pool.call("open"))).toBe("missing");
    const { session, call } = await sessionOf({});
    for (let tab = 0; tab < 4; tab += 1) await call("open");
    expect(await codeOf(call("open"))).toBe("invalid");
    await session.dispose();
  });

  it("refuses every call once the target is aborted", SLOW, async () => {
    const { session } = await sessionOf({});
    const abort = new AbortController();
    const { page } = (await session.call("open", {}, abort.signal)) as { page: number };
    const url = "https://forms.example.org/form";
    await session.call("goto", { page, url }, abort.signal);
    const waiting = session.call(
      "waitFor",
      { page, selector: "#never", timeoutMs: 60_000 },
      abort.signal,
    );
    abort.abort();
    expect(await codeOf(waiting)).toBe("stopped");
    expect(await codeOf(session.call("open", {}, abort.signal))).toBe("stopped");
    await session.dispose();
  });
});
