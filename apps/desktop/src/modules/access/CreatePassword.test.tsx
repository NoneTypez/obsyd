import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { IssuedRecoveryKey } from "../../core/bindings";
import type { VaultService } from "../../core/services";
import { createStubVault, STUB_RECOVERY_KEY } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

const VALID = "harbor-lamp-42-silent";

function open(vault: VaultService = createStubVault("Uninitialized"), lang: "en" | "ru" = "en") {
  return openAccess("/access/create-password", { services: { vault }, lang });
}

const first = () => screen.getByLabelText("Master password");
const repeat = () => screen.getByLabelText("Repeat password");
const submit = () => screen.getByRole("button", { name: "Create vault" });
const rule = (name: string) => screen.getByText(name).closest("li");
const strength = () => document.querySelector("[data-level]");

function type(field: HTMLElement, value: string) {
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

describe("the master password screen", () => {
  it("starts with unmet rules, an empty strength bar and a closed button", async () => {
    open();
    expect(await screen.findByText("Step 1 of 2")).toBeInTheDocument();
    expect(rule("At least 12 characters")).toHaveAttribute("data-met", "0");
    expect(rule("Letters and digits")).toHaveAttribute("data-met", "0");
    expect(strength()).toHaveAttribute("data-level", "0");
    expect(submit()).toBeDisabled();
  });

  it("calls a short password weak and says why once the field is left", async () => {
    open();
    await screen.findByText("Step 1 of 2");
    fireEvent.change(first(), { target: { value: "summer2026" } });
    expect(screen.queryByText("Use at least 12 characters.")).toBeNull();
    fireEvent.blur(first());
    expect(screen.getByText("Use at least 12 characters.")).toBeInTheDocument();
    expect(screen.getByText("Weak")).toBeInTheDocument();
    expect(rule("Letters and digits")).toHaveAttribute("data-met", "1");
    expect(rule("At least 12 characters")).toHaveAttribute("data-met", "0");
  });

  it("says the passwords differ and opens the button once they match", async () => {
    open();
    await screen.findByText("Step 1 of 2");
    type(first(), VALID);
    type(repeat(), `${VALID}1`);
    expect(screen.getByText("Passwords do not match.")).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    type(repeat(), VALID);
    expect(screen.queryByText("Passwords do not match.")).toBeNull();
    expect(screen.getByText("Strong")).toBeInTheDocument();
    expect(submit()).toBeEnabled();
  });

  it("hands the password to the core only, shows the slow step, then the key", async () => {
    let finish: (key: IssuedRecoveryKey) => void = () => undefined;
    const vault = createStubVault("Uninitialized");
    const createVault = vi.fn(
      () => new Promise<IssuedRecoveryKey>((resolve) => (finish = resolve)),
    );
    open({ ...vault, createVault });
    await screen.findByText("Step 1 of 2");
    type(first(), VALID);
    type(repeat(), VALID);
    fireEvent.click(submit());
    expect(createVault).toHaveBeenCalledExactlyOnceWith(VALID);
    const busy = await screen.findByRole("button", { name: "Deriving the encryption key…" });
    expect(busy).toBeDisabled();
    expect(first()).toBeDisabled();
    finish({ value: STUB_RECOVERY_KEY });
    expect(await screen.findByText(STUB_RECOVERY_KEY)).toBeInTheDocument();
  });

  it("goes back to the form when the core refuses", async () => {
    const vault = createStubVault("Uninitialized");
    open({ ...vault, createVault: () => Promise.reject("PasswordTooShort") });
    await screen.findByText("Step 1 of 2");
    type(first(), VALID);
    type(repeat(), VALID);
    fireEvent.click(submit());
    expect(await screen.findByText("Use at least 12 characters.")).toBeInTheDocument();
    await waitFor(() => expect(first()).toBeEnabled());
  });

  it("goes back to the welcome", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Back" }));
    expect(await screen.findByRole("heading", { name: "Welcome to OBSYD" })).toBeInTheDocument();
  });

  it("speaks Russian", async () => {
    open(undefined, "ru");
    expect(await screen.findByText("Шаг 1 из 2")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Создайте мастер-пароль" })).toBeInTheDocument();
  });
});
