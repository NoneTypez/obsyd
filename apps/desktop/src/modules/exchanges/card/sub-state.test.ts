import { describe, expect, it } from "vitest";
import { canSend, EMPTY_SUB, keysRequest, subRefusal, subRequest } from "./sub-state";

// check:secrets-allow: a fictional form
const FORM = { ...EMPTY_SUB, label: "Farm 043", uid: "48211502", apiKey: "k", apiSecret: "s" };

describe("the sub-account and key dialog (E03)", () => {
  it("asks for the label and the UID of a new sub-account, the keys only for new keys", () => {
    expect(canSend("add", FORM, false)).toBe(true);
    expect(canSend("add", { ...FORM, uid: " " }, false)).toBe(false);
    expect(canSend("keys", { ...FORM, label: "", uid: "" }, false)).toBe(true);
    // check:secrets-allow: an empty fictional field
    expect(canSend("keys", { ...FORM, apiSecret: "" }, false)).toBe(false);
    expect(canSend("add", FORM, true)).toBe(false);
    expect(canSend("add", { ...FORM, passphrase: "p" }, true)).toBe(true);
  });

  it("builds the requests of the core, the passphrase only where the exchange has one", () => {
    expect(subRequest("okx", { ...FORM, passphrase: "p" }, true)).toEqual({
      exchange: "okx",
      label: "Farm 043",
      uid: "48211502",
      apiKey: "k",
      // check:secrets-allow: a fictional request
      apiSecret: "s",
      passphrase: "p",
    });
    expect(keysRequest("a1", { ...FORM, passphrase: "p" }, false)).toEqual({
      id: "a1",
      apiKey: "k",
      // check:secrets-allow: a fictional request
      apiSecret: "s",
      passphrase: null,
    });
  });

  it("reads a taken UID like a repeated key and keeps the refusals of E02", () => {
    expect(subRefusal("UidTaken")).toEqual({ title: "ex.conn.error.title" });
    expect(subRefusal("InvalidKey")).toEqual({
      title: "ex.conn.error.title",
      text: "ex.conn.error.text",
    });
    expect(subRefusal(new Error("x"))).toEqual({ text: "wl.error.text" });
  });
});
