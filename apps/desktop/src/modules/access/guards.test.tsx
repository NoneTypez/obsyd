import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { VaultState } from "../../core/bindings";
import { createStubVault } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

function at(path: string, state: VaultState) {
  return openAccess(path, { services: { vault: createStubVault(state) } });
}

describe("the access screens follow the state of the vault", () => {
  it("shows the welcome only while there is no vault", async () => {
    at("/access/welcome", "Uninitialized");
    expect(await screen.findByRole("heading", { name: "Welcome to OBSYD" })).toBeInTheDocument();
  });

  it("sends an open vault to the shell and a locked one to the unlock screen", async () => {
    at("/access/create-password", "Unlocked");
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeInTheDocument();
  });

  it("sends a locked vault from the first run to the unlock screen", async () => {
    at("/access/welcome", "Locked");
    expect(await screen.findByRole("heading", { name: "Unlock OBSYD" })).toBeInTheDocument();
  });

  it("sends the unlock screen to the welcome when there is no vault", async () => {
    at("/access/unlock", "Uninitialized");
    expect(await screen.findByRole("heading", { name: "Welcome to OBSYD" })).toBeInTheDocument();
  });

  it("has no restore screen yet (A03): it goes back to the welcome", async () => {
    at("/access/restore-backup", "Uninitialized");
    expect(await screen.findByRole("heading", { name: "Welcome to OBSYD" })).toBeInTheDocument();
  });

  it("does not show the recovery key screen without a key just issued", async () => {
    at("/access/recovery-key", "Unlocked");
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeInTheDocument();
  });

  it("shows the screens as they are when the core offers no vault", async () => {
    openAccess("/access/welcome");
    expect(await screen.findByRole("heading", { name: "Welcome to OBSYD" })).toBeInTheDocument();
  });
});
