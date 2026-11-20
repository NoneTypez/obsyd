import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoWallets } from "../../../core/stub/wallets-demo";
import { fakeWallets, openWallets } from "../testing";

const DEMO = demoWallets("normal");
const TITLE = "Import keys from .txt";

async function openDialog(wallets = fakeWallets(DEMO), rows = DEMO) {
  openWallets({
    wallets: rows === DEMO ? wallets : { ...wallets, list: () => Promise.resolve(rows) },
  });
  if (rows.length > 0) await screen.findByText("Farm 014 · EVM");
  const buttons = await screen.findAllByRole("button", { name: /Import/ });
  fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
  return { wallets, dialog: await screen.findByRole("dialog", { name: TITLE }) };
}

async function chooseAndImport(wallets = fakeWallets(DEMO)) {
  const { dialog } = await openDialog(wallets);
  fireEvent.click(within(dialog).getByRole("button", { name: "Choose file…" }));
  await within(dialog).findByText("keys-batch-03.txt");
  fireEvent.click(within(dialog).getByRole("button", { name: "Import" }));
  return { wallets, report: await screen.findByRole("dialog", { name: "Import finished" }) };
}

describe("the key file import (W04)", () => {
  it("keeps «Import» off until the core has chosen a file, then names it with its lines", async () => {
    const { wallets, dialog } = await openDialog();
    expect(within(dialog).getByRole("button", { name: "Import" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose file…" }));
    expect(await within(dialog).findByText("keys-batch-03.txt")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("101 lines");
    expect(within(dialog).getByRole("button", { name: "Import" })).toBeEnabled();
    expect(wallets.pickKeyFile).toHaveBeenCalledTimes(1);
  });

  it("stays on the choice when the system dialog was closed", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.pickKeyFile.mockResolvedValueOnce(null);
    const { dialog } = await openDialog(wallets);
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose file…" }));
    await waitFor(() => expect(wallets.pickKeyFile).toHaveBeenCalled());
    expect(within(dialog).getByRole("button", { name: "Import" })).toBeDisabled();
    expect(dialog).not.toHaveTextContent("Local data could not be read");
  });

  it("says so when the core could not read the chosen file", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.pickKeyFile.mockRejectedValueOnce("FileUnreadable");
    const { dialog } = await openDialog(wallets);
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose file…" }));
    expect(await within(dialog).findByText(/Local data could not be read/)).toBeInTheDocument();
  });

  it("reports the counts and each refused line by number and reason, then reads the list again", async () => {
    const { wallets, report } = await chooseAndImport();
    expect(report).toHaveTextContent("Accepted: 98");
    expect(report).toHaveTextContent("Rejected: 3");
    const rows = within(report)
      .getAllByRole("listitem")
      .map((row) => row.textContent);
    expect(rows).toEqual([
      "Line 14Unrecognized key format",
      "Line 57This address is already in the vault",
      "Line 91The network could not be detected",
    ]);
    expect(report).toHaveTextContent("Delete the source file?");
    await waitFor(() => expect(wallets.list).toHaveBeenCalledTimes(2));
  });

  it("deletes the file through the core on «Delete file» and closes", async () => {
    const { wallets, report } = await chooseAndImport();
    fireEvent.click(within(report).getByRole("button", { name: "Delete file" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(wallets.deleteKeyFile).toHaveBeenCalledTimes(1);
  });

  it("forgets the file on «Keep file»", async () => {
    const { wallets, report } = await chooseAndImport();
    fireEvent.click(within(report).getByRole("button", { name: "Keep file" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(wallets.forgetKeyFile).toHaveBeenCalled();
    expect(wallets.deleteKeyFile).not.toHaveBeenCalled();
  });

  it("offers no deletion when no key was imported", async () => {
    const wallets = fakeWallets(DEMO);
    wallets.importKeys.mockResolvedValueOnce({
      accepted: 0,
      refused: [{ line: 1, reason: "Unsupported" }],
    });
    const { report } = await chooseAndImport(wallets);
    expect(report).toHaveTextContent("No keys were imported.");
    expect(within(report).queryByRole("button", { name: "Delete file" })).toBeNull();
    fireEvent.click(within(report).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the reading progress of the core and cancels back to the chosen file", async () => {
    const wallets = fakeWallets(DEMO);
    let refuse: (reason: string) => void = () => undefined;
    wallets.importKeys.mockImplementationOnce(() => new Promise((_, reject) => (refuse = reject)));
    const { dialog } = await openDialog(wallets);
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose file…" }));
    await within(dialog).findByText("keys-batch-03.txt");
    fireEvent.click(within(dialog).getByRole("button", { name: "Import" }));
    act(() => wallets.importProgress(46, 101));
    expect(await screen.findByText("Reading the file… 46%")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(wallets.cancelImport).toHaveBeenCalled();
    act(() => refuse("Cancelled"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("opens from the empty list too", async () => {
    const { dialog } = await openDialog(fakeWallets([]), []);
    expect(dialog).toHaveTextContent("One key per line.");
  });
});
