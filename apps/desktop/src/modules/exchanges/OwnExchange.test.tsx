import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ExchangeRow } from "../../core/exchanges-service";
import { demoExchanges } from "../../core/stub/exchanges-demo";
import { fakeExchanges, GOOD, openExchanges } from "./testing";

const ACME = { exchange: "adapter:acme-ex", name: "Acme", enabled: true };
const rowOf = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("an own exchange on the exchanges screen (E09b)", () => {
  it("follows the eight with a monogram and connects through the same dialog, without a passphrase", async () => {
    const service = fakeExchanges(demoExchanges(), () => Promise.resolve(GOOD), [ACME]);
    openExchanges({ exchanges: service });
    await screen.findByText("Acme");
    const row = rowOf("Acme");
    expect(within(row).getByText("Ac")).toBeInTheDocument();
    expect(within(row).getByText("Not connected")).toBeInTheDocument();
    fireEvent.click(within(row).getByRole("button", { name: "Connect" }));
    const dialog = await screen.findByRole("dialog", { name: "Connect Acme" });
    expect(screen.queryByLabelText("Passphrase")).toBeNull();
    type("API key", "fictional-key");
    type("API secret", "fictional-value");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check key" }));
    expect(await within(dialog).findByText("Acme accepted the key")).toBeInTheDocument();
    expect(service.connect).toHaveBeenCalledWith(
      expect.objectContaining({ exchange: "adapter:acme-ex", passphrase: null }),
    );
  });

  it("is offered by «Connect exchange» and on the empty screen", async () => {
    openExchanges({ exchanges: fakeExchanges([], () => Promise.resolve(GOOD), [ACME]) });
    expect(await screen.findByText("No exchange connected")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Acme" }));
    expect(await screen.findByRole("dialog", { name: "Connect Acme" })).toBeInTheDocument();
  });

  it("opens its card from its name", async () => {
    const own: ExchangeRow = {
      exchange: "adapter:acme-ex",
      accounts: 1,
      withAddress: 0,
      status: "ok",
      usd: null,
      updatedAt: null,
    };
    const { router } = openExchanges({
      exchanges: fakeExchanges([own], () => Promise.resolve(GOOD), [ACME]),
    });
    fireEvent.click(await screen.findByRole("button", { name: "Acme" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/exchanges/adapter:acme-ex"));
  });

  it("«Own exchange» leads to the exchange adapters of the plugins", async () => {
    const { router } = openExchanges({ exchanges: fakeExchanges() });
    fireEvent.click(
      await screen.findByText("Own exchange: add an adapter in Plugins → Exchange adapters"),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/plugins"));
    expect(router.state.location.state).toEqual({ tab: "adapters" });
  });
});
