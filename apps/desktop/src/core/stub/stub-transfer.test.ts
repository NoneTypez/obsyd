import { describe, expect, it } from "vitest";
import { createStubTransfer, DEMO_HASH, sendPreset } from "./stub-transfer";

const request = (asset: string, amount: string) => ({
  walletId: "w1",
  network: "evm:1",
  asset,
  to: "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8",
  amount,
});

describe("the send states of the reference", () => {
  it("opens the form, the wrong address, the signing and the result", () => {
    expect(sendPreset("send")?.fields).toEqual({
      to: "0x3f9d8e41b7a20c65f93d1a84e05b6c27d9f1c2e8",
      asset: "evm:1|ETH",
      amount: "0.40",
    });
    expect(sendPreset("send-error")?.fields.to).toBe("0x12ab…zz");
    expect(sendPreset("send-signing")?.phase).toEqual({ kind: "signing" });
    expect(sendPreset("send-done")?.phase).toEqual({
      kind: "sent",
      hash: DEMO_HASH,
      amount: "0.40",
      asset: "ETH",
    });
    expect(sendPreset("send")?.assets.map((asset) => asset.label)).toEqual([
      "ETH",
      "USDC",
      "ARB",
      "OP",
    ]);
    expect(sendPreset("evm-add")).toBeUndefined();
  });

  it("quotes the same fee with the exact native total, none for a token", async () => {
    const service = createStubTransfer(undefined);
    expect((await service.quote(request("ETH", "0.40"))).total).toEqual({
      raw: "400400050000000000",
      decimals: 18,
    });
    expect((await service.quote(request("USDC", "25"))).total).toBeNull();
    expect(await service.send(request("ETH", "0.40"))).toEqual({ hash: DEMO_HASH });
  });

  it("never finishes a transfer in the signing state", async () => {
    const pending = createStubTransfer("send-signing").send(request("ETH", "0.40"));
    const settled = await Promise.race([
      pending.then(() => true),
      new Promise((r) => setTimeout(() => r(false), 20)),
    ]);
    expect(settled).toBe(false);
  });
});
