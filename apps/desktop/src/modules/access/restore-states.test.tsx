import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { createStubCore } from "../../core/stub/stub-core";
import { STUB_BACKUP_FILE } from "../../core/stub/stub-vault";
import { password, restoreButton } from "./restore-testing";
import { openAccess } from "./testing";

describe("the five reference states of the stub core", () => {
  const show = (state: string) =>
    openAccess("/access/restore-backup", {
      services: createStubCore(`?screen=restore-backup&state=${state}`),
    });

  it("selected: the file row and an empty password, «Restore» closed", async () => {
    show("selected");
    expect(await screen.findByText(STUB_BACKUP_FILE.name)).toBeVisible();
    expect(password()).toHaveValue("");
    expect(restoreButton()).toBeDisabled();
  });

  it("wrong: the typed password and the error under it", async () => {
    show("wrong");
    expect(await screen.findByText("Wrong password or damaged file.")).toBeVisible();
    expect(password()).toHaveValue("harbor-lamp-41");
  });

  it("loading: the bar at 64 % and no field", async () => {
    show("loading");
    expect(await screen.findByText("Restoring… 64%")).toBeVisible();
    expect(screen.queryByLabelText("Backup password")).toBeNull();
  });

  it("done: the result", async () => {
    show("done");
    expect(await screen.findByRole("heading", { name: "Vault restored" })).toBeVisible();
    expect(screen.getByText("112")).toBeVisible();
  });
});
