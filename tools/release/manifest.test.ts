import { describe, expect, it } from "vitest";
import { assetNames, assetUrl, signsVersion, trustedComment, updaterManifest } from "./manifest.ts";

// A minisign signature as `tauri signer sign --app-version` writes it (base64 of the text); the bytes are fictional.
const sig = (comment: string) =>
  Buffer.from(
    `untrusted comment: signature from tauri secret key\nRUQ=\ntrusted comment: ${comment}\nAAAA\n`,
  ).toString("base64");

describe("the releases list of the updater (U01)", () => {
  it("reads the version the signature binds", () => {
    const signature = sig("timestamp:1765500000\tfile:OBSYD.app.tar.gz\tversion:0.1.2");
    expect(trustedComment(signature)).toContain("version:0.1.2");
    expect(signsVersion(signature, "0.1.2")).toBe(true);
    expect(signsVersion(signature, "0.1.1")).toBe(false);
    expect(signsVersion(signature, "0.1")).toBe(false);
    expect(signsVersion(sig("timestamp:1765500000\tfile:OBSYD.app.tar.gz"), "0.1.2")).toBe(false);
  });

  it("writes latest.json for Apple silicon with the asset of the release", () => {
    const signature = sig("timestamp:1\tfile:OBSYD.app.tar.gz\tversion:0.1.2");
    const url = assetUrl("v0.1.2", assetNames("0.1.2").archive);
    expect(url).toBe(
      "https://github.com/NoneTypez/obsyd-releases/releases/download/v0.1.2/OBSYD_0.1.2_aarch64.app.tar.gz",
    );
    expect(
      updaterManifest({
        version: "0.1.2",
        notes: " Faster refresh. \n",
        date: new Date("2026-12-12T10:00:00.123Z"),
        signature: `${signature}\n`,
        url,
      }),
    ).toEqual({
      version: "0.1.2",
      notes: "Faster refresh.",
      pub_date: "2026-12-12T10:00:00Z",
      platforms: { "darwin-aarch64": { signature, url } },
    });
  });

  it("refuses to announce a version the package is not signed for", () => {
    const signature = sig("timestamp:1\tfile:OBSYD.app.tar.gz\tversion:0.1.1");
    expect(() =>
      updaterManifest({
        version: "0.1.2",
        notes: "",
        date: new Date(),
        signature,
        url: "https://x",
      }),
    ).toThrow(/does not bind version 0\.1\.2/);
  });
});
