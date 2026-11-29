// The arguments of `ctx.browser` (PL03): what reaches the browser is CSS of the main frame, an https URL of a host of
// the manifest, bounded text, waits and play, and an account named by a service of the SDK.
import { describe, expect, it } from "vitest";
import { accountFillOf, secondsOf, selectorOf, textOf, urlOf, waitOf } from "./args.ts";

function codeOf(call: () => unknown): string | undefined {
  try {
    call();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

const HOSTS = ["forms.example.org", "*.example.net"];

describe("browser arguments", () => {
  it("takes plain CSS", () => {
    expect(selectorOf("form#login input[name='user']")).toBe("form#login input[name='user']");
    expect(selectorOf("button:has-text('Send')")).toBe("button:has-text('Send')");
  });

  it.each([
    ["an empty selector", ""],
    ["a blank selector", "   "],
    ["a chain to another engine", "form >> xpath=//input"],
    ["an engine prefix", "xpath=//input"],
    ["Playwright's own engine", "internal:label=Password"],
    ["a text engine", "text=Log in"],
    ["a selector that is not text", 7],
    ["a long selector", "a".repeat(513)],
  ])("refuses %s", (_, selector) => {
    expect(codeOf(() => selectorOf(selector))).toBe("invalid");
  });

  it("takes https URLs of the manifest's hosts and refuses the rest", () => {
    expect(urlOf("https://forms.example.org/f", HOSTS).hostname).toBe("forms.example.org");
    expect(urlOf("https://a.example.net/", HOSTS).hostname).toBe("a.example.net");
    expect(codeOf(() => urlOf("http://forms.example.org/f", HOSTS))).toBe("hostNotAllowed");
    expect(codeOf(() => urlOf("https://example.net/", HOSTS))).toBe("hostNotAllowed");
    expect(codeOf(() => urlOf("https://evil.example/", HOSTS))).toBe("hostNotAllowed");
    expect(codeOf(() => urlOf("https://u:p@forms.example.org/", HOSTS))).toBe("invalid");
    expect(codeOf(() => urlOf("not a url", HOSTS))).toBe("invalid");
  });

  it("bounds text, waits and play", () => {
    expect(codeOf(() => textOf("a".repeat(4097)))).toBe("invalid");
    expect(waitOf(undefined)).toBe(30_000);
    expect(codeOf(() => waitOf(60_001))).toBe("invalid");
    expect(codeOf(() => waitOf(0.5))).toBe("invalid");
    const deadline = 1_000_000;
    expect(secondsOf(2, deadline, 0)).toBe(2);
    expect(codeOf(() => secondsOf(0, deadline, 0))).toBe("invalid");
    expect(codeOf(() => secondsOf(601, 10_000_000, 0))).toBe("invalid");
    expect(codeOf(() => secondsOf(5, 4_000, 0))).toBe("invalid");
  });

  it("reads an account to type by its service, field and login", () => {
    const fill = { page: 1, selector: "#p", account: "twitter", field: "password" };
    expect(accountFillOf(fill)).toEqual({
      page: 1,
      selector: "#p",
      service: "twitter",
      field: "password",
      login: null,
    });
    expect(accountFillOf({ ...fill, login: "farm014" }).login).toBe("farm014");
    expect(codeOf(() => accountFillOf({ ...fill, account: "bank" }))).toBe("invalid");
    expect(codeOf(() => accountFillOf({ ...fill, field: "secret" }))).toBe("invalid");
    expect(codeOf(() => accountFillOf({ ...fill, value: "x" }))).toBe("invalid");
  });
});
