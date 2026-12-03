import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeSettings, openSettings } from "./testing";

const SECTIONS = [
  "General",
  "Networks",
  "Data sources",
  "Exchanges",
  "Proxies",
  "Data",
  "Security",
  "About",
];

describe("the settings screen (S01)", () => {
  it("lists the eight sections of the reference and opens the general one", async () => {
    openSettings("/settings", fakeSettings());
    const nav = await screen.findByRole("navigation", { name: "Settings sections" });
    const buttons = within(nav).getAllByRole("button");
    expect(buttons.map((button) => button.textContent)).toEqual(SECTIONS);
    expect(within(nav).getByRole("button", { name: "General" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
  });

  it("opens «About» from the panel and keeps the address of the tab", async () => {
    const router = openSettings("/settings", fakeSettings());
    const nav = await screen.findByRole("navigation", { name: "Settings sections" });
    fireEvent.click(within(nav).getByRole("button", { name: "About" }));
    expect(await screen.findByRole("heading", { level: 2, name: "About" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings/about");
  });

  it("draws the sections of later tasks without an action (Q55)", async () => {
    const router = openSettings("/settings", fakeSettings());
    const nav = await screen.findByRole("navigation", { name: "Settings sections" });
    fireEvent.click(within(nav).getByRole("button", { name: "Exchanges" }));
    expect(router.state.location.pathname).toBe("/settings");
    expect(screen.getByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
  });

  it("sends a tab of a later task or an unknown one to the general tab", async () => {
    const router = openSettings("/settings/security", fakeSettings());
    expect(await screen.findByRole("heading", { level: 2, name: "General" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/settings");
  });
});
