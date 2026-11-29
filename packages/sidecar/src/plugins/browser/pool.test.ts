// The pool of profile browsers (PL03): the password manager and autofill are off before a browser reads its profile
// (the headless browser saves no password anyway; this holds for a browser with a window too), the targets of one
// profile share its browser until the last one ends, and without an installed browser the call is `missing`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { profileDir, testPool } from "./browser.testing.ts";
import { BrowserPool, quietPreferences } from "./pool.ts";

const SLOW = { timeout: 90_000 };

describe("quietPreferences", () => {
  it("switches the password manager and autofill off and keeps the rest of the profile's preferences", async () => {
    const dir = profileDir();
    mkdirSync(join(dir, "Default"), { recursive: true });
    const file = join(dir, "Default", "Preferences");
    writeFileSync(
      file,
      JSON.stringify({ intl: { accept_languages: "en" }, profile: { name: "P" } }),
    );
    await quietPreferences(dir);
    const prefs = JSON.parse(readFileSync(file, "utf8"));
    expect(prefs.credentials_enable_service).toBe(false);
    expect(prefs.profile).toEqual({ name: "P", password_manager_enabled: false });
    expect(prefs.autofill.enabled).toBe(false);
    expect(prefs.intl).toEqual({ accept_languages: "en" });
  });

  it("writes them into a new profile folder, and over a damaged file", async () => {
    const dir = profileDir();
    await quietPreferences(dir);
    const file = join(dir, "Default", "Preferences");
    expect(JSON.parse(readFileSync(file, "utf8")).credentials_enable_service).toBe(false);
    writeFileSync(file, "{ not json");
    await quietPreferences(dir);
    expect(JSON.parse(readFileSync(file, "utf8")).credentials_enable_service).toBe(false);
  });
});

describe("BrowserPool", () => {
  it(
    "shares one browser between the targets of a profile until the last one ends",
    SLOW,
    async () => {
      const pool = testPool();
      const dir = profileDir();
      const one = await pool.acquire(dir, null);
      const two = await pool.acquire(dir, null);
      expect(two.context).toBe(one.context);
      expect(pool.open).toBe(1);
      await one.release();
      expect(pool.open).toBe(1);
      await two.release();
      expect(pool.open).toBe(0);
    },
  );

  it("is missing when no browser of its channels is installed", SLOW, async () => {
    const pool = new BrowserPool({ channels: ["chrome-no-such-channel"] });
    const code = await pool.acquire(profileDir(), null).catch((error) => error.code);
    expect(code).toBe("missing");
    expect(pool.open).toBe(0);
  });
});
