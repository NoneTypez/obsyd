import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { demoProfilePage } from "./profile-page-demo";
import { createStubProxies, StubProxyBook } from "./stub-proxies";

interface PrototypeDetail {
  wallets: Record<string, { addr: string; usd: number }>;
  accounts: { kind: string; login: string }[];
  proxy: { scheme: string; host: string; port: number; login: string; ms: number };
  proxies: { id: string; label: string; status: string; ms: number }[];
  browser: { sizeMb: number; lastUsed: string };
  projects: { name: string; done: number; total: number; status: string }[];
  notes: string;
}

// The prototype keeps the profile of its card in data.js (`profileDetail`); the stub must show the same.
function prototypeDetail(): PrototypeDetail {
  const file = join(import.meta.dirname, "..", "..", "..", "..", "..", "prototype", "data.js");
  const context: { window: { OBSYD?: { data: { profileDetail: PrototypeDetail } } } } = {
    window: {},
  };
  runInNewContext(readFileSync(file, "utf8"), context);
  const detail = context.window.OBSYD?.data.profileDetail;
  if (!detail) throw new Error("the prototype has no profile detail");
  return detail;
}

describe("the demo profile page", () => {
  const reference = prototypeDetail();
  const page = demoProfilePage("normal");

  it("has the wallets of the prototype, in its network order, with their values in cents", () => {
    const wallets = Object.entries(reference.wallets).map(([chain, w]) => ({
      chain,
      address: w.addr,
      usd: { raw: String(w.usd), decimals: 2 },
    }));
    expect(page.wallets).toEqual(wallets);
  });

  it("has the accounts of the prototype, each with its secret in the vault", () => {
    const accounts = reference.accounts.map((a, index) => ({
      id: `acc${index + 1}`,
      kind: a.kind,
      login: a.login,
      stored: true,
    }));
    expect(page.accounts).toEqual(accounts);
  });

  it("has the proxy and the browser profile of the prototype", () => {
    const { scheme, host, port, login, ms } = reference.proxy;
    // The proxy of the page is the first of the prototype's list (`proxies[0]`, the one «proxy-pick» checks).
    expect(page.proxy).toEqual({
      id: reference.proxies[0]?.id,
      scheme,
      host,
      port,
      login,
      stored: true,
      state: "ok",
      replyMs: ms,
    });
    expect(page.browser?.sizeMb).toBe(reference.browser.sizeMb);
    // Demo times have no zone, so the screen shows the reference's clock in any zone.
    expect(page.browser?.lastUsed).toBe(reference.browser.lastUsed.replace("Z", ""));
  });

  it("has the projects and the notes of the prototype", () => {
    const projects = page.projects.map((p) => ({
      name: p.name,
      done: p.tasks.done,
      total: p.tasks.total,
      status: p.status,
    }));
    expect(projects).toEqual(reference.projects);
    expect(page.notes).toBe(reference.notes);
  });

  it("is empty in the empty state but for its wallets", () => {
    const empty = demoProfilePage("empty");
    expect(empty).toEqual({
      wallets: page.wallets,
      accounts: [],
      proxy: null,
      browser: null,
      projects: [],
      notes: "",
    });
  });

  it("lists the proxies of the prototype in «Proxy for this profile» (P05)", async () => {
    const rows = await createStubProxies(new StubProxyBook()).list();
    expect(
      rows.map((r) => ({
        id: r.id,
        label: `${r.scheme}://${r.host}:${r.port}`,
        status: r.state,
        ms: r.replyMs ?? 0,
      })),
    ).toEqual(reference.proxies);
  });
});
