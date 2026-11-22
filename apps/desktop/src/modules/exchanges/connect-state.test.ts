import { describe, expect, it } from "vitest";
import { canCheck, refusalOf, requestOf, rightPills, rightsFound } from "./connect-state";

// check:secrets-allow: fictional form values
const FORM = { label: "Main", apiKey: " key ", apiSecret: "secret", passphrase: "phrase" };

describe("the connect dialog (EX-02)", () => {
  it("checks a key only with every field filled, the passphrase where the exchange has one", () => {
    expect(canCheck(FORM, false)).toBe(true);
    expect(canCheck({ ...FORM, passphrase: "" }, false)).toBe(true);
    expect(canCheck({ ...FORM, passphrase: " " }, true)).toBe(false);
    // check:secrets-allow: fictional form values
    expect(canCheck({ ...FORM, apiSecret: "" }, false)).toBe(false);
    expect(canCheck({ ...FORM, label: "  " }, false)).toBe(false);
  });

  it("sends the passphrase only to an exchange that has one", () => {
    expect(requestOf("okx", FORM, true)).toEqual({
      exchange: "okx",
      label: "Main",
      apiKey: " key ",
      // check:secrets-allow: fictional form values
      apiSecret: "secret",
      passphrase: "phrase",
    });
    expect(requestOf("bybit", FORM, false).passphrase).toBeNull();
  });

  it("counts the rights the exchange reported and pills the allowed and the unknown ones", () => {
    const full = { read: true, spot: true, withdraw: true };
    expect(rightsFound(full)).toBe(3);
    expect(rightPills(full)).toEqual([
      { right: "read", known: true },
      { right: "trade", known: true },
      { right: "withdraw", known: true },
    ]);
    const reference = { read: true, spot: true, withdraw: false };
    expect(rightsFound(reference)).toBe(3);
    expect(rightPills(reference).map((p) => p.right)).toEqual(["read", "trade"]);
    const gate = { read: true, spot: null, withdraw: null };
    expect(rightsFound(gate)).toBe(1);
    expect(rightPills(gate)).toEqual([
      { right: "read", known: true },
      { right: "trade", known: false },
      { right: "withdraw", known: false },
    ]);
  });

  it("words each refusal with catalog text", () => {
    const keyRejected = { title: "ex.conn.error.title", text: "ex.conn.error.text" };
    expect(refusalOf("InvalidKey")).toEqual(keyRejected);
    expect(refusalOf("NoPermission")).toEqual(keyRejected);
    expect(refusalOf("Refused")).toEqual(keyRejected);
    expect(refusalOf("Unreachable")).toEqual({ title: "st.chk.fail.title" });
    expect(refusalOf("Duplicate")).toEqual({ title: "ex.conn.error.title" });
    expect(refusalOf("SidecarUnavailable")).toEqual({ text: "wl.error.text" });
    expect(refusalOf(new Error("lost"))).toEqual({ text: "wl.error.text" });
  });
});
