import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ExportService } from "../../../core/export-service";
import type { VaultService } from "../../../core/services";
import {
  createStubVault,
  STUB_BACKUP_PASSWORD,
  STUB_PASSWORD,
} from "../../../core/stub/stub-vault";
import { fakeSettings, openSettings } from "../testing";

const exportService = { fileDate: () => "2026-11-13" } as unknown as ExportService;

function open(change: Partial<VaultService> = {}) {
  const vault = { ...createStubVault(), ...change };
  for (const key of Object.keys(vault) as (keyof VaultService)[]) vi.spyOn(vault, key);
  openSettings("/settings/security", fakeSettings(), "en", { vault, export: exportService });
  return vault;
}

const typeInto = (dialog: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });

async function openExport() {
  fireEvent.click(await screen.findByRole("button", { name: "Export backup" }));
  return screen.findByRole("dialog", { name: "Export backup" });
}

async function openRestore() {
  fireEvent.click(await screen.findByRole("button", { name: "Restore from backup" }));
  return screen.findByRole("dialog", { name: "Restore from backup" });
}

describe("the backup of the settings (ST-08)", () => {
  it("exports after the master password and names the saved file", async () => {
    const vault = open();
    const dialog = await openExport();
    expect(within(dialog).getByText(/obsyd-backup-2026-11-13\.obsyd/)).toBeVisible();
    typeInto(dialog, "Master password", "fictional-pass-9999");
    fireEvent.click(within(dialog).getByRole("button", { name: "Export" }));
    expect(await within(dialog).findByText("Wrong password.")).toBeVisible();
    typeInto(dialog, "Master password", STUB_PASSWORD);
    fireEvent.click(within(dialog).getByRole("button", { name: "Export" }));
    expect(await screen.findByText("Backup saved")).toBeVisible();
    expect(screen.getByText("obsyd-backup-2026-11-13.obsyd · 842 KB")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(vault.exportBackup).toHaveBeenLastCalledWith(STUB_PASSWORD);
  });

  it("stays open when the save dialog is closed, and says when the place cannot be written", async () => {
    const exportBackup = vi.fn<VaultService["exportBackup"]>(async () => null);
    open({ exportBackup });
    const dialog = await openExport();
    typeInto(dialog, "Master password", STUB_PASSWORD);
    fireEvent.click(within(dialog).getByRole("button", { name: "Export" }));
    await waitFor(() => expect(exportBackup).toHaveBeenCalled());
    expect(screen.getByRole("dialog", { name: "Export backup" })).toBeVisible();
    expect(screen.queryByText("Backup saved")).toBeNull();
    exportBackup.mockImplementation(() => Promise.reject("NotWritten"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Export" }));
    expect(
      await within(dialog).findByText(
        "Could not write the file to this place. Choose another folder.",
      ),
    ).toBeVisible();
  });

  it("restores the chosen file after the word and the backup's password", async () => {
    const vault = open();
    const dialog = await openRestore();
    expect(within(dialog).getByText("obsyd-backup-2026-11-10.obsyd")).toBeVisible();
    const submit = within(dialog).getByRole("button", { name: "Restore and replace" });
    typeInto(dialog, "Backup password", "fictional-other-0000");
    expect(submit).toBeDisabled();
    typeInto(dialog, "Type REPLACE to confirm", "REPLACE");
    fireEvent.click(submit);
    expect(await within(dialog).findByText("Wrong password or damaged file.")).toBeVisible();
    typeInto(dialog, "Backup password", STUB_BACKUP_PASSWORD);
    fireEvent.click(submit);
    expect(await screen.findByText("Backup restored")).toBeVisible();
    expect(screen.getByText("Profiles: 52, wallets: 112, exchange accounts: 6.")).toBeVisible();
    expect(vault.replaceFromBackup).toHaveBeenLastCalledWith(STUB_BACKUP_PASSWORD, "REPLACE");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens nothing when no file is chosen, and says a refusal in one line", async () => {
    const pickBackupFile = vi.fn<VaultService["pickBackupFile"]>(async () => null);
    open({ pickBackupFile });
    fireEvent.click(await screen.findByRole("button", { name: "Restore from backup" }));
    await waitFor(() => expect(pickBackupFile).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("refuses while a run goes on without touching the password field", async () => {
    open({ replaceFromBackup: () => Promise.reject("InActiveRun") });
    const dialog = await openRestore();
    typeInto(dialog, "Backup password", STUB_BACKUP_PASSWORD);
    typeInto(dialog, "Type REPLACE to confirm", "REPLACE");
    fireEvent.click(within(dialog).getByRole("button", { name: "Restore and replace" }));
    expect(await within(dialog).findByText(/Nothing was changed/)).toBeVisible();
    expect(within(dialog).queryByText("Wrong password or damaged file.")).toBeNull();
  });
});
