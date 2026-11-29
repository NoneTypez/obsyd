// The manifest of a plugin package (PL06; ADR 0080 p. 4, ADR 0081). Every field has one rule; an unknown or
// missing field is a problem, and a manifest with any problem installs nothing.
import type { PluginManifest } from "@obsyd/plugin-sdk";
import { isAddress } from "viem";
import { adapterProblems, exchangeRule } from "./exchange-spec.ts";
import type { ManifestRule, Problem } from "./problems.ts";
import { hasExtension } from "./rules.ts";

type Rule = (value: unknown, files: ReadonlySet<string>) => string | null;

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const STEP = /^[a-z][a-z0-9_]{0,31}$/;
const NETWORK = /^evm:([1-9]\d{0,15})$/;
const ENTRY_EXTENSIONS = [".ts", ".mts", ".js", ".mjs"];
const REQUESTS = new Set(["network", "browser", "signing", "exchange"]);

function text(min: number, max: number): Rule {
  return (value) =>
    typeof value === "string" && value.length >= min && value.length <= max
      ? null
      : `a text of ${min} to ${max} characters`;
}

function matches(pattern: RegExp, what: string): Rule {
  return (value) => (typeof value === "string" && pattern.test(value) ? null : what);
}

/** A list of unique texts, each passing `each`; the first problem is the answer. */
function list(each: (item: string) => string | null, empty: boolean): Rule {
  return (value) => {
    if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
      return "a list of texts";
    }
    if (!empty && value.length === 0) return "at least one";
    if (new Set(value).size !== value.length) return "each one at most once";
    for (const item of value as string[]) {
      const problem = each(item);
      if (problem !== null) return `${JSON.stringify(item)}: ${problem}`;
    }
    return null;
  };
}

const entry: Rule = (value, files) => {
  if (typeof value !== "string") return "a path inside the folder";
  const parts = value.split("/");
  if (value.includes("\\") || parts.some((part) => part === "" || part === "." || part === "..")) {
    return "a relative path inside the folder, with / separators";
  }
  if (!hasExtension(value, ENTRY_EXTENSIONS)) return "a .ts, .mts, .js or .mjs file";
  return files.has(value) ? null : "no such file in the package";
};

function host(item: string): string | null {
  const name = item.startsWith("*.") ? item.slice(2) : item;
  const labels = name.split(".");
  if (labels.length < 2 || name.length > 253) return "a host name such as api.example.org";
  if (!labels.every((label) => LABEL.test(label))) return "lower-case letters, digits and -";
  return /^[a-z]/.test(labels.at(-1) ?? "") ? null : "a host name, not an address";
}

function contract(item: string): string | null {
  return /^0x[0-9a-fA-F]{40}$/.test(item) && isAddress(item, { strict: true })
    ? null
    : "an EVM address: 0x and 40 hex digits, mixed case only as EIP-55";
}

const contracts: Rule = (value) => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return "an object of evm:<chain id> to contract lists";
  }
  for (const [key, addresses] of Object.entries(value)) {
    const id = NETWORK.exec(key)?.[1];
    if (id === undefined || Number(id) > Number.MAX_SAFE_INTEGER)
      return `${key}: not evm:<chain id>`;
    const problem = list(contract, false)(addresses, new Set());
    if (problem !== null) return `${key}: ${problem}`;
    const folded = (addresses as string[]).map((address) => address.toLowerCase());
    if (new Set(folded).size !== folded.length) return `${key}: each contract at most once`;
  }
  return null;
};

const RULES: Readonly<Record<keyof PluginManifest, Rule>> = {
  id: matches(ID, "1 to 64 of a-z, 0-9 and -, starting with a letter or a digit"),
  name: text(1, 64),
  version: matches(SEMVER, "a version by Semantic Versioning 2.0.0, such as 1.0.0"),
  description: text(1, 200),
  entry,
  kind: (value) => (value === "task" || value === "adapter" ? null : '"task" or "adapter"'),
  sdk: (value) => (value === 1 ? null : "1: the SDK level of this OBSYD"),
  requests: list((item) => (REQUESTS.has(item) ? null : "not a request OBSYD knows"), true),
  hosts: list(host, false),
  contracts,
  steps: list((item) => (STEP.test(item) ? null : "1 to 32 of a-z, 0-9 and _, from a-z"), true),
  exchange: exchangeRule,
};

const OPTIONAL = new Set(["name", "hosts", "contracts", "steps", "exchange"]);
const PAIRED = new Set(["kind", "requests", "hosts", "contracts", "steps", "exchange"]);

function fieldProblem(field: string, detail: string, rule: ManifestRule = "invalid"): Problem {
  return { code: "manifest", path: "manifest.json", field, rule, detail };
}

/** `hosts` go with the requests that leave for a site: `network` (`ctx.http`) and `browser` (its pages, PL03). */
const HOSTED = ["network", "browser"];

function hostsProblem(manifest: Record<string, unknown>): Problem | null {
  const requests: unknown[] = Array.isArray(manifest.requests) ? manifest.requests : [];
  const leaves = requests.some((request) => HOSTED.includes(request as string));
  if (leaves && manifest.hosts === undefined) {
    return fieldProblem("hosts", "required with the network or browser request", "missing");
  }
  if (!leaves && manifest.hosts !== undefined) {
    return fieldProblem("hosts", "only with the network or browser request");
  }
  return null;
}

/** Checks a parsed `manifest.json` against the rules; `files` are the package's paths. */
export function checkManifest(
  value: unknown,
  files: ReadonlySet<string>,
): { manifest: PluginManifest | null; problems: Problem[] } {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return {
      manifest: null,
      problems: [{ code: "manifest", path: "manifest.json", detail: "not a JSON object" }],
    };
  }
  const fields = value as Record<string, unknown>;
  const problems: Problem[] = [];
  for (const field of Object.keys(fields).filter((key) => !(key in RULES))) {
    problems.push(fieldProblem(field, "not a field of the manifest", "unknown"));
  }
  for (const [field, rule] of Object.entries(RULES)) {
    const present = fields[field] !== undefined;
    if (!present && !OPTIONAL.has(field)) problems.push(fieldProblem(field, "required", "missing"));
    const problem = present ? rule(fields[field], files) : null;
    if (problem !== null) problems.push(fieldProblem(field, problem));
  }
  // The pair of `requests` and `hosts` is judged only when both fields passed their own rules.
  const judged = !problems.some(
    (problem) => problem.field === "hosts" || problem.field === "requests",
  );
  const hosts = judged ? hostsProblem(fields) : null;
  if (hosts !== null) problems.push(hosts);
  // What an adapter may ask (E09) is judged once the fields it pairs passed their own rules.
  if (!problems.some((problem) => PAIRED.has(problem.field ?? ""))) {
    for (const { field, detail, missing } of adapterProblems(fields)) {
      problems.push(fieldProblem(field, detail, missing ? "missing" : "invalid"));
    }
  }
  return { manifest: problems.length === 0 ? (value as PluginManifest) : null, problems };
}
