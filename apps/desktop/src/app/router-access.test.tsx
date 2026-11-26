import { render, screen, waitFor } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import type { VaultState } from "../core/bindings";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { ServicesProvider } from "../core/services";
import { createStubVault } from "../core/stub/stub-vault";
import { createAppRouter, initialRoute } from "./router";

function openWith(state: VaultState, path = "/dashboard") {
  const router = createAppRouter("memory", path);
  render(
    <ServicesProvider services={{ vault: createStubVault(state) }}>
      <I18nProvider initial="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </ServicesProvider>,
  );
  return router;
}

describe("the shell opens only on an unlocked vault (A01)", () => {
  it("starts the first run when there is no vault", async () => {
    const router = openWith("Uninitialized");
    expect(await screen.findByRole("heading", { name: "Welcome to OBSYD" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/access/welcome");
    expect(screen.queryByRole("navigation", { name: "Main sections" })).toBeNull();
  });

  it("goes to the unlock screen when the vault is locked", async () => {
    openWith("Locked", "/wallets");
    expect(await screen.findByRole("heading", { name: "Unlock OBSYD" })).toBeInTheDocument();
  });

  it("shows the shell when the vault is open", async () => {
    openWith("Unlocked", "/wallets");
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Wallets"),
    );
  });
});

describe("initialRoute for the access screens", () => {
  const dev = (screen: string) => ({
    screen,
    state: "normal",
    overlay: undefined,
    lang: "en" as const,
    extra: {},
  });

  it("opens the reference access screen outside the shell", () => {
    expect(initialRoute(dev("welcome"))).toBe("/access/welcome");
    expect(initialRoute(dev("create-password"))).toBe("/access/create-password");
    expect(initialRoute(dev("recovery-key"))).toBe("/access/recovery-key");
    expect(initialRoute(dev("unlock"))).toBe("/access/unlock");
  });
});

describe("initialRoute for the project card (J02)", () => {
  const dev = (extra: Record<string, string>) => ({
    screen: "project",
    state: "normal",
    overlay: undefined,
    lang: "en" as const,
    extra,
  });

  it("opens the reference project on the tab of the state", () => {
    expect(initialRoute(dev({ tab: "checklist" }))).toBe("/projects/nebula");
    expect(initialRoute(dev({}))).toBe("/projects/nebula");
    expect(initialRoute(dev({ tab: "progress" }))).toBe("/projects/nebula/progress");
  });
});
