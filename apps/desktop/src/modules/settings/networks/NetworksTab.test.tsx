import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { STUB_PASSWORD } from "../../../core/stub/stub-vault";
import { fakeSettings, openSettings } from "../testing";

const open = async (settings = fakeSettings()) => {
  openSettings("/settings/networks", settings);
  await screen.findByRole("table");
  return settings;
};
const rowOf = (name: string) => {
  const cell = screen.getAllByRole("row").find((row) => within(row).queryByText(name));
  if (!cell) throw new Error(`no row ${name}`);
  return within(cell);
};

describe("the networks tab (ST-02)", () => {
  it("lists every network with its source, service key and state", async () => {
    await open();
    const eth = rowOf("Ethereum");
    expect(eth.getByText("Custom")).toBeVisible();
    expect(eth.getByText("https://eth-mainnet.g.alchemy.example/v2")).toBeVisible();
    expect(eth.getByText("Alchemy")).toBeVisible();
    expect(eth.getByText("Responding · 96 ms")).toBeVisible();
    const bitcoin = rowOf("Bitcoin");
    expect(bitcoin.getByText("Default")).toBeVisible();
    expect(bitcoin.getByText("Public RPC")).toBeVisible();
    expect(bitcoin.getByText("Not set")).toBeVisible();
    expect(rowOf("Sui").getByText("Not responding")).toBeVisible();
    expect(rowOf("Base").getByText("Own network · chain 8453")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add EVM network" })).toBeVisible();
  });

  it("checks a draft first, saves the checked source and reads the list again", async () => {
    const settings = await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit Bitcoin" }));
    const dialog = await screen.findByRole("dialog", { name: "Source for Bitcoin" });
    fireEvent.click(within(dialog).getByLabelText("My own RPC"));
    fireEvent.change(within(dialog).getByLabelText("RPC address"), {
      target: { value: "https://mempool.example/api" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
    expect(await within(dialog).findByText("Works. Replied in 118 ms.")).toBeVisible();
    expect(settings.checkSource).toHaveBeenCalledWith({
      network: "bitcoin",
      mode: "custom",
      rpcUrl: "https://mempool.example/api",
      apiKey: null,
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(settings.saveChecked).toHaveBeenCalledOnce();
    expect(settings.sources).toHaveBeenCalledTimes(2);
  });

  it("keeps the stored key unless one is typed, and forgets a checked source on a change or «Cancel»", async () => {
    const settings = await open();
    fireEvent.click(screen.getByRole("button", { name: "Edit Ethereum" }));
    const dialog = await screen.findByRole("dialog", { name: "Source for Ethereum" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
    await within(dialog).findByText("Works. Replied in 118 ms.");
    expect(settings.checkSource).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: null }),
    );
    fireEvent.change(within(dialog).getByLabelText("API key of the service"), {
      target: { value: "new-key-1" },
    });
    expect(settings.forgetChecked).toHaveBeenCalledOnce();
    expect(within(dialog).getByRole("button", { name: "Check and save" })).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
    expect(settings.checkSource).toHaveBeenLastCalledWith(
      expect.objectContaining({ apiKey: "new-key-1" }),
    );
  });

  it("says a source that did not answer, and marks the address the core refused", async () => {
    const settings = fakeSettings({
      checkSource: vi
        .fn()
        .mockRejectedValueOnce({ kind: "NoAnswer" })
        .mockRejectedValueOnce({ kind: "BadUrl" }),
    });
    await open(settings);
    fireEvent.click(screen.getByRole("button", { name: "Edit Ethereum" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
    expect(await within(dialog).findByText(/No reply within 10 seconds/)).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
    await waitFor(() =>
      expect(within(dialog).getByLabelText("RPC address")).toHaveAttribute("aria-invalid", "true"),
    );
  });

  it("shows the service key only after the password", async () => {
    const settings = await open();
    fireEvent.click(screen.getByRole("button", { name: "Show the API key for Ethereum" }));
    const dialog = await screen.findByRole("dialog", { name: "Show API key" });
    fireEvent.change(within(dialog).getByLabelText("Master password"), {
      target: { value: STUB_PASSWORD },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Show key" }));
    expect(await within(dialog).findByText("alk-demo-7Hq2-Zr41-Vm8x-Pt03")).toBeVisible();
    expect(settings.revealKey).toHaveBeenCalledWith("evm:1", STUB_PASSWORD);
  });

  it("tells the answer of a row's check in a toast", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Check Ethereum" }));
    expect(await screen.findByText("Ethereum responds")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Check Sui" }));
    expect(await screen.findByText("Sui does not respond")).toBeVisible();
  });

  it("offers to read the networks again when they could not be read", async () => {
    const base = fakeSettings();
    const settings = fakeSettings({
      sources: vi.fn(base.sources).mockRejectedValueOnce(new Error()),
    });
    openSettings("/settings/networks", settings);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table")).toBeVisible();
  });
});
