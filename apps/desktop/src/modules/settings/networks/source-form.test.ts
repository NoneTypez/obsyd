import { describe, expect, it } from "vitest";
import type { NetworkSource } from "../../../core/settings-service";
import { draftOf, edited, KEPT_MASK, startForm } from "./source-form";

const ethereum: NetworkSource = {
  network: "evm:1",
  name: "Ethereum",
  ownChainId: null,
  mode: "custom",
  rpcUrl: "https://eth-mainnet.g.alchemy.example/v2",
  service: "Alchemy",
  keySet: true,
};
const bitcoin: NetworkSource = {
  ...ethereum,
  network: "bitcoin",
  mode: "default",
  rpcUrl: null,
  service: null,
  keySet: false,
};

describe("the form of a network's source (S02)", () => {
  it("starts from the stored source: its mode, address and dots for a kept key", () => {
    expect(startForm(ethereum)).toEqual({
      mode: "custom",
      url: ethereum.rpcUrl,
      key: "",
      kept: true,
      step: "edit",
    });
    expect(startForm(bitcoin)).toEqual({
      mode: "default",
      url: "",
      key: "",
      kept: false,
      step: "edit",
    });
    expect(KEPT_MASK).toHaveLength(28);
  });

  it("asks the core to keep the stored key while the dots stand, and drops it when the field is emptied", () => {
    expect(draftOf(ethereum, startForm(ethereum))).toEqual({
      network: "evm:1",
      mode: "custom",
      rpcUrl: ethereum.rpcUrl,
      apiKey: null,
    });
    const typed = edited(startForm(ethereum), { key: "new-key", kept: false });
    expect(draftOf(ethereum, typed).apiKey).toBe("new-key");
    const emptied = edited(startForm(ethereum), { key: "", kept: false });
    expect(draftOf(ethereum, emptied).apiKey).toBe("");
    expect(draftOf(bitcoin, startForm(bitcoin)).apiKey).toBe(null);
  });

  it("sends no address or key for the default source", () => {
    const back = edited(startForm(ethereum), { mode: "default" });
    expect(draftOf(ethereum, back)).toEqual({
      network: "evm:1",
      mode: "default",
      rpcUrl: null,
      apiKey: null,
    });
  });

  it("goes back to editing when a field changes after a check", () => {
    const checked = { ...startForm(ethereum), step: "ok" as const };
    expect(edited(checked, { url: "https://rpc.example.org" }).step).toBe("edit");
  });
});
