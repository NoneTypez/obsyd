import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeUpdates } from "../../ui/updates/updates.testing";
import { fakeSettings, openSettings } from "./testing";

const NEWER = { version: "0.2.0", notes: "Faster refresh." };

describe("the version row of the general settings (U01)", () => {
  it("shows the running version and that it is the latest", async () => {
    const updates = fakeUpdates();
    openSettings("/settings", fakeSettings(), "en", { updates: updates.service });
    // The version is the core's own (`core_info`), as «About» shows it.
    expect(await screen.findByText("0.1.0")).toBeVisible();
    expect(screen.getByText("Version")).toBeVisible();
    expect(screen.getByText("You have the latest version.")).toBeVisible();
  });

  it("asks the core again on «Check for updates» and offers a found version", async () => {
    const updates = fakeUpdates();
    updates.service.check.mockImplementation(async () => ({
      current: "0.1.1",
      available: NEWER,
      failed: false,
      checked: true,
      installing: false,
    }));
    openSettings("/settings", fakeSettings(), "en", { updates: updates.service });
    fireEvent.click(await screen.findByRole("button", { name: "Check for updates" }));
    expect(await screen.findByText("OBSYD 0.2.0 is available.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Update" })).toBeEnabled();
    expect(updates.service.check).toHaveBeenCalledOnce();
  });

  it("says when the releases list did not answer", async () => {
    const updates = fakeUpdates({ failed: true });
    openSettings("/settings", fakeSettings(), "ru", { updates: updates.service });
    expect(
      await screen.findByText("Не удалось проверить обновления. Проверьте подключение."),
    ).toBeVisible();
  });

  it("installs on «Update», shows the download and the refusal of a running run", async () => {
    const updates = fakeUpdates({ available: NEWER }, async () => Promise.reject("RunsActive"));
    openSettings("/settings", fakeSettings(), "en", { updates: updates.service });
    fireEvent.click(await screen.findByRole("button", { name: "Update" }));
    expect(updates.service.install).toHaveBeenCalledOnce();
    expect(
      await screen.findByText("Wait until the runs finish: an update restarts OBSYD."),
    ).toBeVisible();
    act(() => updates.tell({ installing: true }));
    act(() => updates.progress(42));
    expect(await screen.findByText("Downloading the update… 42%")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Update" })).toBeNull();
  });
});
