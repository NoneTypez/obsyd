import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { demoProfiles } from "../../../core/stub/profiles-demo";
import { demoWallets } from "../../../core/stub/wallets-demo";
import { FAKE_KEY, fakeWallets, openWallets } from "../testing";

const DEMO = demoWallets("normal");
const PASSWORD = "fictional-pass-1234";
const profiles = { list: () => Promise.resolve(demoProfiles("normal")) };

afterEach(() => {
  vi.useRealTimers();
});

/** Opens the «⋯» menu of the row with this label and picks an item. */
async function rowMenu(label: string, item: string) {
  const row = (await screen.findByText(label)).closest("tr") as HTMLElement;
  fireEvent.keyDown(within(row).getByRole("button", { name: "More actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: item }));
}

function open() {
  const wallets = fakeWallets(DEMO);
  openWallets({ wallets, profiles });
  return wallets;
}

describe("assigning wallets to a profile (W05)", () => {
  it("gives the wallet to the first profile and reads the list again", async () => {
    const wallets = open();
    await rowMenu("Pool 0413", "Assign to profile…");
    const dialog = await screen.findByRole("dialog", { name: "Assign to a profile" });
    expect(dialog).toHaveTextContent("Pool 0413 will belong to the chosen profile.");
    await within(dialog).findByText("Farm 014");
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
    await waitFor(() => expect(wallets.assign).toHaveBeenCalledWith([DEMO[9]?.id], "farm014"));
    await waitFor(() => expect(wallets.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the profile and the network it already holds and keeps «Assign» off", async () => {
    const wallets = open();
    await rowMenu("Pool 0412", "Assign to profile…");
    const dialog = await screen.findByRole("dialog", { name: "Assign to a profile" });
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Farm 014 already has an EVM wallet. A profile holds one wallet per network.",
    );
    expect(within(dialog).getByRole("button", { name: "Assign" })).toBeDisabled();
    expect(wallets.assign).not.toHaveBeenCalled();
  });

  it("shows the failure line when the core refuses", async () => {
    const wallets = open();
    wallets.assign.mockImplementation(() => Promise.reject("Storage"));
    await rowMenu("Pool 0413", "Assign to profile…");
    const dialog = await screen.findByRole("dialog", { name: "Assign to a profile" });
    await within(dialog).findByText("Farm 014");
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
    expect(
      await within(dialog).findByText("Local data could not be read. Try again."),
    ).toBeInTheDocument();
  });
});

describe("deleting wallets (W05)", () => {
  it("asks first, deletes, reads the list again", async () => {
    const wallets = open();
    await rowMenu("Pool 0414", "Delete");
    const dialog = await screen.findByRole("dialog", { name: "Delete wallet Pool 0414?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete wallet" }));
    await waitFor(() => expect(wallets.remove).toHaveBeenCalledWith([DEMO[10]?.id]));
    await waitFor(() => expect(wallets.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

async function revealFarm014(password = PASSWORD) {
  await rowMenu("Farm 014 · EVM", "Show key");
  const dialog = await screen.findByRole("dialog", { name: "Show private key" });
  fireEvent.change(within(dialog).getByLabelText("Master password"), {
    target: { value: password },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Show key" }));
  return dialog;
}

describe("«Show key» (W05)", () => {
  it("refuses a wrong password under the field", async () => {
    open();
    const dialog = await revealFarm014("fictional-pass-9999");
    expect(await within(dialog).findByText("Wrong password.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });

  it("shows the key for 30 seconds and drops it when the core hides it", async () => {
    const wallets = open();
    const dialog = await revealFarm014();
    expect(await within(dialog).findByText(FAKE_KEY)).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Hidden again in 30 s");
    expect(wallets.revealKey).toHaveBeenCalledWith(DEMO[0]?.id, PASSWORD);
    act(() => wallets.expire(7));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });

  it("counts down and drops the key when its time runs out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    const dialog = await revealFarm014();
    await within(dialog).findByText(FAKE_KEY);
    act(() => vi.advanceTimersByTime(6000));
    expect(dialog).toHaveTextContent("Hidden again in 24 s");
    act(() => vi.advanceTimersByTime(24000));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });

  it("drops the key on «Close»", async () => {
    open();
    const dialog = await revealFarm014();
    await within(dialog).findByText(FAKE_KEY);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });
});

describe("the network filter (W05)", () => {
  it("lists the networks of the list and keeps the chosen one", async () => {
    open();
    await screen.findByText("Pool 0412");
    fireEvent.keyDown(screen.getByRole("button", { name: "All networks" }), { key: "Enter" });
    const items = await screen.findAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual([
      "All networks",
      "EVM",
      "BTC",
      "SOL",
      "ATOM",
      "TON",
      "SUI",
    ]);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "SOL" }));
    await waitFor(() => expect(screen.queryByText("Pool 0412")).toBeNull());
    expect(screen.getByText("Pool 0413")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "SOL" })).toBeInTheDocument();
  });
});
