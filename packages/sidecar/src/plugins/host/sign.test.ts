// `ctx.sign.evm` and `ctx.chain.evm` on the host (PL02, ADR 0082) against a local JSON-RPC node and a stand-in core:
// the transaction comes from the target's wallet, the core is asked with the run and wallet of the spec, a call
// with data is `call` with its contract, a transfer is `native`, and the core's refusals become the plugin's codes.
import { type Hex, keccak256 } from "viem";
import { describe, expect, it } from "vitest";
import { ErrorCode } from "../../rpc.ts";
import { type Asked, account, CONTRACT, core, node } from "./chain.testing.ts";
import { chainRead } from "./chain.ts";
import { RUN, WALLET_ID } from "./host.testing.ts";
import { signEvm } from "./sign.ts";

async function scope(asked: Asked[], sent: Hex[], refuse?: number) {
  return {
    runId: RUN,
    mode: "live" as const,
    wallet: { id: WALLET_ID, address: account.address },
    rpc: { "evm:1": await node(sent) },
    core: core(asked, refuse),
  };
}

async function codeOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

describe("signEvm", () => {
  it("asks the core to sign a contract call of the target's wallet and sends exactly the signed bytes", async () => {
    const asked: Asked[] = [];
    const sent: Hex[] = [];
    const reply = await signEvm(
      { chainId: 1, to: CONTRACT, data: "0x4e71d92d", value: "5" },
      await scope(asked, sent),
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]?.method).toBe("sign_request");
    expect(asked[0]?.params).toMatchObject({
      runId: RUN,
      walletId: WALLET_ID,
      network: "evm:1",
      kind: "call",
      claim: { recipient: CONTRACT, amount: "5", contract: CONTRACT },
    });
    expect(sent).toHaveLength(1);
    expect(reply).toEqual({ hash: keccak256(sent[0] as Hex), simulated: false });
  });

  it("asks a transfer without data as native, without a contract", async () => {
    const asked: Asked[] = [];
    await signEvm({ chainId: 1, to: CONTRACT, value: "7" }, await scope(asked, []));
    expect(asked[0]?.params).toMatchObject({
      kind: "native",
      claim: { recipient: CONTRACT, amount: "7" },
    });
    expect(asked[0]?.params.claim).not.toHaveProperty("contract");
  });

  it.each([
    [ErrorCode.NotAllowlisted, "notAllowed"],
    [ErrorCode.ClaimMismatch, "notAllowed"],
    [ErrorCode.RunLimit, "limit"],
    [ErrorCode.RunStopped, "stopped"],
    [ErrorCode.RunPaused, "stopped"],
    [ErrorCode.SigningFailed, "network"],
  ])("turns the core's refusal %i into %s and sends nothing", async (refusal, code) => {
    const sent: Hex[] = [];
    const call = signEvm(
      { chainId: 1, to: CONTRACT, data: "0x00" },
      await scope([], sent, refusal),
    );
    expect(await codeOf(call)).toBe(code);
    expect(sent).toEqual([]);
  });

  it("refuses a network the core gave no source for, a target without an EVM wallet and bad fields", async () => {
    const base = await scope([], []);
    expect(await codeOf(signEvm({ chainId: 10, to: CONTRACT }, base))).toBe("missing");
    expect(await codeOf(signEvm({ chainId: 1, to: CONTRACT }, { ...base, wallet: null }))).toBe(
      "missing",
    );
    for (const bad of [{ to: "0x12" }, { value: "1.5" }, { data: "0x1" }, { chainId: 0 }]) {
      expect(await codeOf(signEvm({ chainId: 1, to: CONTRACT, ...bad }, base))).toBe("invalid");
    }
  });
});

describe("chainRead", () => {
  it("reads a call, a native balance and a receipt not yet mined", async () => {
    const rpc = { "evm:1": await node([]) };
    expect(await chainRead("call", { chainId: 1, to: CONTRACT, data: "0x" }, rpc)).toBe("0x2a");
    expect(await chainRead("balance", { chainId: 1, address: CONTRACT }, rpc)).toBe(
      "1000000000000000000",
    );
    expect(await chainRead("receipt", { chainId: 1, hash: `0x${"ab".repeat(32)}` }, rpc)).toBe(
      "pending",
    );
    expect(await codeOf(chainRead("logs", {}, rpc))).toBe("invalid");
  });
});
