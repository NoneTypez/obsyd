import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoProjects } from "../../core/stub/projects-demo";
import { order } from "../../ui/table/Table.testing";
import { devState, fakeProjects, openProjects } from "./testing";

const header = (name: string) => screen.getByRole("columnheader", { name });
const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

describe("the projects screen (J01)", () => {
  it("lists every project, the latest updated first, with networks, status, progress, tasks and time", async () => {
    openProjects({ projects: fakeProjects() });
    expect(await screen.findByText("Nebula L2")).toBeInTheDocument();
    expect(order()).toEqual(["nebula", "helix", "orbit", "kite", "prism", "aster", "lumen"]);
    expect(header("Updated")).toHaveAttribute("aria-sort", "descending");
    const first = rowOf("Nebula L2");
    for (const text of ["Claim open", "45 of 52", "8 tasks", "21:42"]) {
      expect(within(first).getByText(text)).toBeInTheDocument();
    }
    expect(within(first).getByRole("img", { name: "EVM" })).toBeInTheDocument();
    expect(within(first).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "87");
    expect(within(rowOf("Orbit Bridge")).getByRole("img", { name: "SOL" })).toBeInTheDocument();
    expect(within(rowOf("Lumen Staking")).getByText("Finished")).toBeInTheDocument();
  });

  it("filters by status and searches the names", async () => {
    openProjects({ projects: fakeProjects() });
    await screen.findByText("Nebula L2");
    const filter = screen.getByRole("group", { name: "Status" });
    fireEvent.click(within(filter).getByRole("button", { name: "Active" }));
    expect(order()).toEqual(["helix", "orbit", "kite"]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search projects" }), {
      target: { value: "kite" },
    });
    expect(order()).toEqual(["kite"]);
    fireEvent.click(within(filter).getByRole("button", { name: "Finished" }));
    expect(screen.getByText("No projects with this status.")).toBeInTheDocument();
  });

  it("sorts by name when the reference state asks", async () => {
    const dev = devState("normal", { status: "all", sort: { id: "name", desc: false } });
    openProjects({ projects: fakeProjects(), dev });
    await screen.findByText("Nebula L2");
    expect(order()[0]).toBe("aster");
    expect(header("Project")).toHaveAttribute("aria-sort", "ascending");
  });

  it("opens on the status of the reference state", async () => {
    const dev = devState("long", { status: "ended" });
    openProjects({ projects: fakeProjects(demoProjects("long")), dev });
    expect(await screen.findByText("No projects with this status.")).toBeInTheDocument();
    const filter = screen.getByRole("group", { name: "Status" });
    expect(within(filter).getByRole("button", { name: "Finished" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("invites to the first project when there is none", async () => {
    openProjects({ projects: fakeProjects([]) });
    expect(await screen.findByText("No projects yet")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    const buttons = screen.getAllByRole("button", { name: "New project" });
    fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
    expect(await screen.findByRole("dialog", { name: "New project" })).toBeInTheDocument();
  });

  it("says when the list cannot be read and reads it again on Retry", async () => {
    const projects = fakeProjects();
    projects.list.mockRejectedValueOnce("Storage");
    openProjects({ projects });
    expect(await screen.findByText("Could not load projects")).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Nebula L2")).toBeInTheDocument();
    expect(projects.list).toHaveBeenCalledTimes(2);
  });

  it("speaks Russian", async () => {
    openProjects({ projects: fakeProjects() }, "ru");
    expect(await screen.findByText("45 из 52")).toBeInTheDocument();
    expect(within(rowOf("Nebula L2")).getByText("8 задач")).toBeInTheDocument();
  });
});
