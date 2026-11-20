import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { order } from "../../ui/table/Table.testing";
import { devState, fakeProfiles, NO_GROUPS, openProfiles } from "./testing";

const button = (name: string) => screen.getByRole("button", { name });

describe("the profiles screen: loading, failure, empty, reference states, Russian (P01)", () => {
  it("draws placeholder rows while the list loads", () => {
    const profiles = fakeProfiles();
    profiles.list.mockImplementation(() => new Promise(() => undefined));
    const { container } = openProfiles({ profiles });
    expect(container.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("keeps the group panel with its counts while the list loads or fails", async () => {
    const profiles = fakeProfiles();
    profiles.list.mockImplementation(() => Promise.reject("Storage"));
    openProfiles({ profiles });
    expect(await screen.findByText("Could not load profiles")).toBeInTheDocument();
    const panel = screen.getByRole("navigation", { name: "Groups" });
    expect(within(panel).getByRole("button", { name: /All profiles/ })).toHaveTextContent("52");
    expect(within(panel).getByRole("button", { name: /No group/ })).toHaveTextContent("8");
  });

  it("says when the list could not be read, and reads again on Retry", async () => {
    const profiles = fakeProfiles();
    profiles.list.mockImplementationOnce(() => Promise.reject("Storage"));
    openProfiles({ profiles });
    expect(await screen.findByText("Could not load profiles")).toBeInTheDocument();
    fireEvent.click(button("Retry"));
    expect(await screen.findByText("Farm 014")).toBeInTheDocument();
    expect(profiles.list).toHaveBeenCalledTimes(2);
  });

  it("offers a new profile when there is none", async () => {
    openProfiles({
      profiles: fakeProfiles([], NO_GROUPS),
    });
    expect(await screen.findByText("No profiles yet")).toBeInTheDocument();
    expect(
      screen.getByText("A profile groups the wallets, accounts and proxy of one identity."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "New profile" })).toHaveLength(2);
  });

  it("opens as the reference state asks: three rows selected, the bar with its actions", async () => {
    const preset = { group: "all", selected: ["farm014", "farm007", "farm022"] };
    openProfiles({ profiles: fakeProfiles(), dev: devState("selected", preset) });
    await screen.findByText("Farm 014");
    const bar = screen.getByRole("toolbar", { name: "Selection actions" });
    expect(bar).toHaveTextContent("3 selected");
    for (const name of ["Move to group", "Start run", "Export CSV", "Delete"]) {
      expect(within(bar).getByRole("button", { name })).toBeInTheDocument();
    }
    fireEvent.click(button("Clear selection"));
    await waitFor(() => expect(bar).not.toHaveTextContent("3 selected"));
  });

  it("opens the group and the sort the reference state names", async () => {
    const preset = { group: "cold", selected: [], sort: { id: "name", desc: false } };
    openProfiles({ profiles: fakeProfiles(), dev: devState("group-empty", preset) });
    expect(await screen.findByText("No profiles in this group.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cold storage/ })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("sorts by the column the reference state names", async () => {
    const preset = { group: "all", selected: [], sort: { id: "name", desc: false } };
    openProfiles({ profiles: fakeProfiles(), dev: devState("normal", preset) });
    await screen.findByText("Farm 014");
    expect(screen.getByRole("columnheader", { name: "Profile" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(order().slice(0, 2)).toEqual(["farm007", "farm009"]);
  });

  it("draws the row menu, which opens nothing yet (P06)", async () => {
    openProfiles({ profiles: fakeProfiles() });
    await screen.findByText("Farm 014");
    const more = screen.getAllByRole("button", { name: "More actions" });
    expect(more).toHaveLength(8);
    fireEvent.keyDown(more[0] as HTMLElement, { key: "Enter" });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("speaks Russian", async () => {
    openProfiles({ profiles: fakeProfiles() }, "ru");
    expect(await screen.findByText("Farm 014")).toBeInTheDocument();
    expect(screen.getByText("14 из 18 задач")).toBeInTheDocument();
    expect(screen.getByText("20 580 $")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Без группы/ })).toBeInTheDocument();
  });
});
