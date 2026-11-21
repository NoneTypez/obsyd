import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEMO, openManaged as open, rowMenu } from "./manage.testing";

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

  it("names the profile and the network when the core refuses, «Assign» off until another choice", async () => {
    const wallets = open();
    wallets.assign.mockImplementation(() => Promise.reject("ProfileChainTaken"));
    await rowMenu("Pool 0412", "Assign to profile…");
    const dialog = await screen.findByRole("dialog", { name: "Assign to a profile" });
    await within(dialog).findByText("Farm 014");
    expect(within(dialog).queryByRole("alert")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Assign" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Farm 014 already has an EVM wallet. A profile holds one wallet per network.",
    );
    expect(within(dialog).getByRole("button", { name: "Assign" })).toBeDisabled();
    fireEvent.keyDown(within(dialog).getByRole("button", { name: /Profile/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Pool" }));
    await waitFor(() => expect(within(dialog).queryByRole("alert")).toBeNull());
    expect(within(dialog).getByRole("button", { name: "Assign" })).toBeEnabled();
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
