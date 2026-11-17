import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import type { ShellStatus, VaultService } from "../../core/services";
import { ServicesProvider } from "../../core/services";
import { type AccessPreset, accessPreset } from "../../core/stub/access-presets";
import {
  createStubVault,
  STUB_NEW_RECOVERY_KEY,
  STUB_PASSWORD,
  STUB_RECOVERY_KEY,
} from "../../core/stub/stub-vault";
import { LockLayout } from "./LockWatcher";
import { accessRoute } from "./routes";
import { ShellStandIn } from "./testing";

const IDLE: ShellStatus = { runsActive: 0, logErrors: 0, connection: "ok" };
const BUSY: ShellStatus = { ...IDLE, runsActive: 2 };

function open(path: string, vault: VaultService, shell: ShellStatus = IDLE, access?: AccessPreset) {
  const router = createMemoryRouter(
    [
      {
        element: <LockLayout />,
        children: [accessRoute(), { path: "*", element: <ShellStandIn /> }],
      },
    ],
    { initialEntries: [path] },
  );
  render(
    <ServicesProvider
      services={{
        vault,
        shell,
        dev: {
          screen: undefined,
          state: undefined,
          overlay: undefined,
          lang: "en",
          extra: {},
          access,
        },
      }}
    >
      <I18nProvider initial="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </ServicesProvider>,
  );
  return router;
}

afterEach(() => vi.useRealTimers());

describe("the window follows the state of the vault", () => {
  it("goes to the unlock screen on a lock and back to the same page after the unlock", async () => {
    const vault = createStubVault("Unlocked");
    const router = open("/wallets?tab=keys", vault);
    await screen.findByRole("heading", { name: "Shell" });
    await act(async () => void (await vault.lock()));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/unlock"));
    fireEvent.change(await screen.findByLabelText("Master password"), {
      target: { value: STUB_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/wallets"));
    expect(router.state.location.search).toBe("?tab=keys");
  });

  it("goes to the auto-lock screen when runs are going on", async () => {
    const vault = createStubVault("Unlocked");
    const router = open("/runs", vault, BUSY);
    await screen.findByRole("heading", { name: "Shell" });
    await act(async () => void (await vault.lock()));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/autolock"));
  });

  it("does not remember an access page, and drops a key shown on it when the vault locks", async () => {
    const vault = createStubVault("Unlocked", { holdsRecoveryKey: true });
    const router = open("/access/new-key", vault, IDLE, accessPreset("new-key"));
    await screen.findByText(STUB_NEW_RECOVERY_KEY);
    await act(async () => void (await vault.lock()));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/unlock"));
    expect(document.body.textContent).not.toContain(STUB_NEW_RECOVERY_KEY);
    fireEvent.change(await screen.findByLabelText("Master password"), {
      target: { value: STUB_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(document.body.textContent).not.toContain(STUB_NEW_RECOVERY_KEY);
  });

  it("goes to the welcome screen when the vault is wiped", async () => {
    const vault = createStubVault("Locked");
    const router = open("/access/forgot", vault);
    await screen.findByRole("heading", { name: "Use the recovery key" });
    await act(async () => void (await vault.wipe()));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/welcome"));
  });

  it("stays where it is when the vault unlocks by the recovery key", async () => {
    const vault = createStubVault("Locked");
    const router = open("/access/forgot", vault);
    await screen.findByRole("heading", { name: "Use the recovery key" });
    await act(async () => void (await vault.recover(STUB_RECOVERY_KEY, "harbor-lamp-42-silent")));
    expect(router.state.location.pathname).toBe("/access/forgot");
  });
});

describe("user activity reaches the core", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));

  it("tells the core about input at most once in thirty seconds", async () => {
    const touch = vi.fn(() => Promise.resolve(null));
    const vault: VaultService = { ...createStubVault("Unlocked"), touchActivity: touch };
    open("/x", vault);
    await screen.findByRole("heading", { name: "Shell" });
    fireEvent.pointerDown(document.body);
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.pointerDown(document.body);
    expect(touch).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(29_000));
    fireEvent.keyDown(document.body, { key: "a" });
    expect(touch).toHaveBeenCalledTimes(1);
    await act(async () => void vi.advanceTimersByTime(2_000));
    fireEvent.keyDown(document.body, { key: "a" });
    expect(touch).toHaveBeenCalledTimes(2);
  });

  it("swallows a refusal of the core: a locked vault needs no activity", async () => {
    const touch = vi.fn(() => Promise.reject("Locked"));
    const vault: VaultService = { ...createStubVault("Unlocked"), touchActivity: touch };
    open("/x", vault);
    await screen.findByRole("heading", { name: "Shell" });
    fireEvent.pointerDown(document.body);
    await act(async () => undefined);
    expect(touch).toHaveBeenCalledTimes(1);
  });
});
