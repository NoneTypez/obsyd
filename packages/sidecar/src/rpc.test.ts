import { describe, expect, it } from "vitest";
import { ErrorCode, LineSplitter, Peer, RpcFailure } from "./rpc.ts";

function pair(handlers: ConstructorParameters<typeof Peer>[1] = {}) {
  const written: string[] = [];
  const peer = new Peer((line) => written.push(line), handlers);
  const lastMessage = () => JSON.parse(written.at(-1) ?? "null");
  return { peer, written, lastMessage };
}

describe("LineSplitter", () => {
  it("splits chunks into complete lines and keeps the rest", () => {
    const splitter = new LineSplitter(64);
    expect(splitter.push('{"a":1}\n{"b"')).toEqual(['{"a":1}']);
    expect(splitter.push(":2}\n")).toEqual(['{"b":2}']);
  });

  it("refuses a line longer than the limit", () => {
    const splitter = new LineSplitter(8);
    expect(() => splitter.push("x".repeat(9))).toThrow("longer than the limit");
  });
});

describe("Peer", () => {
  it("answers a request of the core with the result of its handler", async () => {
    const { peer, lastMessage } = pair({ ping: async () => ({ pong: true }) });
    await peer.receive('{"jsonrpc":"2.0","id":5,"method":"ping","params":{}}');
    expect(lastMessage()).toEqual({ jsonrpc: "2.0", id: 5, result: { pong: true } });
  });

  it("answers an unknown method and a broken line with the standard codes", async () => {
    const { peer, lastMessage } = pair();
    await peer.receive('{"jsonrpc":"2.0","id":1,"method":"nope","params":{}}');
    expect(lastMessage().error.code).toBe(ErrorCode.MethodNotFound);
    await peer.receive("not json");
    expect(lastMessage()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: ErrorCode.ParseError, message: "the message is not JSON" },
    });
  });

  it("turns a failure of a handler into an error with a fixed text and no value", async () => {
    const { peer, lastMessage } = pair({
      crash: async () => {
        throw new Error("fictional value inside");
      },
      refuse: async () => {
        throw new RpcFailure(ErrorCode.InvalidParams);
      },
    });
    await peer.receive('{"jsonrpc":"2.0","id":2,"method":"crash","params":{}}');
    expect(lastMessage().error).toEqual({ code: ErrorCode.Internal, message: "the call failed" });
    await peer.receive('{"jsonrpc":"2.0","id":3,"method":"refuse","params":{}}');
    expect(lastMessage().error.code).toBe(ErrorCode.InvalidParams);
  });

  it("numbers its own requests and resolves them with the core's answers", async () => {
    const { peer, written } = pair();
    const first = peer.request("sign_exchange_request", { a: 1 }, 1000);
    const second = peer.request("sign_exchange_request", { a: 2 }, 1000);
    const ids = written.map((line) => JSON.parse(line).id);
    expect(ids).toEqual([1, 2]);
    await peer.receive('{"jsonrpc":"2.0","id":2,"result":"two"}');
    await peer.receive(
      '{"jsonrpc":"2.0","id":1,"error":{"code":-32010,"message":"the vault is locked"}}',
    );
    await expect(second).resolves.toBe("two");
    await expect(first).rejects.toMatchObject({ code: ErrorCode.Locked });
  });

  it("sends a notification without an id and expects no answer", () => {
    const { peer, lastMessage } = pair();
    peer.notify("log", { level: "info", text: "adapter ready" });
    expect(lastMessage()).toEqual({
      jsonrpc: "2.0",
      method: "log",
      params: { level: "info", text: "adapter ready" },
    });
  });

  it("does not answer a notification of the core", async () => {
    const { peer, written } = pair({ ping: async () => ({}) });
    await peer.receive('{"jsonrpc":"2.0","method":"ping","params":{}}');
    expect(written).toEqual([]);
  });

  it("knows the busy code of the core", () => {
    expect(ErrorCode.Busy).toBe(-32017);
  });

  it("gives up on a request the core does not answer in time", async () => {
    const { peer } = pair();
    await expect(peer.request("sign_exchange_request", {}, 10)).rejects.toThrow("timed out");
  });
});
