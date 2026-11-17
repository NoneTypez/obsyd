import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createStubCore } from "../../core/stub/stub-core";
import { STUB_RECOVERY_KEY } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

function open(state = "normal") {
  const core = createStubCore(`?screen=recovery-key&state=${state}`);
  const vault = {
    ...core.vault,
    saveRecoveryKey: vi.fn(core.vault.saveRecoveryKey),
    forgetRecoveryKey: vi.fn(core.vault.forgetRecoveryKey),
  };
  const router = openAccess("/access/recovery-key", { services: { dev: core.dev, vault } });
  return { vault, router };
}

const next = () => screen.getByRole("button", { name: "Continue" });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the recovery key screen", () => {
  it("shows the key once with a warning, and keeps Continue closed until it is saved", async () => {
    open();
    expect(await screen.findByText(STUB_RECOVERY_KEY)).toBeInTheDocument();
    expect(screen.getByText("Step 2 of 2")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/cannot be recovered/);
    expect(next()).toBeDisabled();
    fireEvent.click(screen.getByLabelText("I have saved the key in a safe place"));
    expect(next()).toBeEnabled();
  });

  it("starts confirmed in the confirmed reference state", async () => {
    open("confirmed");
    await screen.findByText(STUB_RECOVERY_KEY);
    expect(next()).toBeEnabled();
  });

  it("copies the key and says so", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Copy" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(STUB_RECOVERY_KEY);
  });

  it("asks the core to save the key it holds, with nothing passed in", async () => {
    const { vault } = open();
    fireEvent.click(await screen.findByRole("button", { name: "Save to file" }));
    await waitFor(() => expect(vault.saveRecoveryKey).toHaveBeenCalledExactlyOnceWith());
  });

  it("ends the step: the core forgets the key and the shell opens", async () => {
    const { vault } = open("confirmed");
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeInTheDocument();
    expect(vault.forgetRecoveryKey).toHaveBeenCalledOnce();
    expect(screen.queryByText(STUB_RECOVERY_KEY)).toBeNull();
  });
});
