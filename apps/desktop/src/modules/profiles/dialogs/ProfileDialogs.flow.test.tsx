import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { devState, openProfiles, stubProfiles } from "../testing";

const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => screen.getByRole("dialog");
const panel = () => screen.getByRole("navigation", { name: "Groups" });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
const type = (label: string, value: string) =>
  fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });

async function selectFirstThree() {
  await screen.findByText("Farm 014");
  for (const name of ["Farm 014", "Farm 007", "Farm 022"]) {
    const row = screen.getByText(name).closest("tr");
    if (!row) throw new Error(`no row ${name}`);
    fireEvent.click(within(row).getByRole("checkbox"));
  }
}

describe("the profile dialogs (P02)", () => {
  it("creates a profile: an empty name is refused in the field, then the list shows it", async () => {
    const profiles = stubProfiles();
    openProfiles({ profiles });
    await screen.findByText("Farm 014");
    fireEvent.click(button("New profile"));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Create profile" }));
    expect(await within(dialog()).findByText("Enter a profile name.")).toBeInTheDocument();
    expect(profiles.create).not.toHaveBeenCalled();
    type("Name", "Farm 060");
    type("Note", "Season 3");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Create profile" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(profiles.create).toHaveBeenCalledWith({
      name: "Farm 060",
      groupId: null,
      notes: "Season 3",
    });
    expect(await screen.findByText("Farm 060")).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: /All profiles/ })).toHaveTextContent("53");
  });

  it("creates a group from the panel and refuses a name the panel already has", async () => {
    const profiles = stubProfiles();
    openProfiles({ profiles });
    await screen.findByText("Farm 014");
    fireEvent.click(button("New group"));
    type("Group name", "Main farm");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Create group" }));
    expect(profiles.createGroup).not.toHaveBeenCalled();
    expect(within(dialog()).getByLabelText("Group name")).toHaveAttribute("aria-invalid", "true");
    type("Group name", " Spare ");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Create group" }));
    await closed();
    expect(await within(panel()).findByRole("button", { name: /Spare/ })).toBeInTheDocument();
    expect(profiles.createGroup).toHaveBeenCalledWith(" Spare ");
  });

  it("renames and deletes the current group from its menu; its profiles stay", async () => {
    const profiles = stubProfiles();
    const preset = { group: "main", selected: [] };
    openProfiles({ profiles, dev: devState("normal", preset) });
    await screen.findByText("Farm 014");
    fireEvent.pointerDown(within(panel()).getByRole("button", { name: "Group actions" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    expect(within(dialog()).getByLabelText("Group name")).toHaveValue("Main farm");
    type("Group name", "Main");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    await closed();
    expect(await within(panel()).findByRole("button", { name: /^Main20/ })).toBeInTheDocument();

    fireEvent.pointerDown(within(panel()).getByRole("button", { name: "Group actions" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete group" }));
    expect(within(dialog()).getByText("Delete group “Main”?")).toBeInTheDocument();
    expect(
      within(dialog()).getByText("20 profiles stay and move to “No group”."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete group" }));
    await waitFor(() => expect(profiles.deleteGroup).toHaveBeenCalledWith("main"));
    await closed();
    expect(await within(panel()).findByRole("button", { name: /No group/ })).toHaveTextContent(
      "28",
    );
    const current = within(panel()).getByRole("button", { name: /All profiles/ });
    expect(current).toHaveAttribute("aria-current", "true");
  });

  it("moves the selected profiles to the chosen group and clears the selection", async () => {
    const profiles = stubProfiles();
    openProfiles({ profiles });
    await selectFirstThree();
    fireEvent.click(button("Move to group"));
    expect(within(dialog()).getByText("Move 3 profiles to:")).toBeInTheDocument();
    expect(within(dialog()).getByRole("radio", { name: /Main farm/ })).toBeChecked();
    fireEvent.click(within(dialog()).getByRole("radio", { name: /Cold storage/ }));
    fireEvent.click(within(dialog()).getByRole("button", { name: "Move" }));
    await waitFor(() =>
      expect(profiles.move).toHaveBeenCalledWith(["farm014", "farm007", "farm022"], "cold"),
    );
    await closed();
    expect(await within(panel()).findByRole("button", { name: /Cold storage/ })).toHaveTextContent(
      "3",
    );
    expect(screen.queryByText("3 selected")).toBeNull();
  });

  it("deletes the selected profiles only after their number is typed", async () => {
    const profiles = stubProfiles();
    openProfiles({ profiles });
    await selectFirstThree();
    fireEvent.click(button("Delete"));
    const box = await within(dialog()).findByText("Wallets moving to the pool");
    expect(box.parentElement).toHaveTextContent("9");
    expect(within(dialog()).getByText("Passwords deleted").parentElement).toHaveTextContent("8");
    const go = within(dialog()).getByRole("button", { name: "Delete profiles" });
    expect(go).toBeDisabled();
    type("Type 3 to confirm", "3");
    fireEvent.click(go);
    await waitFor(() =>
      expect(profiles.remove).toHaveBeenCalledWith(["farm014", "farm007", "farm022"]),
    );
    await waitFor(() => expect(screen.queryByText("Farm 014")).toBeNull());
    expect(screen.getByText("Farm 031")).toBeInTheDocument();
  });

  it("keeps a dialog open with the one failure line when the core refuses", async () => {
    const profiles = stubProfiles();
    profiles.remove = () => Promise.reject("InActiveRun");
    openProfiles({ profiles });
    await selectFirstThree();
    fireEvent.click(button("Delete"));
    type("Type 3 to confirm", "3");
    fireEvent.click(await within(dialog()).findByRole("button", { name: "Delete profiles" }));
    expect(
      await within(dialog()).findByText("Local data could not be read. Try again."),
    ).toBeInTheDocument();
  });
});

describe("a dialog opened before the group panel is read (P02)", () => {
  it("chooses the first group once the panel comes", async () => {
    const profiles = stubProfiles("selected");
    let answer: (value: Awaited<ReturnType<typeof profiles.groups>>) => void = () => undefined;
    const later = profiles.groups();
    profiles.groups = () => new Promise((resolve) => (answer = resolve));
    const preset = { group: "all", selected: ["farm014"], overlay: "move" as const };
    openProfiles({ profiles, dev: devState("selected", preset) });
    expect(await screen.findByRole("radio", { name: "No group" })).toBeChecked();
    answer(await later);
    expect(await screen.findByRole("radio", { name: /Main farm/ })).toBeChecked();
  });
});
