import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VaultError } from "../../core/bindings";
import {
  createStubVault,
  STUB_BACKUP_FILE,
  STUB_BACKUP_PASSWORD,
} from "../../core/stub/stub-vault";
import { chooseFile, open, password, restoreButton, restoreWith, TYPED } from "./restore-testing";
import { openAccess } from "./testing";

const CONSOLE = ["log", "info", "warn", "error", "debug"] as const;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("restore from a backup: refusals, the gate and the password", () => {
  it("says one thing for a wrong password, a damaged file and a file that is no backup, and lets the person retry", async () => {
    for (const error of [
      "WrongBackupPassword",
      "BackupDamaged",
      "NotABackup",
      "BackupFromNewerVersion",
    ] as VaultError[]) {
      open({ ...createStubVault("Uninitialized"), restoreBackup: () => Promise.reject(error) });
      await chooseFile();
      restoreWith(TYPED);
      expect(await screen.findByText("Wrong password or damaged file.")).toBeVisible();
      expect(password()).toHaveAttribute("aria-invalid", "true");
      expect(password()).toHaveValue(TYPED);
      expect(screen.getByText(STUB_BACKUP_FILE.name)).toBeVisible();
      fireEvent.change(password(), { target: { value: `${TYPED}2` } });
      expect(screen.queryByText("Wrong password or damaged file.")).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("restores with the right password after a wrong one", async () => {
    open();
    await chooseFile();
    restoreWith(TYPED);
    await screen.findByText("Wrong password or damaged file.");
    restoreWith(STUB_BACKUP_PASSWORD);
    expect(await screen.findByRole("heading", { name: "Vault restored" })).toBeVisible();
  });

  it("only stops the bar on a failure it has no words for", async () => {
    open({ ...createStubVault("Uninitialized"), restoreBackup: () => Promise.reject("Storage") });
    await chooseFile();
    restoreWith(TYPED);
    await waitFor(() => expect(restoreButton()).toBeEnabled());
    expect(screen.queryByText("Wrong password or damaged file.")).toBeNull();
    expect(password()).toHaveValue(TYPED);
  });

  it("goes back to the welcome screen", async () => {
    const router = open();
    fireEvent.click(await screen.findByRole("button", { name: "Back" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/welcome"));
  });

  it("belongs to a clean install only: a locked vault goes to unlock, an open one to the shell", async () => {
    const locked = openAccess("/access/restore-backup", {
      services: { vault: createStubVault("Locked") },
    });
    await waitFor(() => expect(locked.state.location.pathname).toBe("/access/unlock"));
    document.body.innerHTML = "";
    const unlocked = openAccess("/access/restore-backup", {
      services: { vault: createStubVault("Unlocked") },
    });
    await waitFor(() => expect(unlocked.state.location.pathname).toBe("/"));
  });

  it("keeps the backup password out of the console, the browser stores and the address", async () => {
    const spies = CONSOLE.map((name) =>
      vi.spyOn(console, name).mockImplementation(() => undefined),
    );
    const router = open();
    await chooseFile();
    restoreWith(STUB_BACKUP_PASSWORD);
    await screen.findByRole("heading", { name: "Vault restored" });
    const seen = [
      ...spies.flatMap((spy) => spy.mock.calls.map((call) => JSON.stringify(call))),
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      router.state.location.pathname + router.state.location.search + router.state.location.hash,
      JSON.stringify(router.state.location.state),
      document.body.innerHTML,
    ];
    for (const text of seen) expect(text).not.toContain(STUB_BACKUP_PASSWORD);
  });
});
