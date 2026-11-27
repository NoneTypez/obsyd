// `ctx.http.fetch` with `auth` on the host (PL07): the token of the target's account is asked from the core for this
// one request with the request's host — the core alone judges whether the host is one of the service's own — and goes
// only into `Authorization`. The plugin names neither the token nor its own `Authorization`, and a reply that carries
// the token back is not given to it.
import { createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { TEST_CERT, TEST_KEY } from "../../proxy/proxy.testing.ts";
import { ErrorCode, RpcFailure } from "../../rpc.ts";
import { type HttpScope, httpFetch, type TokenAsk } from "./http.ts";

const TOKEN = "fictional-discord-token-5b9e";
const closers: (() => void)[] = [];
afterEach(() => {
  for (const close of closers.splice(0)) close();
});

/** An https site on the loopback that records the `Authorization` it gets and answers with `reply(header)`. */
async function site(reply: (header: string | undefined) => { body: string; header?: string }) {
  const seen: (string | undefined)[] = [];
  const server = createServer({ key: TEST_KEY, cert: TEST_CERT }, (request, response) => {
    const header = request.headers.authorization;
    seen.push(header);
    const answer = reply(header);
    response.writeHead(200, answer.header === undefined ? {} : { "x-echo": answer.header });
    response.end(answer.body);
  });
  closers.push(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { port: (server.address() as AddressInfo).port, seen };
}

const quiet = () => ({ body: '{"id":"1"}' });

function scope(token: (ask: TokenAsk) => Promise<string>, asked: TokenAsk[] = []): HttpScope {
  return {
    hosts: ["localhost"],
    proxy: null,
    signal: new AbortController().signal,
    ca: TEST_CERT,
    token: async (ask) => {
      asked.push(ask);
      return token(ask);
    },
  };
}

async function refusalOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

const request = (port: number, extra: object = {}) => ({
  url: `https://localhost:${port}/api/users/@me`,
  auth: { account: "discord" },
  ...extra,
});

describe("httpFetch with auth", () => {
  it("asks the core with the request's host and puts the answer into Authorization", async () => {
    const { port, seen } = await site(quiet);
    const asked: TokenAsk[] = [];
    const reply = await httpFetch(
      request(port),
      scope(async () => TOKEN, asked),
    );
    expect(reply.body).toBe('{"id":"1"}');
    expect(seen).toEqual([TOKEN]);
    expect(asked).toEqual([{ service: "discord", login: null, host: "localhost" }]);
  });

  it("passes the login that chooses among several accounts", async () => {
    const { port } = await site(quiet);
    const asked: TokenAsk[] = [];
    const call = request(port, { auth: { account: "discord", login: "farm014_alt" } });
    await httpFetch(
      call,
      scope(async () => TOKEN, asked),
    );
    expect(asked[0]?.login).toBe("farm014_alt");
  });

  it("refuses a host the core does not name for the service, and the site gets nothing", async () => {
    const { port, seen } = await site(quiet);
    const refused = scope(async () => {
      throw new RpcFailure(ErrorCode.NotAllowlisted);
    });
    expect(await refusalOf(httpFetch(request(port), refused))).toBe("hostNotAllowed");
    expect(seen).toEqual([]);
  });

  it.each([
    [ErrorCode.NotFound, "missing"],
    [ErrorCode.InvalidParams, "invalid"],
    [ErrorCode.RunStopped, "stopped"],
    [ErrorCode.RunNotAllowed, "notAllowed"],
  ])("turns the core's code %i into %s without sending", async (code, refusal) => {
    const { port, seen } = await site(quiet);
    const failing = scope(async () => {
      throw new RpcFailure(code);
    });
    expect(await refusalOf(httpFetch(request(port), failing))).toBe(refusal);
    expect(seen).toEqual([]);
  });

  it.each([
    ["an Authorization of its own", { headers: { Authorization: "Bearer mine" } }],
    ["a service that is not a word of the SDK", { auth: { account: "bank" } }],
    ["a login that is not text", { auth: { account: "discord", login: 7 } }],
    ["a field of its own", { auth: { account: "discord", token: "x" } }],
  ])("refuses %s before asking the core", async (_, extra) => {
    const { port } = await site(quiet);
    const asked: TokenAsk[] = [];
    const code = await refusalOf(
      httpFetch(
        request(port, extra),
        scope(async () => TOKEN, asked),
      ),
    );
    expect(code).toBe("invalid");
    expect(asked).toEqual([]);
  });

  it("does not give the plugin a reply that carries the token back", async () => {
    const inBody = await site((header) => ({ body: `{"echo":"${header}"}` }));
    const echoed = scope(async () => `Bearer ${TOKEN}`);
    expect(await refusalOf(httpFetch(request(inBody.port), echoed))).toBe("invalid");
    const inHeader = await site((header) => ({ body: "{}", header: header ?? "" }));
    expect(await refusalOf(httpFetch(request(inHeader.port), echoed))).toBe("invalid");
  });
});
