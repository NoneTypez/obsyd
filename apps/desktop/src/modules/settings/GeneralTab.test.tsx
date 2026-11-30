import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fakeSettings, openSettings } from "./testing";

describe("the general settings (ST-01)", () => {
  it("shows the language row with English pressed by default", async () => {
    openSettings("/settings", fakeSettings());
    const group = await screen.findByRole("group", { name: "Interface language" });
    expect(within(group).getByRole("button", { name: "EN" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByText("Language")).toBeInTheDocument();
    expect(screen.getByText("Applied at once, no restart. English is the default.")).toBeVisible();
  });

  it("switches the whole window at once and keeps the choice in the core", async () => {
    const settings = fakeSettings();
    openSettings("/settings", settings);
    const group = await screen.findByRole("group", { name: "Interface language" });
    fireEvent.click(within(group).getByRole("button", { name: "RU" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Общие" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Язык интерфейса" })).toBeInTheDocument();
    expect(settings.setLanguage).toHaveBeenCalledWith("ru");
  });

  it("keeps the new language on the screen when the core cannot write it", async () => {
    const settings = fakeSettings({ setLanguage: vi.fn(async () => Promise.reject(new Error())) });
    openSettings("/settings", settings);
    const group = await screen.findByRole("group", { name: "Interface language" });
    fireEvent.click(within(group).getByRole("button", { name: "RU" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Общие" })).toBeInTheDocument();
  });

  it("does not ask the core again for the language already chosen", async () => {
    const settings = fakeSettings();
    openSettings("/settings", settings);
    const group = await screen.findByRole("group", { name: "Interface language" });
    fireEvent.click(within(group).getByRole("button", { name: "EN" }));
    expect(settings.setLanguage).not.toHaveBeenCalled();
  });
});
