// The signing of an own exchange adapter (E09, ADR 0091) written once more with Node's own HMAC, to check the
// core's vectors: the core builds the same URL and headers with the vault's HMAC.
import { createHmac } from "node:crypto";

export interface Signing {
  algorithm: "hmac-sha256" | "hmac-sha512";
  encoding: "hex" | "base64";
  timestamp: { unit: "ms" | "s"; in: string };
  apiKey: string;
  signature: string;
  prehash: string[];
  separator?: string;
}

export interface Case {
  name: string;
  host: string;
  signing: Signing;
  path: string;
  query: [string, string][];
  apiKey: string;
  secret: string;
  nowMs: number;
}

export interface Signed {
  url: string;
  headers: Record<string, string>;
}

/** RFC 3986: only the unreserved characters stay as they are. */
export function encode(text: string): string {
  return encodeURIComponent(text).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function place(spec: string): ["header" | "query", string] {
  const [where, name] = spec.split(":") as ["header" | "query", string];
  return [where, name];
}

export function sign(input: Case): Signed {
  const { signing } = input;
  const time = String(
    signing.timestamp.unit === "ms" ? input.nowMs : Math.floor(input.nowMs / 1000),
  );
  const pairs: [string, string][] = [...input.query];
  const headers: Record<string, string> = {};
  for (const [spec, value] of [
    [signing.timestamp.in, time],
    [signing.apiKey, input.apiKey],
  ] as const) {
    const [where, name] = place(spec);
    if (where === "query") pairs.push([name, value]);
    else headers[name] = value;
  }
  const query = pairs.map(([name, value]) => `${encode(name)}=${encode(value)}`).join("&");
  const parts: Record<string, string> = {
    timestamp: time,
    method: "GET",
    path: input.path,
    query,
    apiKey: input.apiKey,
  };
  const prehash = signing.prehash.map((part) => parts[part]).join(signing.separator ?? "");
  const hash = signing.algorithm === "hmac-sha256" ? "sha256" : "sha512";
  const mac = createHmac(hash, input.secret).update(prehash).digest(signing.encoding);
  const [where, name] = place(signing.signature);
  let full = query;
  if (where === "query") full = `${query}${query === "" ? "" : "&"}${encode(name)}=${encode(mac)}`;
  else headers[name] = mac;
  const url = `https://${input.host}${input.path}${full === "" ? "" : `?${full}`}`;
  return { url, headers };
}
