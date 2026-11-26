import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ProfileRow } from "../../core/profiles-service";
import { order } from "../../ui/table/Table.testing";
import { fakeProfiles, openProfiles } from "./testing";

const header = (name: string) => screen.getByRole("columnheader", { name });
const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;
const groups = () => screen.getByRole("navigation", { name: "Groups" });

const fresh: ProfileRow = {
  id: "n1",
  name: "Farm 060",
  groupId: null,
  chains: [],
  walletIds: [],
  proxy: "none",
  usd: null,
  tasks: { done: 0, total: 0 },
};

describe("the profiles screen (P01)", () => {
  it("opens the page of a profile from its name (P03)", async () => {
    const { router } = openProfiles({ profiles: fakeProfiles() });
    fireEvent.click(await screen.findByRole("button", { name: /Farm 014/ }));
    expect(router.state.location.pathname).toBe("/profiles/farm014");
  });

  it("lists every profile, the most valuable first, with its group, wallets, proxy, tasks and value", async () => {
    openProfiles({ profiles: fakeProfiles() });
    expect(await screen.findByText("Farm 014")).toBeInTheDocument();
    expect(order()).toHaveLength(8);
    expect(order().slice(0, 3)).toEqual(["farm014", "farm007", "farm022"]);
    expect(header("Value")).toHaveAttribute("aria-sort", "descending");
    const first = rowOf("Farm 014");
    for (const text of ["F14", "Main farm", "Works", "14 of 18 tasks", "$20,580"]) {
      expect(within(first).getByText(text)).toBeInTheDocument();
    }
    for (const network of ["EVM", "SOL", "SUI"]) {
      expect(within(first).getByRole("img", { name: network })).toBeInTheDocument();
    }
    expect(within(first).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "78");
    const last = rowOf("Farm 051");
    expect(within(last).getByText("No group")).toBeInTheDocument();
    expect(within(last).getByText("No proxy")).toBeInTheDocument();
    expect(within(rowOf("Farm 022")).getByText("Not responding")).toBeInTheDocument();
    expect(within(rowOf("Farm 040")).getByText("Not checked")).toBeInTheDocument();
  });

  it("says when a profile has no tasks and no value yet", async () => {
    openProfiles({ profiles: fakeProfiles([fresh]) });
    const row = (await screen.findByText("Farm 060")).closest("tr") as HTMLElement;
    expect(within(row).getByText("No tasks")).toBeInTheDocument();
    expect(within(row).getByText("—")).toBeInTheDocument();
    expect(within(row).queryByRole("progressbar")).toBeNull();
  });

  it("shows the groups with their counts; All profiles is current", async () => {
    openProfiles({ profiles: fakeProfiles() });
    await screen.findByText("Farm 014");
    const items = within(groups()).getAllByRole("button");
    expect(items.map((b) => b.textContent)).toEqual([
      "All profiles52",
      "Main farm20",
      "Second batch14",
      "Late airdrops10",
      "Cold storage0",
      "No group8",
    ]);
    expect(items[0]).toHaveAttribute("aria-current", "true");
  });

  it("filters by the chosen group and offers the group actions on it", async () => {
    openProfiles({ profiles: fakeProfiles() });
    await screen.findByText("Farm 014");
    fireEvent.click(within(groups()).getByRole("button", { name: /Late airdrops/ }));
    expect(order()).toEqual(["farm040", "farm018"]);
    expect(screen.getByRole("button", { name: "Group actions" })).toBeInTheDocument();
    fireEvent.click(within(groups()).getByRole("button", { name: /No group/ }));
    expect(order()).toEqual(["farm051"]);
    expect(screen.queryByRole("button", { name: "Group actions" })).toBeNull();
    fireEvent.click(within(groups()).getByRole("button", { name: /Cold storage/ }));
    expect(screen.getByText("No profiles in this group.")).toBeInTheDocument();
  });

  it("searches the names", async () => {
    openProfiles({ profiles: fakeProfiles() });
    await screen.findByText("Farm 014");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search profiles" }), {
      target: { value: "FARM 01" },
    });
    expect(order()).toEqual(["farm014", "farm018"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search profiles" }), {
      target: { value: "018" },
    });
    expect(order()).toEqual(["farm018"]);
  });

  it("sorts by name and by progress", async () => {
    openProfiles({ profiles: fakeProfiles() });
    await screen.findByText("Farm 014");
    fireEvent.click(within(header("Tasks")).getByRole("button"));
    expect(header("Tasks")).toHaveAttribute("aria-sort", "ascending");
    expect(order()[0]).toBe("farm051");
    fireEvent.click(within(header("Profile")).getByRole("button"));
    expect(order().slice(0, 2)).toEqual(["farm007", "farm009"]);
  });

  it("keeps room for the widest wallet stack and the largest value of the whole list", async () => {
    openProfiles({ profiles: fakeProfiles() });
    await screen.findByText("Farm 014");
    const last = rowOf("Farm 051");
    expect(within(last).getByText("$412")).toHaveAttribute("data-room", "$20,580");
    const stack = within(last).getByRole("img", { name: "EVM" }).parentElement as HTMLElement;
    expect(stack.style.getPropertyValue("--slots")).toBe("4");
  });
});
