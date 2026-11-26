import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEMO_DESCRIPTION } from "../../core/stub/projects-demo";
import { devState, fakeProjects, openProjects } from "./testing";

const dialog = (name: string) => screen.findByRole("dialog", { name });

async function rowMenu(project: string) {
  await screen.findByText(project);
  const row = screen.getByText(project).closest("tr") as HTMLElement;
  const more = within(row).getByRole("button", { name: "More actions" });
  fireEvent.keyDown(more, { key: "Enter" });
  return screen.findByRole("menu");
}

describe("opening a project (J02)", () => {
  it("opens the card from the name and from «Open» of the menu", async () => {
    const { router } = openProjects({ projects: fakeProjects() });
    fireEvent.click(await screen.findByRole("button", { name: "Orbit Bridge" }));
    expect(router.state.location.pathname).toBe("/projects/orbit");
    await router.navigate("/projects");
    const menu = await rowMenu("Nebula L2");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Open" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/nebula"));
  });
});

describe("creating, editing and deleting projects (J01)", () => {
  it("refuses an empty name under the field, then creates the project and reads the list again", async () => {
    const projects = fakeProjects();
    openProjects({ projects });
    await screen.findByText("Nebula L2");
    fireEvent.click(screen.getByRole("button", { name: "New project" }));
    const form = await dialog("New project");
    const create = within(form).getByRole("button", { name: "Create project" });
    fireEvent.click(create);
    expect(within(form).getByText("Enter a project name.")).toBeInTheDocument();
    expect(create).toBeDisabled();
    expect(projects.create).not.toHaveBeenCalled();
    fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Vela Perps" } });
    expect(create).toBeEnabled();
    fireEvent.click(within(form).getByRole("checkbox", { name: "SOL" }));
    fireEvent.click(create);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(projects.create).toHaveBeenCalledWith({
      name: "Vela Perps",
      description: "",
      chains: ["evm", "solana"],
      status: "new",
    });
    expect(projects.list).toHaveBeenCalledTimes(2);
  });

  it("offers open, edit, run and delete in the row menu", async () => {
    openProjects({ projects: fakeProjects() });
    const menu = await rowMenu("Orbit Bridge");
    const items = within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(items).toEqual(["Open", "Edit project", "Start a run", "Delete project"]);
  });

  it("edits a project from its menu with its fields filled in", async () => {
    const projects = fakeProjects();
    openProjects({ projects });
    fireEvent.click(
      within(await rowMenu("Nebula L2")).getByRole("menuitem", { name: "Edit project" }),
    );
    const form = await dialog("Edit project");
    expect(within(form).getByLabelText("Name")).toHaveValue("Nebula L2");
    expect(within(form).getByLabelText("Description")).toHaveValue(DEMO_DESCRIPTION);
    expect(within(form).getByRole("checkbox", { name: "EVM" })).toBeChecked();
    fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Nebula" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(projects.update).toHaveBeenCalled());
    expect(projects.update).toHaveBeenCalledWith("nebula", {
      name: "Nebula",
      description: DEMO_DESCRIPTION,
      chains: ["evm"],
      status: "claim",
    });
  });

  it("deletes a project after the confirmation", async () => {
    const projects = fakeProjects();
    openProjects({ projects });
    fireEvent.click(
      within(await rowMenu("Kite DEX")).getByRole("menuitem", { name: "Delete project" }),
    );
    const confirm = await dialog("Delete Kite DEX?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(projects.remove).toHaveBeenCalledWith("kite");
    expect(projects.list).toHaveBeenCalledTimes(2);
  });

  it("keeps the dialog with one line when the core refuses the deletion", async () => {
    const projects = fakeProjects();
    projects.remove.mockRejectedValueOnce("HasRuns");
    openProjects({ projects });
    fireEvent.click(
      within(await rowMenu("Kite DEX")).getByRole("menuitem", { name: "Delete project" }),
    );
    const confirm = await dialog("Delete Kite DEX?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete project" }));
    expect(
      await within(confirm).findByText("Local data could not be read. Try again."),
    ).toBeInTheDocument();
  });

  it("opens the dialogs and the menu of the reference states", async () => {
    const preset = { status: "all" as const, overlay: "project-new-error" as const };
    openProjects({ projects: fakeProjects(), dev: devState("normal", preset) });
    const form = await dialog("New project");
    expect(within(form).getByText("Enter a project name.")).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Create project" })).toBeDisabled();
  });

  it("opens the deletion of the reference project", async () => {
    const preset = { status: "all" as const, overlay: "project-delete" as const, target: "nebula" };
    openProjects({ projects: fakeProjects(), dev: devState("normal", preset) });
    expect(await dialog("Delete Nebula L2?")).toBeInTheDocument();
  });
});
