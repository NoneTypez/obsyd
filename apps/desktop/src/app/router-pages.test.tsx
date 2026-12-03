import { render, screen } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { ServicesProvider } from "../core/services";
import { DEMO_GROUPS, demoProfiles } from "../core/stub/profiles-demo";
import { createStubSettings } from "../core/stub/stub-settings";
import { demoWallets } from "../core/stub/wallets-demo";
import { createAppRouter } from "./router";

describe("the Wallets section (W01)", () => {
  it("shows the wallets of the core with the actions of the page", async () => {
    const wallets = {
      list: () => Promise.resolve(demoWallets("normal")),
      refresh: vi.fn(),
      panel: vi.fn(),
      refreshWallet: vi.fn(),
      networks: vi.fn(),
      generate: vi.fn(),
      cancelGenerate: vi.fn(),
      onGenerateProgress: () => () => undefined,
      pickKeyFile: vi.fn(),
      importKeys: vi.fn(),
      cancelImport: vi.fn(),
      onImportProgress: () => () => undefined,
      deleteKeyFile: vi.fn(),
      forgetKeyFile: vi.fn(),
      assign: vi.fn(),
      remove: vi.fn(),
      revealKey: vi.fn(),
      onRevealExpired: () => () => undefined,
      onRefresh: () => () => undefined,
      setTokenHidden: vi.fn(),
      addToken: vi.fn(),
      tokenNetworks: vi.fn(),
    };
    render(
      <ServicesProvider services={{ wallets }}>
        <I18nProvider initial="en">
          <RouterProvider router={createAppRouter("memory", "/wallets")} />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByRole("table", { name: "Wallets" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate wallets" })).toBeInTheDocument();
  });
});

describe("the Profiles section (P01)", () => {
  it("shows the profiles of the core with the group panel and the action of the page", async () => {
    const profiles = {
      list: () => Promise.resolve(demoProfiles("normal")),
      groups: () => Promise.resolve(DEMO_GROUPS),
      createGroup: vi.fn(),
      renameGroup: vi.fn(),
      deleteGroup: vi.fn(),
      create: vi.fn(),
      move: vi.fn(),
      deletion: vi.fn(),
      remove: vi.fn(),
      page: vi.fn(),
      saveNotes: vi.fn(),
      update: vi.fn(),
      addAccount: vi.fn(),
      updateAccount: vi.fn(),
      removeAccount: vi.fn(),
      revealSecret: vi.fn(),
      onRevealExpired: vi.fn(),
    };
    render(
      <ServicesProvider services={{ profiles }}>
        <I18nProvider initial="en">
          <RouterProvider router={createAppRouter("memory", "/profiles")} />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByRole("table", { name: "Profiles" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Groups" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New profile" })).toBeInTheDocument();
  });
});

describe("the Settings section (S01)", () => {
  it("opens the settings under the shell's title on the general tab and on «About»", async () => {
    const settings = createStubSettings("en");
    render(
      <ServicesProvider services={{ settings }}>
        <I18nProvider initial="en">
          <RouterProvider router={createAppRouter("memory", "/settings/about")} />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "About" })).toBeInTheDocument();
    expect(await screen.findByText("0.1.0")).toBeInTheDocument();
  });
});
