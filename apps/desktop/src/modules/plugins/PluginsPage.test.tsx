import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { devState, fakePlugins, openPlugins } from "./testing";

const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;
const names = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelector("td")?.textContent ?? "");

describe("the plugins screen (PL04)", () => {
  it("lists each plugin with its version, the short hash, where it is used and its switch", async () => {
    openPlugins({ plugins: fakePlugins() });
    const bridge = rowOf(await screen.findByText("bridge").then((el) => el.textContent ?? ""));
    for (const text of ["v0.9.3", "cb113a6e…e52f", "2 projects", "Enabled"]) {
      expect(within(bridge).getByText(text)).toBeInTheDocument();
    }
    expect(within(bridge).getByText("cb113a6e…e52f")).toHaveAttribute(
      "title",
      expect.stringMatching(/^cb113a6e[0-9a-f]{52}e52f$/),
    );
    expect(within(bridge).getByRole("switch", { name: "Disable bridge" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const probe = rowOf("probe");
    expect(within(probe).getByText("Not used")).toBeInTheDocument();
    expect(within(probe).getByRole("switch", { name: "Enable probe" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    const tabs = screen.getByRole("tablist");
    expect(within(tabs).getByRole("tab", { name: "Plugins 10" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(tabs).getByRole("tab", { name: "Exchange adapters 1" })).toBeInTheDocument();
  });

  it("filters by status and searches names and descriptions", async () => {
    openPlugins({ plugins: fakePlugins() });
    await screen.findByText("bridge");
    const filter = screen.getByRole("group", { name: "Status filter" });
    fireEvent.click(within(filter).getByRole("button", { name: "Disabled" }));
    expect(names()).toEqual([expect.stringContaining("probe")]);
    fireEvent.click(within(filter).getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search plugins" }), {
      target: { value: "browser" },
    });
    expect(names()).toEqual([expect.stringContaining("form"), expect.stringContaining("vote")]);
    fireEvent.click(within(filter).getByRole("button", { name: "Disabled" }));
    expect(screen.getByText("No plugins with this status.")).toBeInTheDocument();
  });

  it("shows the adapters with their lead and test on their own tab", async () => {
    openPlugins({ plugins: fakePlugins() });
    await screen.findByText("bridge");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Exchange adapters 1" }));
    expect(await screen.findByText("acme-ex")).toBeInTheDocument();
    expect(
      screen.getByText(/Adapters connect exchanges beyond the eight built in/),
    ).toBeInTheDocument();
    expect(screen.getByText("Passed Nov 12, 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Install adapter" })).toBeInTheDocument();
    expect(screen.queryByRole("searchbox")).toBeNull();
  });

  it("opens on the adapters when the exchanges screen leads there (E09b)", async () => {
    openPlugins({ plugins: fakePlugins() }, "en", {
      pathname: "/plugins",
      state: { tab: "adapters" },
    });
    expect(await screen.findByText("acme-ex")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Exchange adapters 1" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("invites to the first plugin when there is none and offers to retry a failed read", async () => {
    const empty = openPlugins({ plugins: fakePlugins([]) });
    expect(await screen.findByText("No plugins installed")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Install plugin" })).toHaveLength(2);
    empty.unmount();
    const service = fakePlugins();
    service.list.mockRejectedValueOnce("Storage");
    openPlugins({ plugins: service });
    expect(await screen.findByText("Could not load plugins")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("bridge")).toBeInTheDocument();
  });

  it("turns a plugin on at once with a toast, and asks before turning one off", async () => {
    const service = fakePlugins();
    openPlugins({ plugins: service });
    fireEvent.click(await screen.findByRole("switch", { name: "Enable probe" }));
    await waitFor(() => expect(service.setEnabled).toHaveBeenCalledWith("probe", true));
    expect(await screen.findByText("probe enabled")).toBeInTheDocument();
    expect(screen.getByText("It can be chosen for new runs.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Disable mint" }));
    const dialog = await screen.findByRole("dialog", { name: "Disable mint?" });
    expect(within(dialog).getByText(/1 project uses this plugin/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Disable" }));
    await waitFor(() => expect(service.setEnabled).toHaveBeenCalledWith("mint", false));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.list).toHaveBeenCalledTimes(3);
  });

  it("deletes from the row menu after the confirmation, and names a going run that holds the plugin", async () => {
    const service = fakePlugins();
    service.remove.mockRejectedValueOnce("InActiveRun");
    openPlugins({ plugins: service });
    await screen.findByText("bridge");
    fireEvent.pointerDown(within(rowOf("probe")).getByRole("button", { name: "More actions" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete probe?" });
    expect(
      within(dialog).getByText("The plugin is removed from OBSYD. Nothing uses it."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete plugin" }));
    expect(
      await within(dialog).findByText(
        "A going run uses this plugin. Stop it, then delete the plugin.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete plugin" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.remove).toHaveBeenCalledWith("probe");
  });

  it("opens the menu, the dialog or the toast a reference state asks for", async () => {
    openPlugins({
      plugins: fakePlugins(),
      dev: devState("normal", { tab: "plugins", filter: "all", off: "mint" }),
    });
    expect(await screen.findByRole("dialog", { name: "Disable mint?" })).toBeInTheDocument();
  });
});
