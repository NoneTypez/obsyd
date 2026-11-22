import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeExchanges, GOOD, openExchanges } from "./testing";

const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function openConnect(name: string) {
  await screen.findByText("Binance");
  fireEvent.click(within(rowOf(name)).getByRole("button", { name: "Connect" }));
  return screen.findByRole("dialog", { name: `Connect ${name}` });
}

function fillKey() {
  type("API key", "fictional-key");
  type("API secret", "fictional-secret");
}

describe("connecting an exchange (E02)", () => {
  it("checks the key, shows the rights and keeps the account on «Connect»", async () => {
    const service = fakeExchanges();
    openExchanges({ exchanges: service });
    const dialog = await openConnect("BingX");
    expect(screen.getByLabelText("Account label")).toHaveValue("Main");
    expect(screen.queryByLabelText("Passphrase")).toBeNull();
    const check = within(dialog).getByRole("button", { name: "Check key" });
    expect(check).toBeDisabled();
    fillKey();
    fireEvent.click(check);
    expect(await within(dialog).findByText("BingX accepted the key")).toBeInTheDocument();
    expect(service.connect).toHaveBeenCalledWith({
      exchange: "bingx",
      label: "Main",
      apiKey: "fictional-key",
      // check:secrets-allow: a fictional connect request
      apiSecret: "fictional-secret",
      passphrase: null,
    });
    expect(within(dialog).getByText("Rights found: 3.")).toBeInTheDocument();
    for (const right of ["Read", "Spot trading"]) {
      expect(within(dialog).getByText(right)).toBeInTheDocument();
    }
    expect(within(dialog).queryByText("Withdrawal")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Connect BingX" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.forget).not.toHaveBeenCalled();
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it("forgets the account when the dialog is cancelled after a good check", async () => {
    const service = fakeExchanges();
    openExchanges({ exchanges: service });
    const dialog = await openConnect("HTX");
    fillKey();
    fireEvent.click(within(dialog).getByRole("button", { name: "Check key" }));
    await within(dialog).findByText("HTX accepted the key");
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(service.forget).toHaveBeenCalledWith(GOOD.id));
  });

  it("asks OKX for its passphrase and warns about a key that may withdraw", async () => {
    const withdraw = { id: "a2", rights: { read: true, spot: true, withdraw: true } };
    const service = fakeExchanges([], () => Promise.resolve(withdraw));
    openExchanges({ exchanges: service });
    fireEvent.click(await screen.findByRole("button", { name: "OKX" }));
    const dialog = await screen.findByRole("dialog", { name: "Connect OKX" });
    fillKey();
    const check = within(dialog).getByRole("button", { name: "Check key" });
    expect(check).toBeDisabled();
    type("Passphrase", "fictional-phrase");
    fireEvent.click(check);
    expect(await within(dialog).findByText("Withdrawal")).toBeInTheDocument();
    expect(service.connect.mock.calls[0]?.[0]).toMatchObject({ passphrase: "fictional-phrase" });
    expect(within(dialog).getByText(/This key can withdraw funds/)).toBeInTheDocument();
  });

  it("marks the rights Gate does not report", async () => {
    const gate = { id: "a3", rights: { read: true, spot: null, withdraw: null } };
    openExchanges({ exchanges: fakeExchanges([], () => Promise.resolve(gate)) });
    fireEvent.click(await screen.findByRole("button", { name: "Gate" }));
    const dialog = await screen.findByRole("dialog", { name: "Connect Gate" });
    fillKey();
    fireEvent.click(within(dialog).getByRole("button", { name: "Check key" }));
    expect(await within(dialog).findByText("Rights found: 1.")).toBeInTheDocument();
    expect(within(dialog).getByText("Spot trading —")).toBeInTheDocument();
    expect(within(dialog).getByText("Withdrawal —")).toBeInTheDocument();
    expect(within(dialog).queryByText(/This key can withdraw funds/)).toBeNull();
  });

  it.each([
    ["InvalidKey", "The key was rejected"],
    ["NoPermission", "The key was rejected"],
    ["Unreachable", "BingX does not respond"],
    ["Duplicate", "The key was rejected"],
    ["SidecarUnavailable", "Local data could not be read. Try again."],
  ])(
    "words the refusal %s from the catalog and lets the key be checked again",
    async (error, text) => {
      const service = fakeExchanges(undefined, () => Promise.reject(error));
      openExchanges({ exchanges: service });
      const dialog = await openConnect("BingX");
      fillKey();
      fireEvent.click(within(dialog).getByRole("button", { name: "Check key" }));
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(text);
      expect(within(dialog).getByRole("button", { name: "Check key" })).toBeEnabled();
      type("API secret", "fictional-secret-2");
      expect(within(dialog).queryByRole("alert")).toBeNull();
    },
  );
});

describe("disconnecting an exchange (E02)", () => {
  it("removes every account of the exchange after the confirmation", async () => {
    const service = fakeExchanges();
    openExchanges({ exchanges: service });
    await screen.findByText("Binance");
    const more = within(rowOf("Binance")).getByRole("button", { name: "More actions" });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Disconnect" }));
    const dialog = await screen.findByRole("dialog", { name: "Disconnect Binance?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.disconnect).toHaveBeenCalledWith("binance");
    expect(service.list).toHaveBeenCalledTimes(2);
  });
});
