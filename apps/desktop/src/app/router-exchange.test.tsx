import { fireEvent, render, screen } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import type { Lang } from "../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../core/services";
import { fakeExchanges, GOOD } from "../modules/exchanges/testing";
import { createAppRouter, initialRoute } from "./router";

function open(path: string, lang: Lang = "en", services: Partial<CoreServices> = {}) {
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <RouterProvider router={createAppRouter("memory", path)} />
      </I18nProvider>
    </ServicesProvider>,
  );
}

describe("the exchange card route (E03)", () => {
  it("titles the card with the exchange and a way back to the exchanges", () => {
    open("/exchanges/kucoin");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("KuCoin");
    expect(screen.getByRole("link", { name: "Exchanges" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("button", { name: "Exchanges" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Exchanges");
  });

  it("names the way back in Russian and sends an unknown exchange to the list", () => {
    const first = open("/exchanges/okx/accounts", "ru");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("OKX");
    expect(screen.getByRole("button", { name: "Биржи" })).toBeInTheDocument();
    first.unmount();
    open("/exchanges/huobi");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Exchanges");
  });
});

describe("the card of an own exchange (E09b)", () => {
  it("is titled with the name of its adapter under the way back", async () => {
    const acme = { exchange: "adapter:acme-ex", name: "Acme", enabled: true };
    const row = {
      exchange: "adapter:acme-ex",
      accounts: 1,
      withAddress: 0,
      status: "ok" as const,
      usd: null,
      updatedAt: null,
    };
    const exchanges = fakeExchanges([row], () => Promise.resolve(GOOD), [acme]);
    open("/exchanges/adapter:acme-ex", "en", { exchanges });
    expect(await screen.findByRole("heading", { level: 1, name: "Acme" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Exchanges" })).toBeInTheDocument();
  });
});

describe("initialRoute of an exchange card", () => {
  const dev = (screen: string | undefined) => ({
    screen,
    state: "normal",
    overlay: undefined,
    lang: "en" as const,
    extra: {},
  });

  it("opens the card of the reference exchange, Binance unless it names another (E03)", () => {
    expect(initialRoute(dev("exchange"))).toBe("/exchanges/binance");
    expect(initialRoute({ ...dev("exchange"), extra: { ex: "kucoin" } })).toBe("/exchanges/kucoin");
  });

  it("opens the tab the reference names (E04)", () => {
    expect(initialRoute({ ...dev("exchange"), extra: { tab: "balances" } })).toBe(
      "/exchanges/binance/balances",
    );
    expect(initialRoute({ ...dev("exchange"), extra: { tab: "accounts" } })).toBe(
      "/exchanges/binance",
    );
  });
});
