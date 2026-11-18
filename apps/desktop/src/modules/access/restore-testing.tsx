import { fireEvent, screen } from "@testing-library/react";
import type { VaultService } from "../../core/services";
import { createStubVault, STUB_BACKUP_FILE } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

export const TYPED = "harbor-lamp-41";

export const password = () => screen.getByLabelText("Backup password");
export const restoreButton = () => screen.getByRole("button", { name: "Restore" });

export function open(vault: VaultService = createStubVault("Uninitialized")) {
  return openAccess("/access/restore-backup", { services: { vault } });
}

export async function chooseFile() {
  fireEvent.click(await screen.findByRole("button", { name: "Choose file…" }));
  await screen.findByText(STUB_BACKUP_FILE.name);
}

export function restoreWith(typed: string) {
  fireEvent.change(password(), { target: { value: typed } });
  fireEvent.click(restoreButton());
}
