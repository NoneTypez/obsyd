// A stub exchange for the signing test (T00f, ADR 0028). It checks the signature of a private request the way
// Binance, Bybit v5 and OKX do, with node:crypto (independent of ccxt and of the core), and answers 200 or
// 401. The fictional credentials come from its environment; the sidecar never sees them. It prints
// `listening <port>` when ready.
import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";

const SECRET = process.env.STUB_SECRET ?? "";
const API_KEY = process.env.STUB_API_KEY ?? "";
const PASSPHRASE = process.env.STUB_PASSPHRASE ?? "";

const mac = (text: string, encoding: "hex" | "base64") =>
  createHmac("sha256", SECRET).update(text).digest(encoding);
const header = (request: IncomingMessage, name: string) => String(request.headers[name] ?? "");

function binance(request: IncomingMessage, url: URL): boolean {
  const query = url.search.slice(1);
  const at = query.lastIndexOf("&signature=");
  return (
    at > 0 &&
    header(request, "x-mbx-apikey") === API_KEY &&
    query.slice(at + 11) === mac(query.slice(0, at), "hex")
  );
}

function bybit(request: IncomingMessage, url: URL): boolean {
  const text =
    header(request, "x-bapi-timestamp") +
    API_KEY +
    header(request, "x-bapi-recv-window") +
    url.search.slice(1);
  return (
    header(request, "x-bapi-api-key") === API_KEY &&
    header(request, "x-bapi-sign") === mac(text, "hex")
  );
}

function okx(request: IncomingMessage, url: URL, body: string): boolean {
  const text =
    header(request, "ok-access-timestamp") + request.method + url.pathname + url.search + body;
  return (
    header(request, "ok-access-key") === API_KEY &&
    header(request, "ok-access-passphrase") === PASSPHRASE &&
    header(request, "ok-access-sign") === mac(text, "base64")
  );
}

function answer(path: string, accepted: boolean): unknown {
  if (path.startsWith("/api/v5/")) return { code: accepted ? "0" : "50113", msg: "", data: [] };
  if (path.startsWith("/v5/"))
    return { retCode: accepted ? 0 : 10004, retMsg: accepted ? "OK" : "error sign", result: {} };
  return accepted
    ? { balances: [] }
    : { code: -1022, msg: "Signature for this request is not valid." };
}

const server = createServer((request, response) => {
  let body = "";
  request.on("data", (chunk: Buffer) => {
    body += chunk.toString("utf8");
  });
  request.on("end", () => {
    const url = new URL(request.url ?? "/", "http://stub.test");
    const path = url.pathname;
    let accepted = false;
    if (path.startsWith("/api/v3/")) accepted = binance(request, url);
    else if (path.startsWith("/v5/")) accepted = bybit(request, url);
    else if (path.startsWith("/api/v5/")) accepted = okx(request, url, body);
    response.writeHead(accepted ? 200 : 401, { "content-type": "application/json" });
    response.end(JSON.stringify(answer(path, accepted)));
  });
});

server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  process.stdout.write(`listening ${port}\n`);
});
process.stdin.resume();
process.stdin.on("end", () => process.exit(0));
