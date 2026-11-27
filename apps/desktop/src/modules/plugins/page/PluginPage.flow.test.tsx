import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakePlugins, openPlugin } from "../testing";

describe("what the card of a plugin does (PL05)", () => {
  it("enables an unused plugin at once with a toast and shows its empty panels", async () => {
    const plugins = fakePlugins();
    openPlugin({ plugins }, "probe");
    expect(
      await screen.findByText(
        "No project uses this plugin yet. Bind it to a task in a project checklist.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("No runs with this plugin yet.")).toBeInTheDocument();
    expect(screen.getByText("Not used")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Enable" }));
    await waitFor(() => expect(plugins.setEnabled).toHaveBeenCalledWith("probe", true));
    expect(await screen.findByText("probe enabled")).toBeInTheDocument();
  });

  it("disables after the question and deletes back to the list", async () => {
    const plugins = fakePlugins();
    const { router } = openPlugin({ plugins }, "mint");
    fireEvent.click(await screen.findByRole("button", { name: "Disable" }));
    const off = await screen.findByRole("dialog", { name: "Disable mint?" });
    fireEvent.click(within(off).getByRole("button", { name: "Disable" }));
    await waitFor(() => expect(plugins.setEnabled).toHaveBeenCalledWith("mint", false));
    fireEvent.click(screen.getByRole("button", { name: "Delete plugin" }));
    const remove = await screen.findByRole("dialog", { name: "Delete mint?" });
    fireEvent.click(within(remove).getByRole("button", { name: "Delete plugin" }));
    await waitFor(() => expect(plugins.remove).toHaveBeenCalledWith("mint"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/plugins"));
  });

  it("keeps the name without actions when the page cannot be read, and retries", async () => {
    const plugins = fakePlugins();
    plugins.page.mockRejectedValueOnce("Storage");
    openPlugin({ plugins });
    expect(await screen.findByText("Could not load the plugin")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "claim" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Disable" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("src/index.ts")).toBeInTheDocument();
    expect(plugins.page).toHaveBeenCalledTimes(2);
  });

  it("leaves for the list when the plugin is gone, and opens from the list", async () => {
    const { router } = openPlugin({ plugins: fakePlugins() }, "gone");
    await waitFor(() => expect(router.state.location.pathname).toBe("/plugins"));
    fireEvent.click((await screen.findByText("bridge")).closest("button") as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe("/plugins/bridge"));
  });
});
