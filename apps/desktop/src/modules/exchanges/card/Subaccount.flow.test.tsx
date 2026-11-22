import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeExchanges, openCard } from "../testing";

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const rowOf = (label: string) => screen.getByText(label).closest("tr") as HTMLElement;

async function openAdd(path = "/exchanges/binance", service = fakeExchanges()) {
  openCard({ exchanges: service }, path);
  await screen.findByText("Farm 014 deposit");
  fireEvent.click(screen.getByRole("button", { name: "Add subaccount keys" }));
  const dialog = await screen.findByRole("dialog", { name: "Add subaccount keys" });
  return { service, dialog };
}

describe("sub-accounts and keys of an exchange card (E03)", () => {
  it("adds a sub-account with its UID once the exchange accepts the key", async () => {
    const { service, dialog } = await openAdd();
    const check = within(dialog).getByRole("button", { name: "Check key" });
    type("Account label", "Farm 043 deposit");
    type("API key", "fictional-key");
    type("API secret", "fictional-secret");
    expect(check).toBeDisabled();
    type("UID", "48211502");
    fireEvent.click(check);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.addSub).toHaveBeenCalledWith({
      exchange: "binance",
      label: "Farm 043 deposit",
      uid: "48211502",
      apiKey: "fictional-key",
      // check:secrets-allow: a fictional request
      apiSecret: "fictional-secret",
      passphrase: null,
    });
    await waitFor(() => expect(service.card).toHaveBeenCalledTimes(2));
  });

  it("stays open with the refusal and asks OKX for the passphrase", async () => {
    const service = fakeExchanges();
    service.addSub.mockRejectedValue("UidTaken");
    const { dialog } = await openAdd("/exchanges/okx", service);
    type("Account label", "Farm");
    type("UID", "48211502");
    type("API key", "k");
    type("API secret", "s");
    type("Passphrase", "p");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check key" }));
    expect(await within(dialog).findByText("The key was rejected")).toBeInTheDocument();
    expect(service.forget).not.toHaveBeenCalled();
  });

  it("changes the keys of an account from its menu, without its label or UID", async () => {
    const service = fakeExchanges();
    openCard({ exchanges: service });
    await screen.findByText("Farm 014 deposit");
    fireEvent.keyDown(
      within(rowOf("Farm 014 deposit")).getByRole("button", { name: "More actions" }),
      { key: "Enter" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Change keys" }));
    const dialog = await screen.findByRole("dialog", { name: "Change keys" });
    expect(within(dialog).queryByLabelText("UID")).toBeNull();
    type("API key", "new-key");
    type("API secret", "new-secret");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check key" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.replaceKeys).toHaveBeenCalledWith({
      id: "a1",
      apiKey: "new-key",
      // check:secrets-allow: a fictional request
      apiSecret: "new-secret",
      passphrase: null,
    });
  });

  it("opens the keys of the main account when the list asks for them", async () => {
    const service = fakeExchanges();
    const { router } = openCard({ exchanges: service }, "/exchanges/bybit");
    await screen.findByText("Farm 014 deposit");
    await router.navigate("/exchanges/binance", { state: { edit: "main" } });
    expect(await screen.findByRole("dialog", { name: "Change keys" })).toBeInTheDocument();
  });
});
