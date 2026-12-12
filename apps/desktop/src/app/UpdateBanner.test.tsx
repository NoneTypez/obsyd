import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeUpdates } from "../ui/updates/updates.testing";
import { renderInShell } from "./test-utils";
import { UpdateBanner } from "./UpdateBanner";

const NEWER = { version: "0.2.0", notes: null };

describe("UpdateBanner (U01)", () => {
  it("says nothing while no newer version is known", async () => {
    renderInShell(<UpdateBanner />, { services: { updates: fakeUpdates().service } });
    await Promise.resolve();
    expect(screen.queryByText(/is available/)).toBeNull();
  });

  it("offers a version the core found, installs it on «Update» and tells a refusal", async () => {
    const updates = fakeUpdates({}, async () => Promise.reject("Busy"));
    renderInShell(<UpdateBanner />, { services: { updates: updates.service } });
    act(() => updates.tell({ available: NEWER }));
    expect(await screen.findByText("OBSYD 0.2.0 is available.")).toBeVisible();
    expect(screen.getByText("OBSYD will restart. Your data stays as it is.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(updates.service.install).toHaveBeenCalledOnce();
    expect(
      await screen.findByText("Balances are being refreshed. Try again in a minute."),
    ).toBeVisible();
  });

  it("hides on «Later» for this run of the application", async () => {
    const updates = fakeUpdates({ available: NEWER });
    renderInShell(<UpdateBanner />, { services: { updates: updates.service } });
    fireEvent.click(await screen.findByRole("button", { name: "Later" }));
    expect(screen.queryByText("OBSYD 0.2.0 is available.")).toBeNull();
  });

  it("stays off on the settings, whose general tab tells the same", async () => {
    renderInShell(<UpdateBanner />, {
      services: { updates: fakeUpdates({ available: NEWER }).service },
      path: "/settings",
    });
    await Promise.resolve();
    expect(screen.queryByText(/0\.2\.0/)).toBeNull();
  });

  it("speaks Russian in Russian", async () => {
    renderInShell(<UpdateBanner />, {
      services: { updates: fakeUpdates({ available: NEWER }).service },
      lang: "ru",
    });
    expect(await screen.findByText("Доступна версия OBSYD 0.2.0.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Позже" })).toBeVisible();
  });
});
