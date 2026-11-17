import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VaultService } from "../../core/services";
import {
  createStubVault,
  STUB_NEW_RECOVERY_KEY,
  STUB_PASSWORD,
  STUB_RECOVERY_KEY,
} from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

const NEW_PASSWORD = "harbor-lamp-42-silent";
const WRONG_KEY = "OBSYD-2222-3333-4444-5555-6666-7777-8888";
const CONSOLE = ["log", "info", "warn", "error", "debug"] as const;

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function type(label: string, value: string) {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

async function throughForgot(vault: VaultService, key: string) {
  const router = openAccess("/access/forgot", { services: { vault } });
  await screen.findByRole("heading", { name: "Use the recovery key" });
  type("Recovery key", key);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Set a new password" });
  return router;
}

function setNewPassword() {
  type("Master password", NEW_PASSWORD);
  type("Repeat password", NEW_PASSWORD);
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("forgot password: key → new password → new key", () => {
  it("signs in with the key, shows the new key once and leads into the shell", async () => {
    const vault = createStubVault("Locked");
    const router = await throughForgot(vault, STUB_RECOVERY_KEY);
    setNewPassword();
    expect(await screen.findByText(STUB_NEW_RECOVERY_KEY)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your new recovery key" })).toBeInTheDocument();
    expect(screen.queryByText(/Step \d of/)).toBeNull();
    const done = screen.getByRole("button", { name: "Continue" });
    expect(done).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I have saved the key in a safe place"));
    fireEvent.click(done);
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    await expect(vault.saveRecoveryKey()).rejects.toBe("NoRecoveryKey");
    await router.navigate("/access/new-key");
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(document.body.textContent).not.toContain(STUB_NEW_RECOVERY_KEY);
  });

  it("keeps «Continue» closed until a key is typed", async () => {
    openAccess("/access/forgot", { services: { vault: createStubVault("Locked") } });
    await screen.findByRole("heading", { name: "Use the recovery key" });
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    type("Recovery key", "OBSYD");
    expect(screen.getByRole("button", { name: "Continue" })).toBeEnabled();
  });

  it("comes back to the key screen with the one refusal, the wrong key still typed", async () => {
    const vault = createStubVault("Locked");
    const router = await throughForgot(vault, WRONG_KEY);
    setNewPassword();
    expect(await screen.findByText("This key does not match the vault.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/access/forgot");
    expect(screen.getByLabelText("Recovery key")).toHaveValue(WRONG_KEY);
    expect((await vault.status()).state).toBe("Locked");
    type("Recovery key", STUB_RECOVERY_KEY);
    expect(screen.queryByText("This key does not match the vault.")).toBeNull();
  });

  it("sends the new-password screen back to the key screen when no key was typed", async () => {
    const router = openAccess("/access/new-password", {
      services: { vault: createStubVault("Locked") },
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/forgot"));
  });

  it("applies the password rules of the first run to the new password", async () => {
    await throughForgot(createStubVault("Locked"), STUB_RECOVERY_KEY);
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    type("Master password", "summer2026");
    expect(screen.getByText("Use at least 12 characters.")).toBeInTheDocument();
    expect(
      screen.getByText("The old recovery key stops working after this step."),
    ).toBeInTheDocument();
  });

  it("leaves no key or password in logs, storage, the address or the router", async () => {
    const spies = CONSOLE.map((name) => vi.spyOn(console, name));
    const router = await throughForgot(createStubVault("Locked"), STUB_RECOVERY_KEY);
    setNewPassword();
    await screen.findByText(STUB_NEW_RECOVERY_KEY);
    const traces = [
      ...spies.flatMap((spy) => spy.mock.calls.map((call) => JSON.stringify(call))),
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      window.location.href,
      JSON.stringify(router.state.location),
      JSON.stringify(router.state.matches.map((match) => match.params)),
    ].join("\n");
    for (const secret of [STUB_RECOVERY_KEY, STUB_NEW_RECOVERY_KEY, NEW_PASSWORD, STUB_PASSWORD]) {
      expect(traces).not.toContain(secret);
    }
  });
});
