import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeProjects } from "../testing";
import { openProject } from "./testing";

const dialog = (name: string) => screen.findByRole("dialog", { name });

async function opened(service = fakeProjects()) {
  const view = openProject({ projects: service });
  await screen.findByText("Claim tokens");
  return { service, ...view };
}

async function taskMenu(label: string) {
  const row = screen.getByText(label).closest("tr") as HTMLElement;
  fireEvent.keyDown(within(row).getByRole("button", { name: "More actions" }), { key: "Enter" });
  return screen.findByRole("menu");
}

describe("changing the checklist and the project (J02)", () => {
  it("refuses an empty task under the field, then adds the task and reads the page again", async () => {
    const { service } = await opened();
    fireEvent.click(screen.getByRole("button", { name: "Add task" }));
    const form = await dialog("New task");
    const add = within(form).getByRole("button", { name: "Add task" });
    fireEvent.click(add);
    expect(within(form).getByText("Enter a task name.")).toBeInTheDocument();
    expect(add).toBeDisabled();
    fireEvent.change(within(form).getByLabelText("Task"), { target: { value: "Vote" } });
    fireEvent.click(add);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(service.addTask).toHaveBeenCalledWith({
      projectId: "nebula",
      label: "Vote",
      pluginId: null,
    });
    expect(service.page).toHaveBeenCalledTimes(2);
    expect(service.list).toHaveBeenCalledTimes(2);
  });

  it("edits a task with its plugin", async () => {
    const { service } = await opened();
    const menu = await taskMenu("Add liquidity to the ETH/USDC pool");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Edit task" }));
    const form = await dialog("Edit task");
    expect(within(form).getByLabelText("Task")).toHaveValue("Add liquidity to the ETH/USDC pool");
    expect(within(form).getByText("liquidity")).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText("Task"), { target: { value: "Pool" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(service.updateTask).toHaveBeenCalledWith({
        taskId: "t3",
        label: "Pool",
        pluginId: "liquidity",
      }),
    );
  });

  it("moves a task up and down from its menu", async () => {
    const { service } = await opened();
    let menu = await taskMenu("Mint the season pass");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Move up" }));
    await waitFor(() => expect(service.moveTask).toHaveBeenCalledWith("t4", "up"));
    menu = await taskMenu("Mint the season pass");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Move down" }));
    await waitFor(() => expect(service.moveTask).toHaveBeenCalledWith("t4", "down"));
    expect(service.page).toHaveBeenCalledTimes(3);
  });

  it("deletes a task after the confirmation", async () => {
    const { service } = await opened();
    const menu = await taskMenu("Claim tokens");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete task" }));
    const confirm = await dialog("Delete the task “Claim tokens”?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete task" }));
    await waitFor(() => expect(service.removeTask).toHaveBeenCalledWith("t8"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps the delete dialog with one line when the core refuses", async () => {
    const service = fakeProjects();
    service.removeTask.mockRejectedValue("Storage");
    await opened(service);
    const menu = await taskMenu("Claim tokens");
    fireEvent.click(within(menu).getByRole("menuitem", { name: "Delete task" }));
    const confirm = await dialog("Delete the task “Claim tokens”?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete task" }));
    expect(
      await within(confirm).findByText("Local data could not be read. Try again."),
    ).toBeInTheDocument();
  });

  it("edits the project from the head and reads the summary again", async () => {
    const { service } = await opened();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const form = await dialog("Edit project");
    expect(within(form).getByLabelText("Name")).toHaveValue("Nebula L2");
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(service.update).toHaveBeenCalled());
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(2));
  });

  it("deletes the project from the head and goes back to the list", async () => {
    const { service, router } = await opened();
    fireEvent.click(screen.getByRole("button", { name: "Delete project" }));
    const confirm = await dialog("Delete Nebula L2?");
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects"));
    expect(service.remove).toHaveBeenCalledWith("nebula");
  });
});
