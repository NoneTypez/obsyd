// `pnpm release:verify-mac <dmg|app>` (Z04, ADR 0112): checks a macOS build the way a downloaded copy is judged.
// The DMG is opened read-only and its app copied into a temporary folder, never into /Applications; then the
// bundle's seal, the signature of every binary, Node's entitlements, the resources and the self-test in an empty
// environment. Prints one line per check and exits 1 on the first failure.
import { execFileSync, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ENTITLEMENTS, entitlementKeys, signatureOf } from "./release.ts";

const RESOURCES = [
  "sidecar/sidecar.mjs",
  "sidecar/plugin-loader/boot.mjs",
  "sidecar/node_modules/playwright-core/package.json",
];
const PONG = /^sidecar ping ok: protocol=1 node=v26\.\S+ .* playwright=\S+ loader=ok$/m;

class Failed extends Error {}

function ok(what: string): void {
  console.log(`ok   ${what}`);
}

function must(condition: boolean, what: string): void {
  if (!condition) throw new Failed(what);
  ok(what);
}

/** codesign writes its report to stderr; a failure is its own text. */
function codesign(args: string[]): { code: number; text: string } {
  const run = spawnSync("codesign", args, { encoding: "utf8" });
  return { code: run.status ?? 1, text: `${run.stdout}${run.stderr}` };
}

function copyFromDmg(dmg: string, into: string): string {
  const mount = join(into, "mount");
  execFileSync("hdiutil", ["attach", dmg, "-nobrowse", "-readonly", "-mountpoint", mount], {
    stdio: "ignore",
  });
  try {
    const app = readdirSync(mount).find((name) => name.endsWith(".app"));
    if (app === undefined) throw new Failed("the DMG holds an application");
    cpSync(join(mount, app), join(into, app), { recursive: true, verbatimSymlinks: true });
    return join(into, app);
  } finally {
    execFileSync("hdiutil", ["detach", mount], { stdio: "ignore" });
  }
}

function checkSeal(app: string): void {
  const verify = codesign(["--verify", "--deep", "--strict", app]);
  must(
    verify.code === 0,
    `the bundle is sealed (codesign --verify --deep --strict)${verify.code === 0 ? "" : `: ${verify.text.trim()}`}`,
  );
}

function checkBinary(app: string, name: string): void {
  const path = join(app, "Contents", "MacOS", name);
  const signature = signatureOf(codesign(["-dv", path]).text);
  must(signature.adhoc && !signature.linkerOnly, `${name}: ad-hoc signature of the bundle`);
  must(signature.runtime, `${name}: hardened runtime`);
}

function checkEntitlements(app: string): void {
  const node = join(app, "Contents", "MacOS", "obsyd-node");
  const keys = entitlementKeys(codesign(["-d", "--entitlements", "-", "--xml", node]).text);
  const wanted = [...ENTITLEMENTS];
  must(
    JSON.stringify([...keys].sort()) === JSON.stringify([...wanted].sort()),
    `obsyd-node: entitlements ${wanted.join(", ")} (has ${keys.join(", ") || "none"})`,
  );
}

function checkResources(app: string): void {
  for (const path of RESOURCES) {
    must(existsSync(join(app, "Contents", "Resources", path)), `resource ${path}`);
  }
}

function mainExecutable(app: string): string {
  const plist = readFileSync(join(app, "Contents", "Info.plist"), "utf8");
  const name = /<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)?.[1];
  if (name === undefined) throw new Failed("Info.plist names the executable");
  return name;
}

function checkSelfTest(app: string, scratch: string): void {
  const log = join(scratch, "ping.log");
  const home = join(scratch, "home");
  const exe = join(app, "Contents", "MacOS", mainExecutable(app));
  const run = spawnSync("/usr/bin/env", ["-i", `HOME=${home}`, exe, "--sidecar-self-test", log], {
    encoding: "utf8",
    timeout: 120_000,
  });
  const line = existsSync(log) ? readFileSync(log, "utf8").trim() : "(no log)";
  must(run.status === 0 && PONG.test(line), `self-test in an empty environment: ${line}`);
}

function verify(target: string, scratch: string): void {
  const app = target.endsWith(".dmg") ? copyFromDmg(target, scratch) : target;
  checkSeal(app);
  checkBinary(app, mainExecutable(app));
  checkBinary(app, "obsyd-node");
  checkEntitlements(app);
  checkResources(app);
  checkSelfTest(app, scratch);
}

const target = process.argv[2];
if (target === undefined) {
  console.error("usage: pnpm release:verify-mac <OBSYD.dmg | OBSYD.app>");
  process.exit(2);
}
// The real path: Tauri refuses to find its resources through a symbolic link in the executable's path, and the
// temporary folder of macOS is under /var, a link to /private/var (an installed app lies in /Applications).
const scratch = mkdtempSync(join(realpathSync(tmpdir()), "obsyd-verify-"));
try {
  verify(target, scratch);
  console.log("macOS build verified");
} catch (error) {
  console.error(`FAIL ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
