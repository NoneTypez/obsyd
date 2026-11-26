import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoPlugins, demoTasks } from "../../../core/stub/project-page-demo";
import { fakeProjects } from "../testing";
import { openProject } from "./testing";

const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

async function opened(path = "/projects/nebula", service = fakeProjects()) {
  const view = openProject({ projects: service }, path);
  await screen.findByRole("heading", { name: "Nebula L2" });
  return { service, ...view };
}

const stat = (term: string) =>
  (screen.getByText(term, { selector: "span" }).parentElement as HTMLElement).textContent;

describe("the project card (J02)", () => {
  it("names itself and sums the project up from its row of the list", async () => {
    const { service } = await opened();
    expect(service.page).toHaveBeenCalledWith("nebula");
    expect(stat("Status")).toBe("StatusClaim open");
    expect(stat("Profiles")).toBe("Profiles52");
    expect(stat("Finished")).toBe("Finished45 of 52");
    expect(stat("Tasks")).toBe("Tasks8");
    expect(stat("Plugins")).toBe("Plugins7");
    expect(screen.getByRole("tab", { name: "Checklist" })).toHaveAttribute("aria-selected", "true");
    for (const name of ["Export CSV", "Edit", "Delete project", "Start run"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("lists the tasks in order with their plugin and the profiles that did them", async () => {
    await opened();
    const third = await screen.findByText("Add liquidity to the ETH/USDC pool");
    const row = third.closest("tr") as HTMLElement;
    expect(within(row).getByText("3")).toBeInTheDocument();
    expect(within(row).getByText("liquidity")).toBeInTheDocument();
    expect(within(row).getByText("v0.8.0")).toBeInTheDocument();
    expect(within(row).getByText("50 of 52")).toBeInTheDocument();
    expect(within(rowOf("Join the Discord and link the wallet")).getByText("Manual")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add task" })).toBeInTheDocument();
  });

  it("offers a task without plugin and the first task without a move up", async () => {
    const service = fakeProjects();
    service.page.mockResolvedValue({ tasks: demoTasks("normal").slice(0, 2), plugins: [] });
    await opened("/projects/nebula", service);
    const more = within(rowOf("Bridge ETH to Nebula")).getByRole("button", {
      name: "More actions",
    });
    fireEvent.keyDown(more, { key: "Enter" });
    const menu = await screen.findByRole("menu");
    const item = (name: string) => within(menu).getByRole("menuitem", { name });
    expect(item("Move up")).toHaveAttribute("aria-disabled", "true");
    expect(item("Move down")).not.toHaveAttribute("aria-disabled");
    expect(item("Mark done manually")).toBeInTheDocument();
    expect(item("Delete task")).toBeInTheDocument();
  });

  it("shows the empty checklist with its own «Add task»", async () => {
    const service = fakeProjects();
    service.page.mockResolvedValue({ tasks: [], plugins: demoPlugins() });
    await opened("/projects/nebula", service);
    expect(await screen.findByText("No tasks yet")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add task" })).toHaveLength(1);
  });

  it("keeps the summary when the checklist cannot be read, and «Retry» reads it again", async () => {
    const service = fakeProjects();
    service.page.mockRejectedValueOnce("Storage");
    await opened("/projects/nebula", service);
    expect(await screen.findByText("The checklist could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
    expect(stat("Tasks")).toBe("Tasks8");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Claim tokens")).toBeInTheDocument();
  });

  it("opens the other tabs by their path (J03)", async () => {
    const { router } = await opened();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Progress" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/nebula/progress"));
    expect(screen.getByRole("tab", { name: "Progress" })).toHaveAttribute("aria-selected", "true");
  });

  it("goes back to the list for a project that does not exist", async () => {
    const { router } = openProject({ projects: fakeProjects() }, "/projects/nope");
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects"));
  });

  it("speaks Russian", async () => {
    openProject({ projects: fakeProjects() }, "/projects/nebula", "ru");
    expect(await screen.findByText("Вручную")).toBeInTheDocument();
    expect(screen.getByText("50 из 52")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Чек-лист" })).toBeInTheDocument();
  });
});
