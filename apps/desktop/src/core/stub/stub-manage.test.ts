import { describe, expect, it } from "vitest";
import { parseDevParams } from "./dev-params";
import { DEMO_KEY_TEXT } from "./stub-manage";
import { STUB_PASSWORD, STUB_SECRET_ID } from "./stub-vault";
import { createStubWallets, walletsPreset } from "./stub-wallets";
import { demoWallets } from "./wallets-demo";

const service = (query: string) => createStubWallets(parseDevParams(query));
const preset = (query: string) => walletsPreset(parseDevParams(query));
const labelOf = (id: string | undefined) => demoWallets("normal").find((w) => w.id === id)?.label;

describe("the stub wallets: assign, delete, show key (W05)", () => {
  it("assigns and deletes without a refusal", async () => {
    const wallets = service("?screen=wallets&state=normal");
    await expect(wallets.assign(["w0"], "p0")).resolves.toBeUndefined();
    await expect(wallets.remove(["w0"])).resolves.toBeUndefined();
  });

  it("shows the reference key for the stub password and refuses another", async () => {
    const wallets = service("?screen=wallets&state=normal");
    expect(await wallets.revealKey("w0", STUB_PASSWORD)).toEqual({
      id: STUB_SECRET_ID,
      value: DEMO_KEY_TEXT,
      hideAfterMs: 30000,
    });
    await expect(wallets.revealKey("w0", "fictional-pass-9999")).rejects.toBe("WrongPassword");
    const stop = wallets.onRevealExpired(() => undefined);
    expect(stop).toBeTypeOf("function");
  });

  it("opens the assign dialog of the reference on Pool 0412 over three selected rows", () => {
    const plain = preset("?screen=wallets&state=selected&overlay=assign");
    expect(plain?.selected).toHaveLength(3);
    expect(labelOf(plain?.assign?.walletIds[0])).toBe("Pool 0412");
    expect(plain?.assign?.error).toBe(false);
    expect(preset("?screen=wallets&state=selected&overlay=assign-error")?.assign?.error).toBe(true);
  });

  it("opens the key dialog on the first wallet, asking or showing with 24 s left", () => {
    const asking = preset("?screen=wallets&state=normal&overlay=key-reveal")?.key;
    expect(labelOf(asking?.walletId)).toBe("Farm 014 · EVM");
    expect(asking?.shown).toBeUndefined();
    const shown = preset("?screen=wallets&state=normal&overlay=key-shown")?.key;
    expect(shown?.shown).toEqual({ password: STUB_PASSWORD, shownFor: 24 });
  });

  it("opens the deletion of the selection and the network menu", () => {
    expect(preset("?screen=wallets&state=selected&overlay=delete-wallets")?.remove).toBe(true);
    expect(preset("?screen=wallets&state=normal&overlay=net-filter")?.netMenu).toBe(true);
    expect(preset("?screen=wallets&state=normal")?.netMenu).toBeUndefined();
  });
});
