import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { assetNames, assetUrl, RELEASES_REPO, updaterManifest } from "./manifest.ts";
import { ROOT, readVersions } from "./release.ts";

// U01 (ADR 0113): `pnpm release:publish --notes <file> [--tag <tag>] [--as-version <v>] [--test]`.
// Builds the installer with the updater artifacts, signed by the key kept in the macOS Keychain
// (`obsyd-updater-key`, `obsyd-updater-key-password`; never in a file), checks the DMG with `release:verify-mac`,
// writes `latest.json` and `SHA256SUMS.txt` and publishes them with the DMG and the app archive in the public
// releases repository. `--test` makes a pre-release that is not Latest (the manual update test); `--as-version`
// builds another version than the manifests name, for that test only.

const { values } = parseArgs({
  options: {
    notes: { type: "string" },
    tag: { type: "string" },
    "as-version": { type: "string" },
    test: { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  console.error(`release:publish: ${message}`);
  process.exit(1);
}

function keychain(service: string): string {
  return execFileSync("security", ["find-generic-password", "-s", service, "-w"], {
    encoding: "utf8",
  }).trim();
}

function version(): string {
  const versions = readVersions(ROOT);
  const all = new Set(Object.values(versions));
  if (all.size !== 1) fail(`the manifests disagree: ${JSON.stringify(versions)}`);
  const own = values["as-version"];
  if (own !== undefined && !values.test) fail("--as-version is for --test only");
  const [only = ""] = all;
  return own ?? only;
}

function build(v: string): void {
  const config = { bundle: { createUpdaterArtifacts: true }, version: v };
  execFileSync("pnpm", ["tauri", "build", "--config", JSON.stringify(config)], {
    cwd: join(ROOT, "apps", "desktop"),
    stdio: "inherit",
    env: {
      ...process.env,
      TAURI_SIGNING_PRIVATE_KEY: keychain("obsyd-updater-key"),
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: keychain("obsyd-updater-key-password"),
    },
  });
}

function sha256(path: string): string {
  return execFileSync("shasum", ["-a", "256", path], { encoding: "utf8" }).split(" ")[0] ?? "";
}

function main(): void {
  const notesFile = values.notes ?? fail("--notes <file> is required");
  const v = version();
  const tag = values.tag ?? `v${v}`;
  build(v);
  const bundle = join(ROOT, "target", "release", "bundle");
  const names = assetNames(v);
  const out = realpathSync(mkdtempSync(join(tmpdir(), "obsyd-release-")));
  const dmg = join(out, names.dmg);
  const archive = join(out, names.archive);
  copyFileSync(join(bundle, "dmg", names.dmg), dmg);
  copyFileSync(join(bundle, "macos", "OBSYD.app.tar.gz"), archive);
  execFileSync("node", [join(ROOT, "tools", "release", "verify-mac.ts"), dmg], {
    stdio: "inherit",
  });
  const signature = readFileSync(join(bundle, "macos", "OBSYD.app.tar.gz.sig"), "utf8");
  const notes = readFileSync(notesFile, "utf8");
  const manifest = updaterManifest({
    version: v,
    notes: `See https://github.com/${RELEASES_REPO}/releases/tag/${tag}`,
    date: new Date(),
    signature,
    url: assetUrl(tag, names.archive),
  });
  const latest = join(out, "latest.json");
  writeFileSync(latest, `${JSON.stringify(manifest, null, 2)}\n`);
  const sums = join(out, "SHA256SUMS.txt");
  writeFileSync(sums, `${sha256(dmg)}  ${names.dmg}\n${sha256(archive)}  ${names.archive}\n`);
  const flags = values.test ? ["--prerelease", "--latest=false"] : ["--latest"];
  const notesOut = join(out, "notes.md");
  writeFileSync(notesOut, notes);
  execFileSync(
    "gh",
    [
      "release",
      "create",
      tag,
      "--repo",
      RELEASES_REPO,
      "--title",
      `OBSYD ${v}`,
      "--notes-file",
      notesOut,
      ...flags,
      dmg,
      archive,
      latest,
      sums,
    ],
    { stdio: "inherit" },
  );
  console.log(`release:publish: ${tag} published in ${RELEASES_REPO}`);
}

main();
