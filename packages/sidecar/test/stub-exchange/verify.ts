// How each exchange checks a signature, written from the exchanges' documentation with node:crypto: independent
// of ccxt and of the core (E01, ADR 0059). All keys are fictional.
import { createHash, createHmac } from "node:crypto";

export const EXCHANGES = [
  "binance",
  "bybit",
  "okx",
  "kucoin",
  "gate",
  "mexc",
  "bingx",
  "htx",
] as const;
export type ExchangeId = (typeof EXCHANGES)[number];

export interface StubAccount {
  apiKey: string;
  secret: string;
  passphrase?: string;
  scenario: "ok" | "noPermission";
}

export interface Incoming {
  method: string;
  url: URL;
  headers: Record<string, string>;
  body: string;
}

const mac = (secret: string, text: string, encoding: "hex" | "base64", hash = "sha256") =>
  createHmac(hash, secret).update(text).digest(encoding);
const query = (incoming: Incoming) => incoming.url.search.slice(1);

/** The exchange a request is meant for, by the header (or query parameter) that carries its API key. */
export function exchangeOf(incoming: Incoming): { id: ExchangeId; apiKey: string } | undefined {
  const h = incoming.headers;
  const byHeader: [string, ExchangeId][] = [
    ["x-mbx-apikey", "binance"],
    ["x-mexc-apikey", "mexc"],
    ["x-bx-apikey", "bingx"],
    ["x-bapi-api-key", "bybit"],
    ["ok-access-key", "okx"],
    ["kc-api-key", "kucoin"],
    ["key", "gate"],
  ];
  for (const [name, id] of byHeader) {
    const apiKey = h[name];
    if (apiKey !== undefined) return { id, apiKey };
  }
  const apiKey = incoming.url.searchParams.get("AccessKeyId");
  return apiKey === null ? undefined : { id: "htx", apiKey };
}

/** `text` without its last `&<name>=…`, and that value; or undefined. */
function lastParameter(text: string, name: string): [string, string] | undefined {
  const at = text.lastIndexOf(`&${name}=`);
  return at < 0 ? undefined : [text.slice(0, at), text.slice(at + name.length + 2)];
}

/** The parameters the exchange signs: the URL query, or (Binance POST) the form body. */
const paramsOf = (incoming: Incoming) =>
  incoming.method === "POST" && incoming.body !== "" ? incoming.body : query(incoming);

function signedQuery(incoming: Incoming, account: StubAccount, decode: boolean): boolean {
  const parts = lastParameter(paramsOf(incoming), "signature");
  if (parts === undefined) return false;
  const signed = decode ? decodeURIComponent(parts[0]) : parts[0];
  return parts[1] === mac(account.secret, signed, "hex");
}

const VERIFY: Record<ExchangeId, (incoming: Incoming, account: StubAccount) => boolean> = {
  binance: (i, a) => signedQuery(i, a, false),
  mexc: (i, a) => signedQuery(i, a, false),
  bingx: (i, a) => signedQuery(i, a, true),
  bybit: (i, a) => {
    const text =
      i.headers["x-bapi-timestamp"] + a.apiKey + i.headers["x-bapi-recv-window"] + paramsOf(i);
    return i.headers["x-bapi-sign"] === mac(a.secret, text, "hex");
  },
  okx: (i, a) => {
    const text =
      i.headers["ok-access-timestamp"] + i.method + i.url.pathname + i.url.search + i.body;
    return (
      i.headers["ok-access-passphrase"] === a.passphrase &&
      i.headers["ok-access-sign"] === mac(a.secret, text, "base64")
    );
  },
  kucoin: (i, a) => {
    const text = i.headers["kc-api-timestamp"] + i.method + i.url.pathname + i.url.search + i.body;
    return (
      i.headers["kc-api-key-version"] === "2" &&
      i.headers["kc-api-passphrase"] === mac(a.secret, a.passphrase ?? "", "base64") &&
      i.headers["kc-api-sign"] === mac(a.secret, text, "base64")
    );
  },
  gate: (i, a) => {
    const body = createHash("sha512").update(i.body).digest("hex");
    const raw = decodeURIComponent(query(i));
    const text = [i.method, i.url.pathname, raw, body, i.headers.timestamp].join("\n");
    return i.headers.sign === mac(a.secret, text, "hex", "sha512");
  },
  htx: (i, a) => {
    const parts = lastParameter(query(i), "Signature");
    if (parts === undefined) return false;
    const text = [i.method, i.url.host, i.url.pathname, parts[0]].join("\n");
    return decodeURIComponent(parts[1]) === mac(a.secret, text, "base64");
  },
};

/** The account whose key and signature the request carries, if any. */
export function signer(incoming: Incoming, accounts: StubAccount[]): StubAccount | undefined {
  const target = exchangeOf(incoming);
  if (target === undefined) return undefined;
  const account = accounts.find((candidate) => candidate.apiKey === target.apiKey);
  return account !== undefined && VERIFY[target.id](incoming, account) ? account : undefined;
}
