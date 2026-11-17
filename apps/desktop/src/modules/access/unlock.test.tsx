import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { VaultError } from "../../core/bindings";
import type { VaultService } from "../../core/services";
import { createStubVault, STUB_PASSWORD } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

const field = () => screen.getByLabelText("Master password");
const submit = () => screen.getByRole("button", { name: "Unlock" });

function refusing(error: VaultError): VaultService {
  return { ...createStubVault("Locked"), unlock: () => Promise.reject(error) };
}

function enter(value: string) {
  fireEvent.change(field(), { target: { value } });
  fireEvent.click(submit());
}

describe("the unlock screen", () => {
  it("opens the shell with the right password", async () => {
    const router = openAccess("/access/unlock", { services: { vault: createStubVault("Locked") } });
    await screen.findByRole("heading", { name: "Unlock OBSYD" });
    enter(STUB_PASSWORD);
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeInTheDocument();
  });

  it("says one thing for a wrong password and for a damaged envelope, and stays", async () => {
    for (const error of ["WrongPassword", "Corrupt"] as const) {
      const router = openAccess("/access/unlock", { services: { vault: refusing(error) } });
      await screen.findByRole("heading", { name: "Unlock OBSYD" });
      enter("harbor-lamp-41");
      expect(await screen.findByText("Wrong password.")).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/access/unlock");
      expect(field()).toHaveAttribute("aria-invalid", "true");
      document.body.innerHTML = "";
    }
  });

  it("does nothing on an empty field and clears the error with the next change", async () => {
    openAccess("/access/unlock", { services: { vault: refusing("WrongPassword") } });
    await screen.findByRole("heading", { name: "Unlock OBSYD" });
    fireEvent.click(submit());
    expect(screen.queryByText("Wrong password.")).toBeNull();
    enter("harbor-lamp-41");
    await screen.findByText("Wrong password.");
    fireEvent.change(field(), { target: { value: "harbor-lamp-4" } });
    expect(screen.queryByText("Wrong password.")).toBeNull();
  });

  it("shows the loading step while the core works and locks the field", async () => {
    let finish: () => void = () => undefined;
    const slow: VaultService = {
      ...createStubVault("Locked"),
      unlock: () => new Promise((resolve) => (finish = () => resolve(null))),
    };
    openAccess("/access/unlock", { services: { vault: slow } });
    await screen.findByRole("heading", { name: "Unlock OBSYD" });
    enter(STUB_PASSWORD);
    expect(await screen.findByRole("button", { name: "Unlocking…" })).toBeDisabled();
    expect(field()).toBeDisabled();
    await act(async () => finish());
  });

  it("leads to the recovery key screen and the password can be shown", async () => {
    const router = openAccess("/access/unlock", { services: { vault: createStubVault("Locked") } });
    await screen.findByRole("heading", { name: "Unlock OBSYD" });
    fireEvent.change(field(), { target: { value: "secret-1234-abcd" } });
    expect(field()).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(field()).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/access/forgot"));
  });

  it("does not leak the typed password into logs, storage or the address", async () => {
    const spy = vi.spyOn(console, "error");
    const router = openAccess("/access/unlock", { services: { vault: refusing("WrongPassword") } });
    await screen.findByRole("heading", { name: "Unlock OBSYD" });
    enter("harbor-lamp-41");
    await screen.findByText("Wrong password.");
    const traces = [
      JSON.stringify(spy.mock.calls),
      JSON.stringify({ ...localStorage }),
      window.location.href,
      JSON.stringify(router.state.location),
    ].join("\n");
    expect(traces).not.toContain("harbor-lamp-41");
  });
});
