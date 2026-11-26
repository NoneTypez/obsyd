import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoMatrix, demoVolume } from "../../../core/stub/project-progress-demo";
import { fakeProjects } from "../testing";
import { openProject } from "./testing";

// The states of the shared tabs the reference does not draw (J04): long profile names, a refused notes save.
async function opened(tab: string, service = fakeProjects()) {
  openProject({ projects: service }, `/projects/nebula/${tab}`, "en");
  await screen.findByRole("heading", { name: "Nebula L2" });
  return service;
}

const LONG = /^Farm 001 · airdrop farm/;

describe("the project states the reference does not draw (J04)", () => {
  it("keeps a long profile name of the matrix whole in its title", async () => {
    const service = fakeProjects();
    service.progress.mockResolvedValue(demoMatrix("long"));
    await opened("progress", service);
    const name = await screen.findByText(LONG);
    expect(name.closest("[title]")?.getAttribute("title")).toBe(name.textContent);
  });

  it("keeps a long profile name of the volume whole in its title", async () => {
    const service = fakeProjects();
    service.volume.mockResolvedValue(demoVolume("long"));
    await opened("volume", service);
    const name = await screen.findByText(LONG);
    expect(name.closest("[title]")?.getAttribute("title")).toBe(name.textContent);
  });

  it("says a refused notes save in one line, keeps the text and saves the next change", async () => {
    const service = fakeProjects();
    service.saveNotes.mockRejectedValueOnce("Storage");
    await opened("notes", service);
    const field = (await screen.findByRole("textbox", { name: "Notes" })) as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Re-check the form." } });
    fireEvent.blur(field);
    expect(await screen.findByText("Local data could not be read. Try again.")).toBeVisible();
    expect(screen.queryByText("Saved")).toBeNull();
    expect(field.value).toBe("Re-check the form.");
    fireEvent.change(field, { target: { value: "Re-check the form twice." } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(service.saveNotes).toHaveBeenLastCalledWith("nebula", "Re-check the form twice."),
    );
    expect(await screen.findByText("Saved")).toBeVisible();
    expect(screen.queryByText("Local data could not be read. Try again.")).toBeNull();
  });
});
