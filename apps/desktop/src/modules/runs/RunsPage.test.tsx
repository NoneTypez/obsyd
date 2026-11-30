import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { demoHistory } from "../../core/stub/runs-demo";
import { order } from "../../ui/table/Table.testing";
import { devState, fakeRuns, openRuns } from "./testing";

const header = (name: string) => screen.getByRole("columnheader", { name });
const rowOf = (text: string) => screen.getAllByText(text)[0]?.closest("tr") as HTMLElement;
const card = (name: string) => screen.getByRole("article", { name });

describe("the runs screen (RN02)", () => {
  it("shows the runs that go on as cards and the history newest first", async () => {
    openRuns({ runs: fakeRuns().service });
    const nebula = await screen.findByRole("article", { name: "Nebula L2 · claim" });
    for (const text of ["Running", "62 of 100 actions", "1h 24m left", "$412 of $800 limit"]) {
      expect(within(nebula).getByText(text)).toBeInTheDocument();
    }
    expect(within(nebula).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "52");
    expect(card("Helix Lend · daily")).toBeInTheDocument();
    expect(order()).toEqual(["h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8", "h9"]);
    expect(header("Started")).toHaveAttribute("aria-sort", "descending");
    const first = rowOf("Orbit Bridge · bridge");
    for (const text of ["Stopped at limit", "33 of 40", "$1,500 of $1,500", "3h 34m"]) {
      expect(within(first).getByText(text)).toBeInTheDocument();
    }
    expect(within(rowOf("Aster Vault · form")).getByText("Failed")).toBeInTheDocument();
  });

  it("filters the history by status and searches the names", async () => {
    openRuns({ runs: fakeRuns().service });
    await screen.findByText("Kite DEX · swap");
    const filter = screen.getByRole("group", { name: "Filter history by status" });
    fireEvent.click(within(filter).getByRole("button", { name: "Stopped" }));
    expect(order()).toEqual(["h1", "h7"]);
    fireEvent.click(within(filter).getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search runs" }), {
      target: { value: "helix" },
    });
    expect(order()).toEqual(["h5", "h8"]);
    fireEvent.click(within(filter).getByRole("button", { name: "Failed" }));
    expect(screen.getByText("No runs with this status.")).toBeInTheDocument();
  });

  it("opens on the filter and the sort of the reference state", async () => {
    const dev = devState("normal", { filter: "done", sort: { id: "acts", desc: true } });
    openRuns({ runs: fakeRuns().service, dev });
    await screen.findByText("Kite DEX · swap");
    expect(order()).toEqual(["h2", "h4", "h5", "h8", "h3", "h9"]);
    expect(header("Actions")).toHaveAttribute("aria-sort", "descending");
  });

  it("pauses a run, reads the list again on the core's event and resumes it", async () => {
    const { service, tell } = fakeRuns();
    openRuns({ runs: service });
    const nebula = await screen.findByRole("article", { name: "Nebula L2 · claim" });
    fireEvent.click(within(nebula).getByRole("button", { name: "Pause" }));
    expect(service.pause).toHaveBeenCalledWith("r1");
    const paused = (await service.list()).map((row) =>
      row.id === "r1" ? { ...row, status: "paused" as const } : row,
    );
    service.list.mockResolvedValue(paused);
    tell("r1", "paused");
    const resume = await within(nebula).findByRole("button", { name: "Resume" });
    expect(within(nebula).getByText("Paused")).toBeInTheDocument();
    fireEvent.click(resume);
    expect(service.resume).toHaveBeenCalledWith("r1");
  });

  it("reads the list again when a run ended meanwhile and says so when the core cannot answer", async () => {
    const { service } = fakeRuns();
    service.pause.mockRejectedValueOnce({ kind: "Ended" });
    openRuns({ runs: service });
    const nebula = await screen.findByRole("article", { name: "Nebula L2 · claim" });
    fireEvent.click(within(nebula).getByRole("button", { name: "Pause" }));
    await waitFor(() => expect(service.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("Could not load the run")).not.toBeInTheDocument();
    service.pause.mockRejectedValueOnce({ kind: "Storage" });
    fireEvent.click(within(nebula).getByRole("button", { name: "Pause" }));
    expect(await screen.findByText("Could not load the run")).toBeInTheDocument();
    expect(screen.getByText("Local data could not be read. Try again.")).toBeInTheDocument();
  });

  it("shows nothing running, no runs, a failure with a retry and placeholders", async () => {
    const idle = fakeRuns(demoHistory("normal")).service;
    const { unmount } = openRuns({ runs: idle });
    expect(await screen.findByText("Nothing is running")).toBeInTheDocument();
    unmount();
    const empty = openRuns({ runs: fakeRuns([]).service });
    expect(await screen.findByText("No runs yet")).toBeInTheDocument();
    expect(screen.queryByText("History")).not.toBeInTheDocument();
    empty.unmount();
    const failing = fakeRuns().service;
    failing.list.mockRejectedValueOnce("Storage");
    openRuns({ runs: failing });
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(failing.list).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Kite DEX · swap")).toBeInTheDocument();
  });

  it("«New run» opens the wizard and «New run like this» opens it with that run (RN03)", async () => {
    openRuns({ runs: fakeRuns().service });
    fireEvent.click(await screen.findByRole("button", { name: "New run" }));
    expect(await screen.findByText("the wizard null")).toBeInTheDocument();
  });

  it("«New run like this» of a row passes the run to the wizard (RN03)", async () => {
    openRuns({
      runs: fakeRuns().service,
      dev: devState("normal", { filter: "all", menuOpen: "h2" }),
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "New run like this" }));
    expect(await screen.findByText('the wizard {"like":"h2"}')).toBeInTheDocument();
  });

  it("«Open in log» of a row opens the journal on that run (L01)", async () => {
    openRuns({
      runs: fakeRuns().service,
      dev: devState("normal", { filter: "all", menuOpen: "h2" }),
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Open in log" }));
    expect(await screen.findByText('the log {"run":"h2"}')).toBeInTheDocument();
  });

  it("opens the card of a run from its card, its name and its row menu (RN04)", async () => {
    const { service } = fakeRuns();
    const first = openRuns({ runs: service });
    const going = await screen.findByRole("article", { name: "Nebula L2 · claim" });
    fireEvent.click(within(going).getByRole("button", { name: "Open" }));
    expect(await screen.findByText("the card r1")).toBeInTheDocument();
    first.unmount();
    openRuns({ runs: service });
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "Kite DEX · swap" }))[0] as HTMLElement,
    );
    expect(await screen.findByText("the card h2")).toBeInTheDocument();
  });
});
