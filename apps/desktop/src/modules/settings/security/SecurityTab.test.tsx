import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { VaultService } from "../../../core/services";
import {
  createStubVault,
  STUB_NEW_RECOVERY_KEY,
  STUB_PASSWORD,
} from "../../../core/stub/stub-vault";
import { fakeSettings, openSettings } from "../testing";

const NEXT = "fictional-other-5678";

function open(change: Partial<VaultService> = {}) {
  const vault = { ...createStubVault(), ...change };
  for (const key of Object.keys(vault) as (keyof VaultService)[]) vi.spyOn(vault, key);
  openSettings("/settings/security", fakeSettings(), "en", { vault });
  return vault;
}

const typeInto = (dialog: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });

describe("the security tab (ST-06, ST-07)", () => {
  it("shows the idle time the core keeps and keeps a new one", async () => {
    const vault = open();
    const lock = await screen.findByRole("button", { name: "Lock after" });
    expect(lock).toHaveTextContent("15 min");
    fireEvent.pointerDown(lock, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "1 h" }));
    await waitFor(() => expect(vault.setAutoLockMinutes).toHaveBeenCalledWith(60));
    expect(screen.getByRole("button", { name: "Lock after" })).toHaveTextContent("1 h");
  });

  it("changes the password after the current one, and says when it is wrong", async () => {
    const vault = open();
    fireEvent.click(await screen.findByRole("button", { name: "Change password" }));
    const dialog = await screen.findByRole("dialog", { name: "Change password" });
    const submit = within(dialog).getByRole("button", { name: "Change password" });
    expect(submit).toBeDisabled();
    typeInto(dialog, "Current password", "fictional-pass-9999");
    typeInto(dialog, "New password", NEXT);
    typeInto(dialog, "Repeat password", NEXT);
    expect(within(dialog).getByText("At least 12 characters").closest("li")).toHaveAttribute(
      "data-met",
      "1",
    );
    fireEvent.click(submit);
    expect(await within(dialog).findByText("Wrong password.")).toBeVisible();
    typeInto(dialog, "Current password", STUB_PASSWORD);
    expect(within(dialog).queryByText("Wrong password.")).toBeNull();
    fireEvent.click(submit);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(vault.changePassword).toHaveBeenLastCalledWith(STUB_PASSWORD, NEXT);
  });

  it("issues a new recovery key, shows it once and closes only after it is saved", async () => {
    const vault = open();
    const writes: string[] = [];
    Object.assign(navigator, {
      clipboard: { writeText: async (text: string) => writes.push(text) },
    });
    fireEvent.click(await screen.findByRole("button", { name: "Create new key" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a new recovery key" });
    typeInto(dialog, "Master password", "fictional-pass-9999");
    fireEvent.click(within(dialog).getByRole("button", { name: "Create key" }));
    expect(await within(dialog).findByText("Wrong password.")).toBeVisible();
    typeInto(dialog, "Master password", STUB_PASSWORD);
    fireEvent.click(within(dialog).getByRole("button", { name: "Create key" }));
    const shown = await screen.findByRole("dialog", { name: "Your new recovery key" });
    expect(within(shown).getByText(STUB_NEW_RECOVERY_KEY)).toBeVisible();
    expect(vault.issueRecoveryKey).toHaveBeenCalledWith(STUB_PASSWORD);
    fireEvent.click(within(shown).getByRole("button", { name: "Copy" }));
    await waitFor(() => expect(writes).toEqual([STUB_NEW_RECOVERY_KEY]));
    const done = within(shown).getByRole("button", { name: "Done" });
    expect(done).toBeDisabled();
    fireEvent.click(within(shown).getByRole("checkbox", { name: "I saved the key" }));
    fireEvent.click(done);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByText(STUB_NEW_RECOVERY_KEY)).toBeNull();
  });

  it("draws the backup row, whose buttons come with S05", async () => {
    open();
    expect(await screen.findByRole("button", { name: "Export backup" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Restore from backup" })).toBeVisible();
  });
});
