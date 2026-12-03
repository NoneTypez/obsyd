import { describe, expect, it } from "vitest";
import {
  draftOf,
  EMPTY_PROXY,
  editOf,
  fieldOf,
  formFields,
  KEPT_MASK,
  proxyLabel,
  shownPassword,
  typedPassword,
} from "./proxy-form";

const filled = {
  scheme: "socks5",
  host: " 198.51.100.24 ",
  port: "1080",
  login: " user14 ",
  password: "harbor-lamp-42",
};

describe("the form of «New proxy»", () => {
  it("makes the draft the core takes: host and login trimmed, the port a number", () => {
    expect(draftOf(filled)).toEqual({
      scheme: "socks5",
      host: "198.51.100.24",
      port: 1080,
      login: "user14",
      password: "harbor-lamp-42",
    });
    expect(draftOf({ ...filled, login: "", password: "" })).toEqual({
      scheme: "socks5",
      host: "198.51.100.24",
      port: 1080,
      login: null,
      password: null,
    });
  });

  it("has no draft outside the rules of the core", () => {
    expect(draftOf(EMPTY_PROXY)).toBeNull();
    for (const port of ["0", "65536", "80a", "", "1.5"])
      expect(draftOf({ ...filled, port })).toBeNull();
    expect(draftOf({ ...filled, host: "a b" })).toBeNull();
    expect(draftOf({ ...filled, host: "user@host" })).toBeNull();
    expect(draftOf({ ...filled, login: "" })).toBeNull();
    expect(draftOf({ ...filled, scheme: "ftp" })).toBeNull();
  });

  it("names the field a refusal of the core is about", () => {
    expect(fieldOf("InvalidHost")).toBe("host");
    expect(fieldOf("InvalidPort")).toBe("port");
    expect(fieldOf("InvalidLogin")).toBe("login");
    expect(fieldOf("InvalidPassword")).toBe("password");
    expect(fieldOf("Storage")).toBeNull();
  });

  it("writes a proxy as the lists name it", () => {
    expect(proxyLabel({ scheme: "http", host: "203.0.113.8", port: 8080 })).toBe(
      "http://203.0.113.8:8080",
    );
  });
});

describe("«Edit proxy» (S03)", () => {
  const form = {
    id: "px1",
    scheme: "socks5",
    host: "198.51.100.24",
    port: 1080,
    login: "user1",
    kept: true,
  };

  it("opens with the stored fields and dots in place of the kept password", () => {
    const fields = formFields(form);
    expect(fields).toEqual({
      scheme: "socks5",
      host: "198.51.100.24",
      port: "1080",
      login: "user1",
      password: "",
      kept: true,
    });
    expect(shownPassword(fields)).toBe(KEPT_MASK);
  });

  it("keeps the password with null, drops it with an empty one and sends a typed one", () => {
    const fields = formFields(form);
    expect(editOf("px1", fields)).toEqual({
      proxyId: "px1",
      scheme: "socks5",
      host: "198.51.100.24",
      port: 1080,
      login: "user1",
      password: null,
    });
    const typed = { ...fields, ...typedPassword(`${KEPT_MASK}x`) };
    expect(typed.kept).toBe(false);
    expect(editOf("px1", typed)?.password).toBe("x");
    expect(editOf("px1", { ...fields, ...typedPassword("") })?.password).toBe("");
  });

  it("refuses a kept password without a login, as the core does", () => {
    expect(editOf("px1", { ...formFields(form), login: "" })).toBeNull();
  });
});
