import { describe, expect, it } from "vitest";
import { demoSettingsProxies } from "./settings-proxies-demo";
import { createStubProxies, proxyNewStart, StubProxyBook } from "./stub-proxies";

const DRAFT = {
  scheme: "socks5",
  host: "198.51.100.77",
  port: 1080,
  login: "user14",
  password: "harbor-lamp-42", // check:secrets-allow: the fictional password of the reference
};

describe("the proxies of the stand-in (P05)", () => {
  it("lists the four proxies of the reference with their checks", async () => {
    const proxies = createStubProxies(new StubProxyBook());
    const rows = await proxies.list();
    expect(rows.map((r) => `${r.scheme}://${r.host}:${r.port} ${r.state} ${r.replyMs}`)).toEqual([
      "socks5://198.51.100.24:1080 ok 182",
      "socks5://198.51.100.31:1080 ok 240",
      "http://203.0.113.8:8080 fail null",
      "socks5://203.0.113.52:1080 unchecked null",
    ]);
  });

  it("saves only a proxy whose check worked and points the profile at it", async () => {
    const book = new StubProxyBook();
    const proxies = createStubProxies(book);
    await expect(proxies.saveChecked("farm014")).rejects.toBe("NothingChecked");
    expect(await proxies.checkNew(DRAFT)).toEqual({ ok: true, replyMs: 182 });
    const id = await proxies.saveChecked("farm014");
    expect(book.proxyOf("farm014", null)).toMatchObject({ id, host: "198.51.100.77", state: "ok" });
    expect((await proxies.list()).find((r) => r.id === id)?.profiles).toBe(1);
    await expect(proxies.saveChecked(null)).rejects.toBe("NothingChecked");
  });

  it("answers the not-responding proxy of the reference with a failed check", async () => {
    const proxies = createStubProxies(new StubProxyBook());
    expect(await proxies.checkNew({ ...DRAFT, host: "203.0.113.8" })).toEqual({
      ok: false,
      replyMs: null,
    });
    await expect(proxies.saveChecked(null)).rejects.toBe("NothingChecked");
    expect(await proxies.check("p3")).toEqual({ ok: false, replyMs: null });
    expect(await proxies.check("p4")).toEqual({ ok: true, replyMs: 182 });
    expect((await proxies.list())[3]?.state).toBe("ok");
  });

  it("points a profile at a proxy or at none", async () => {
    const book = new StubProxyBook();
    const proxies = createStubProxies(book);
    const demo = book.proxyOf("farm014", null);
    expect(demo).toBeNull();
    await proxies.assign("farm014", "p2");
    expect(book.proxyOf("farm014", null)?.host).toBe("198.51.100.31");
    expect(book.stateOf("farm014", "unchecked")).toBe("ok");
    await proxies.assign("farm014", null);
    expect(book.proxyOf("farm014", null)).toBeNull();
    expect(book.stateOf("farm014", "ok")).toBe("none");
    await expect(proxies.assign("farm014", "p9")).rejects.toBe("UnknownProxy");
  });

  it("opens «New proxy» in the states of the reference", () => {
    expect(proxyNewStart("proxy-new")).toEqual({
      fields: {
        scheme: "socks5",
        host: "198.51.100.24",
        port: "1080",
        login: "user14",
        password: "harbor-lamp-42",
      },
      phase: { kind: "form" },
    });
    expect(proxyNewStart("proxy-checking")?.phase).toEqual({ kind: "checking" });
    expect(proxyNewStart("proxy-check-ok")?.phase).toEqual({ kind: "ok", replyMs: 182 });
    expect(proxyNewStart("proxy-check-fail")?.phase).toEqual({ kind: "failed" });
    expect(proxyNewStart("proxy-pick")).toBeUndefined();
  });
});

describe("the proxies of the settings reference (S03)", () => {
  const edit = (proxyId: string, password: string | null) => ({
    proxyId,
    scheme: "http",
    host: "198.51.100.200",
    port: 3128,
    login: "user1",
    password,
  });

  it("lists the reference with its profile counts and opens a form without a password", async () => {
    const service = createStubProxies(new StubProxyBook(demoSettingsProxies("normal")));
    const rows = await service.list();
    expect(rows.map((r) => [r.id, r.profiles])).toContainEqual(["px1", 6]);
    expect(rows.find((r) => r.id === "px8")?.profiles).toBe(0);
    expect(await service.form("px1")).toEqual({
      id: "px1",
      scheme: "socks5",
      host: "198.51.100.24",
      port: 1080,
      login: "user1",
      kept: true,
    });
  });

  it("saves an edit only after a working check, and deletes a proxy", async () => {
    const service = createStubProxies(new StubProxyBook(demoSettingsProxies("normal")));
    await expect(service.saveEdit()).rejects.toBe("NothingChecked");
    expect((await service.checkEdit(edit("px1", null))).ok).toBe(true);
    await service.saveEdit();
    expect(await service.form("px1")).toMatchObject({ scheme: "http", port: 3128, kept: true });
    await service.remove("px1");
    expect((await service.list()).map((r) => r.id)).not.toContain("px1");
    await expect(service.remove("px1")).rejects.toBe("UnknownProxy");
  });

  it("answers the list in the reference's loading, error and empty states", async () => {
    const book = () => new StubProxyBook(demoSettingsProxies("normal"));
    expect(await createStubProxies(book(), "empty").list()).toEqual([]);
    await expect(createStubProxies(book(), "error").list()).rejects.toBeDefined();
  });
});
