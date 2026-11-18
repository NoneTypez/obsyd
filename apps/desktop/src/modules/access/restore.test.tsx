import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VaultService } from "../../core/services";
import { createStubVault, STUB_BACKUP_PASSWORD } from "../../core/stub/stub-vault";
import { chooseFile, open, password, restoreButton, restoreWith, TYPED } from "./restore-testing";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("restore from a backup: file → password → progress → result", () => {
  it("asks for the file first and offers no password yet", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "Restore from backup" })).toBeVisible();
    expect(screen.getByText("Backup file")).toBeVisible();
    expect(screen.queryByLabelText("Backup password")).toBeNull();
    expect(screen.queryByRole("button", { name: "Restore" })).toBeNull();
  });

  it("shows the name and the size of the chosen file and keeps «Restore» closed until a password is typed", async () => {
    open();
    await chooseFile();
    expect(screen.getByText("842 KB")).toBeVisible();
    expect(restoreButton()).toBeDisabled();
    fireEvent.change(password(), { target: { value: TYPED } });
    expect(restoreButton()).toBeEnabled();
  });

  it("stays on the first step when the dialog is closed", async () => {
    const closed = {
      ...createStubVault("Uninitialized"),
      pickBackupFile: () => Promise.resolve(null),
    };
    open(closed);
    fireEvent.click(await screen.findByRole("button", { name: "Choose file…" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Choose file…" })).toBeEnabled());
    expect(screen.queryByLabelText("Backup password")).toBeNull();
  });

  it("restores, shows the three counts and opens the shell", async () => {
    const router = open();
    await chooseFile();
    restoreWith(STUB_BACKUP_PASSWORD);
    expect(await screen.findByRole("heading", { name: "Vault restored" })).toBeVisible();
    const counts: [string, string][] = [
      ["Profiles", "52"],
      ["Wallets", "112"],
      ["Exchange accounts", "6"],
    ];
    for (const [label, count] of counts) {
      expect(screen.getByText(label).nextElementSibling).toHaveTextContent(count);
    }
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open OBSYD" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeVisible();
  });

  it("shows the progress the core reports while it works, and no password field", async () => {
    let report: (percent: number) => void = () => undefined;
    let finish: () => void = () => undefined;
    const base = createStubVault("Uninitialized");
    const slow: VaultService = {
      ...base,
      onRestoreProgress: (listener) => {
        report = listener;
        return () => undefined;
      },
      restoreBackup: () =>
        new Promise((resolve) => {
          finish = () => resolve({ profiles: 1, wallets: 2, exchangeAccounts: 3 });
        }),
    };
    open(slow);
    await chooseFile();
    restoreWith(STUB_BACKUP_PASSWORD);
    expect(await screen.findByText("Restoring… 0%")).toBeVisible();
    report(55);
    expect(await screen.findByText("Restoring… 55%")).toBeVisible();
    expect(screen.getByRole("progressbar", { name: "Progress" })).toHaveAttribute(
      "aria-valuenow",
      "55",
    );
    expect(screen.queryByLabelText("Backup password")).toBeNull();
    finish();
    expect(await screen.findByRole("heading", { name: "Vault restored" })).toBeVisible();
  });
});
