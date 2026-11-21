import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FAKE_KEY } from "../testing";
import { DEMO, openManaged as open, PASSWORD, rowMenu } from "./manage.testing";

afterEach(() => {
  vi.useRealTimers();
});

async function revealFarm014(password = PASSWORD) {
  await rowMenu("Farm 014 · EVM", "Show key");
  const dialog = await screen.findByRole("dialog", { name: "Show private key" });
  fireEvent.change(within(dialog).getByLabelText("Master password"), {
    target: { value: password },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Show key" }));
  return dialog;
}

describe("«Show key» (W05)", () => {
  it("refuses a wrong password under the field", async () => {
    open();
    const dialog = await revealFarm014("fictional-pass-9999");
    expect(await within(dialog).findByText("Wrong password.")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });

  it("shows the key for 30 seconds and drops it when the core hides it", async () => {
    const wallets = open();
    const dialog = await revealFarm014();
    expect(await within(dialog).findByText(FAKE_KEY)).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Hidden again in 30 s");
    expect(wallets.revealKey).toHaveBeenCalledWith(DEMO[0]?.id, PASSWORD);
    act(() => wallets.expire(7));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });

  it("counts down and drops the key when its time runs out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    open();
    const dialog = await revealFarm014();
    await within(dialog).findByText(FAKE_KEY);
    // The countdown starts in an effect after the key is drawn; under load it may not be running yet (W06 check).
    await act(async () => undefined);
    act(() => vi.advanceTimersByTime(6000));
    expect(dialog).toHaveTextContent("Hidden again in 24 s");
    act(() => vi.advanceTimersByTime(24000));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });

  it("drops the key on «Close»", async () => {
    open();
    const dialog = await revealFarm014();
    await within(dialog).findByText(FAKE_KEY);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body).not.toHaveTextContent(FAKE_KEY);
  });
});
