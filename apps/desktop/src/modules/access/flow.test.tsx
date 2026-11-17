import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { createStubVault, STUB_RECOVERY_KEY } from "../../core/stub/stub-vault";
import { openAccess } from "./testing";

const PASSWORD = "harbor-lamp-42-silent";
const LOGS = ["log", "info", "warn", "error", "debug"] as const;
let spies: MockInstance[] = [];

beforeEach(() => {
  spies = LOGS.map((name) => vi.spyOn(console, name));
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

async function firstRun() {
  const router = openAccess("/access/welcome", {
    services: { vault: createStubVault("Uninitialized") },
  });
  fireEvent.click(await screen.findByRole("button", { name: "Create vault" }));
  for (const label of ["Master password", "Repeat password"]) {
    const field = await screen.findByLabelText(label);
    fireEvent.change(field, { target: { value: PASSWORD } });
    fireEvent.blur(field);
  }
  fireEvent.click(screen.getByRole("button", { name: "Create vault" }));
  await screen.findByText(STUB_RECOVERY_KEY);
  fireEvent.click(screen.getByLabelText("I have saved the key in a safe place"));
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByRole("heading", { name: "Shell" });
  return router;
}

describe("the first run: welcome → password → key → the shell", () => {
  it("ends in the shell, and opening the key screen again does not show the key", async () => {
    const router = await firstRun();
    await router.navigate("/access/recovery-key");
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
    expect(await screen.findByRole("heading", { name: "Shell" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(STUB_RECOVERY_KEY);
  });

  it("leaves neither the password nor the key in logs, storage, the address or the router", async () => {
    const router = await firstRun();
    const traces = [
      ...spies.flatMap((spy) => spy.mock.calls.map((call) => JSON.stringify(call))),
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
      window.location.href,
      JSON.stringify(router.state.location),
      JSON.stringify(router.state.matches.map((match) => match.params)),
      document.body.innerHTML,
    ].join("\n");
    expect(traces).not.toContain(PASSWORD);
    expect(traces).not.toContain(STUB_RECOVERY_KEY);
  });
});
