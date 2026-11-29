// The `exchange` block of an own exchange adapter (E09, ADR 0091): the reads it may ask and how its exchange
// signs. The core reads the same block from the installed version and signs by it, so every word is checked here
// before the package is trusted; the core checks it again.

const PLACEMENT = /^(header:[A-Za-z0-9-]{1,64}|query:[A-Za-z0-9_.-]{1,64})$/;
const PATH = /^\/[A-Za-z0-9\-_.~/]{0,255}$/;
const PARTS = new Set(["timestamp", "method", "path", "query", "apiKey"]);
const SIGNING_FIELDS = new Set([
  "algorithm",
  "encoding",
  "timestamp",
  "apiKey",
  "signature",
  "prehash",
  "separator",
]);

type Fields = Record<string, unknown>;

/** Whether a text holds a control character (below the space, or DEL). */
function hasControl(text: string): boolean {
  return [...text].some((char) => {
    const code = char.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

function object(value: unknown): Fields | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Fields)
    : null;
}

function only(fields: Fields, allowed: ReadonlySet<string>): string | null {
  const extra = Object.keys(fields).find((key) => !allowed.has(key));
  return extra === undefined ? null : `${extra}: not a field of the block`;
}

function read(value: unknown): string | null {
  const fields = object(value);
  if (fields === null) return "a read is { method, path }";
  const extra = only(fields, new Set(["method", "path"]));
  if (extra !== null) return extra;
  if (fields.method !== "GET") return "reads are GET only";
  const path = fields.path;
  if (typeof path !== "string" || !PATH.test(path)) return "a path from / without a query";
  return path.split("/").some((part) => part === "." || part === "..")
    ? "no . or .. in a path"
    : null;
}

function reads(value: unknown): string | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 16) return "1 to 16 reads";
  for (const item of value) {
    const problem = read(item);
    if (problem !== null) return problem;
  }
  const paths = value.map((item) => (item as Fields).path);
  return new Set(paths).size === paths.length ? null : "each path at most once";
}

function timestamp(value: unknown): string | null {
  const fields = object(value);
  if (fields === null || only(fields, new Set(["unit", "in"])) !== null) return "{ unit, in }";
  if (fields.unit !== "ms" && fields.unit !== "s") return 'a unit of "ms" or "s"';
  return typeof fields.in === "string" && PLACEMENT.test(fields.in) ? null : "a placement";
}

function prehash(value: unknown): string | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 5) return "1 to 5 parts";
  if (!value.every((part) => typeof part === "string" && PARTS.has(part)))
    return "a part the core knows";
  return new Set(value).size === value.length ? null : "each part at most once";
}

function separator(value: unknown): string | null {
  if (value === undefined) return null;
  return typeof value === "string" && value.length <= 8 && /^[\x20-\x7e]*$/.test(value)
    ? null
    : "at most 8 printable characters";
}

function signing(value: unknown): string | null {
  const fields = object(value);
  if (fields === null) return "the signing is an object";
  const extra = only(fields, SIGNING_FIELDS);
  if (extra !== null) return extra;
  if (fields.algorithm !== "hmac-sha256" && fields.algorithm !== "hmac-sha512") {
    return 'an algorithm of "hmac-sha256" or "hmac-sha512"';
  }
  if (fields.encoding !== "hex" && fields.encoding !== "base64") return "hex or base64";
  const places = [fields.apiKey, fields.signature];
  if (!places.every((place) => typeof place === "string" && PLACEMENT.test(place))) {
    return "apiKey and signature are placements";
  }
  const problem =
    timestamp(fields.timestamp) ?? prehash(fields.prehash) ?? separator(fields.separator);
  if (problem !== null) return problem;
  const all = [...places, (fields.timestamp as Fields).in];
  return new Set(all).size === all.length ? null : "the time, the key and the signature apart";
}

/** The rule of the `exchange` field. */
export function exchangeRule(value: unknown): string | null {
  const fields = object(value);
  if (fields === null) return "an object of name, reads and signing";
  const extra = only(fields, new Set(["name", "reads", "signing"]));
  if (extra !== null) return extra;
  const name = fields.name;
  if (typeof name !== "string" || name.length < 1 || name.length > 32 || hasControl(name)) {
    return "a name of 1 to 32 characters";
  }
  return reads(fields.reads) ?? signing(fields.signing);
}

/** What a manifest of `kind` breaks about adapters: field and detail, or none. */
export function adapterProblems(
  fields: Fields,
): { field: string; detail: string; missing?: true }[] {
  if (fields.kind !== "adapter") {
    return fields.exchange === undefined
      ? []
      : [{ field: "exchange", detail: "only for adapters" }];
  }
  const found: { field: string; detail: string; missing?: true }[] = [];
  if (fields.exchange === undefined)
    found.push({ field: "exchange", detail: "required", missing: true });
  const requests = fields.requests as string[];
  if (requests.length !== 2 || !requests.includes("network") || !requests.includes("exchange")) {
    found.push({ field: "requests", detail: "an adapter requests network and exchange only" });
  }
  const hosts = fields.hosts as string[] | undefined;
  if (hosts !== undefined && (hosts.length !== 1 || hosts[0]?.startsWith("*."))) {
    found.push({ field: "hosts", detail: "an adapter names exactly its exchange's host" });
  }
  for (const field of ["contracts", "steps"]) {
    if (fields[field] !== undefined) found.push({ field, detail: "not for adapters" });
  }
  return found;
}
