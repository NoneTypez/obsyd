import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoWallets } from "../../../core/stub/wallets-demo";
import { fakeWallets, openWallets } from "../testing";

const DEMO = demoWallets("normal");
const dialog = (name: string) => screen.getByRole("dialog", { name });

async function openDialog(wallets = fakeWallets(DEMO)) {
  openWallets({ wallets });
  await screen.findByText("Farm 014 · EVM");
  fireEvent.click(screen.getAllByRole("button", { name: "Generate wallets" })[0] as HTMLElement);
  await within(await screen.findByRole("dialog")).findByRole("checkbox", { name: "SUI" });
  return wallets;
}

describe("the wallet generation (W03)", () => {
  it("offers the networks of the core, ten per network into the pool, then previews the batch", async () => {
    await openDialog();
    const config = dialog("Generate wallets");
    const boxes = within(config).getAllByRole("checkbox");
    expect(boxes.map((box) => box.closest("label")?.textContent)).toEqual([
      "EVM",
      "BTC",
      "SOL",
      "ATOM",
      "TON",
      "SUI",
    ]);
    expect(boxes.every((box) => (box as HTMLInputElement).checked)).toBe(true);
    expect(within(config).getByRole("textbox", { name: "Wallets per network" })).toHaveValue("10");
    expect(within(config).getByRole("button", { name: /Put into/ })).toHaveTextContent("Pool");
    fireEvent.click(within(config).getByRole("button", { name: "Preview" }));
    const preview = dialog("Preview");
    expect(preview).toHaveTextContent("60 wallets will be created");
    expect(
      within(preview)
        .getAllByRole("definition")
        .map((dd) => dd.textContent),
    ).toEqual(Array(6).fill("10"));
  });

  it("keeps the preview closed without a network or with a count outside 1 to 1000", async () => {
    await openDialog();
    const config = dialog("Generate wallets");
    const count = within(config).getByRole("textbox", { name: "Wallets per network" });
    fireEvent.change(count, { target: { value: "1001" } });
    expect(within(config).getByRole("button", { name: "Preview" })).toBeDisabled();
    fireEvent.change(count, { target: { value: "5" } });
    for (const box of within(config).getAllByRole("checkbox")) fireEvent.click(box);
    expect(within(config).getByRole("button", { name: "Preview" })).toBeDisabled();
  });

  it("generates the batch, shows the result and reads the list again", async () => {
    const wallets = await openDialog();
    fireEvent.click(within(dialog("Generate wallets")).getByRole("button", { name: "Preview" }));
    fireEvent.click(within(dialog("Preview")).getByRole("button", { name: "Generate" }));
    const done = await screen.findByRole("dialog", { name: "Wallets created" });
    expect(done).toHaveTextContent("60 wallets were added to the pool.");
    expect(wallets.generate).toHaveBeenCalledWith({
      chains: ["evm", "bitcoin", "solana", "cosmos", "ton", "sui"],
      count: 10,
    });
    await waitFor(() => expect(wallets.list).toHaveBeenCalledTimes(2));
    fireEvent.click(within(done).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the progress of the core and cancels the batch", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.generate.mockImplementation(() => new Promise(() => undefined));
    await openDialog(wallets);
    fireEvent.click(within(dialog("Generate wallets")).getByRole("button", { name: "Preview" }));
    fireEvent.click(within(dialog("Preview")).getByRole("button", { name: "Generate" }));
    act(() => wallets.progress(38, 60));
    const running = await screen.findByRole("dialog", { name: "Generate wallets" });
    expect(running).toHaveTextContent("Creating wallets… 38 of 60");
    expect(within(running).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "63");
    fireEvent.click(within(running).getByRole("button", { name: "Cancel" }));
    expect(wallets.cancelGenerate).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows profiles as a place that is not available yet", async () => {
    await openDialog();
    const target = within(dialog("Generate wallets")).getByRole("button", { name: /Put into/ });
    fireEvent.keyDown(target, { key: "Enter" });
    const later = await screen.findByRole("menuitemradio", {
      name: "Profiles without a wallet in that network",
    });
    expect(later).toHaveAttribute("aria-disabled", "true");
  });

  it("opens at the step a reference state asks for", async () => {
    const dev = { screen: "wallets", state: "normal", overlay: "gen-preview", lang: "en" as const };
    const wallets = { owner: "all" as const, selected: [], generate: "preview" as const };
    openWallets({ wallets: fakeWallets(DEMO), dev: { ...dev, extra: {}, wallets } });
    expect(await screen.findByRole("dialog", { name: "Preview" })).toHaveTextContent(
      "60 wallets will be created",
    );
  });
});
