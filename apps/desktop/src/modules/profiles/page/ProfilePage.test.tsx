import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoProfilePage } from "../../../core/stub/profile-page-demo";
import { fakeProfiles } from "../testing";
import { openProfile } from "./testing";

const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

async function opened(path = "/profiles/farm014", service = fakeProfiles()) {
  const view = openProfile({ profiles: service }, path);
  await screen.findByRole("heading", { name: "Farm 014" });
  return { service, ...view };
}

describe("the profile page (P03)", () => {
  it("names itself, sums the profile up and lists a row per network", async () => {
    const { service } = await opened();
    expect(service.page).toHaveBeenCalledWith("farm014");
    expect(screen.getByText("$20,580")).toBeInTheDocument();
    expect(screen.getByText("Main farm")).toBeInTheDocument();
    expect(screen.getByText("Works")).toBeInTheDocument();
    expect(await screen.findByText("$14,280")).toBeInTheDocument();
    expect(within(rowOf("EVM")).getByText("0x7a3e…f21c")).toBeInTheDocument();
    expect(screen.getAllByText("No wallet in this network")).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: "Assign from pool" })).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
  });

  it("opens the tab the route names and changes the route with the tab", async () => {
    const { router } = await opened("/profiles/farm014/accounts");
    expect(await screen.findByText("farm014#2210")).toBeInTheDocument();
    expect(screen.getAllByText("In the vault")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Add account" })).toBeInTheDocument();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Projects" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/profiles/farm014/projects"));
    expect(await screen.findByText("6 of 8 tasks")).toBeInTheDocument();
    expect(screen.getByText("Claim open")).toBeInTheDocument();
  });

  it("shows the proxy and the browser profile", async () => {
    await opened("/profiles/farm014/proxy");
    expect(await screen.findByText("198.51.100.24:1080")).toBeInTheDocument();
    expect(screen.getByText("Replied in 182 ms")).toBeInTheDocument();
    expect(screen.getByText("184 MB")).toBeInTheDocument();
  });

  it("shows the empty tabs of a profile without accounts, proxy, projects or notes", async () => {
    const service = fakeProfiles();
    service.page.mockResolvedValue(demoProfilePage("empty"));
    await opened("/profiles/farm014/proxy", service);
    expect(await screen.findByText("This profile has no proxy")).toBeInTheDocument();
    expect(screen.getByText("Created on the first run that needs a browser.")).toBeInTheDocument();
  });

  it("keeps the summary when the tabs cannot be read, and «Retry» reads them again", async () => {
    const service = fakeProfiles();
    service.page.mockRejectedValueOnce("Storage");
    await opened("/profiles/farm014", service);
    expect(await screen.findByText("Could not load profiles")).toBeInTheDocument();
    expect(screen.getByText("$20,580")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("$14,280")).toBeInTheDocument();
    expect(service.page).toHaveBeenCalledTimes(2);
  });

  it("keeps a saved note when the person comes back to the tab", async () => {
    const { service } = await opened("/profiles/farm014/notes");
    const field = await screen.findByRole("textbox", { name: "Notes" });
    fireEvent.change(field, { target: { value: "Season 2 snapshot" } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(service.saveNotes).toHaveBeenCalledWith("farm014", "Season 2 snapshot"),
    );
    await screen.findByText("Saved");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Projects" }));
    await screen.findByText("Nebula L2");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Notes" }));
    expect(await screen.findByRole("textbox", { name: "Notes" })).toHaveValue("Season 2 snapshot");
  });

  it("goes back to the list for a profile that does not exist", async () => {
    const { router } = openProfile({ profiles: fakeProfiles() }, "/profiles/nobody");
    await waitFor(() => expect(router.state.location.pathname).toBe("/profiles"));
  });
});
