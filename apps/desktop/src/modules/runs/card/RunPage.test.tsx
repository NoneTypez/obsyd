import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { RunDetail } from "../../../core/runs-service";
import { demoRunDetail, demoRunLog } from "../../../core/stub/run-detail-demo";
import { fakeRuns } from "../testing";
import { openRunCard } from "./testing";

const NOW = Date.now();

function withDetail(detail: RunDetail) {
  const fake = fakeRuns();
  fake.card.detail = detail;
  return fake;
}

describe("the run card (RN04)", () => {
  it("names the run, counts its targets and measures its limits", async () => {
    const { service } = fakeRuns();
    openRunCard({ runs: service });
    expect(await screen.findByRole("heading", { name: "Nebula L2 · claim" })).toBeInTheDocument();
    expect(await screen.findByText("Actions done")).toBeInTheDocument();
    expect(screen.getByText("62 of 100")).toBeInTheDocument();
    expect(screen.getByText("$412 of $800")).toBeInTheDocument();
    expect(screen.getByText("73 of 150")).toBeInTheDocument();
    const counts = screen.getByTestId("run-counts");
    expect(within(counts).getByText("29")).toBeInTheDocument();
    expect(within(counts).getByText("17")).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Targets" });
    const rows = within(table).getAllByRole("row");
    expect(rows[1]).toHaveTextContent("Farm 033");
    expect(rows[1]).toHaveTextContent("Running");
    expect(rows[2]).toHaveTextContent("Nonce too low");
  });

  it("shows the live log in the catalog's words", async () => {
    const { service } = fakeRuns();
    openRunCard({ runs: service });
    const log = await screen.findByRole("log", { name: "Live log" });
    expect(
      await within(log).findByText("Run started: up to $800, 150 actions, 6 h"),
    ).toBeInTheDocument();
    expect(within(log).getByText(/Farm 007: failed. Nonce too low/)).toBeInTheDocument();
  });

  it("adds a new line of the log without drawing the others again", async () => {
    const fake = fakeRuns();
    openRunCard({ runs: fake.service });
    const log = await screen.findByRole("log", { name: "Live log" });
    const first = (await within(log).findAllByRole("listitem"))[0];
    const newest = demoRunLog("running").at(-1);
    if (!newest) throw new Error("no line");
    fake.card.more = [{ ...newest, seq: newest.seq + 1, event: "itemDone", target: "Farm 034" }];
    await act(async () => fake.log("r1"));
    expect(await within(log).findByText("Farm 034: step completed")).toBeInTheDocument();
    expect(within(log).getAllByRole("listitem")[0]).toBe(first);
    expect(fake.service.log).toHaveBeenLastCalledWith("r1", { after: newest.seq });
  });

  it("pauses a running run and stops it after its confirmation", async () => {
    const { service } = fakeRuns();
    openRunCard({ runs: service });
    fireEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(service.pause).toHaveBeenCalledWith("r1");
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop this run?" });
    const stop = within(dialog).getByRole("button", { name: "Stop run" });
    await waitFor(() => expect(stop).toBeEnabled());
    fireEvent.click(stop);
    expect(service.stop).toHaveBeenCalledWith("r1");
  });

  it("opens the journal on this run's lines (L01)", async () => {
    const { service } = withDetail(demoRunDetail("done", NOW));
    openRunCard({ runs: service });
    fireEvent.click(await screen.findByRole("button", { name: "Open in log" }));
    expect(await screen.findByText('the log {"run":"r1"}')).toBeInTheDocument();
  });

  it("retries the failed targets of a running run within the same limits", async () => {
    const { service } = fakeRuns();
    openRunCard({ runs: service });
    fireEvent.click(await screen.findByRole("button", { name: "Retry failed" }));
    const dialog = await screen.findByRole("dialog", { name: "Retry failed targets?" });
    expect(dialog).toHaveTextContent("3 failed targets will run again within the same limits.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Retry" }));
    expect(service.retryFailed).toHaveBeenCalledWith("r1");
  });

  it("runs the rest of a stopped run under a new permit typed by its number", async () => {
    const { service } = withDetail(demoRunDetail("stopped-user", NOW));
    openRunCard({ runs: service });
    expect(await screen.findByText(/You stopped this run/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Run the rest" }));
    const dialog = await screen.findByRole("dialog", { name: "Start the run on 18 targets?" });
    const start = within(dialog).getByRole("button", { name: "Start run" });
    expect(start).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Type the number of targets to confirm"), {
      target: { value: "18" },
    });
    fireEvent.click(start);
    expect(service.followUp).toHaveBeenCalledWith("r1", "rest", 18);
    expect(await screen.findByText(/the list/)).toBeInTheDocument();
  });

  it("says why a run stopped at its spend limit", async () => {
    const { service } = withDetail(demoRunDetail("stopped-limit", NOW));
    openRunCard({ runs: service });
    expect(
      await screen.findByText(
        "The spend limit was reached: $800 of $800. 10 targets were not started.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Limit reached")).toBeInTheDocument();
  });

  it("keeps the head while the run cannot be read and reads it again", async () => {
    const { service } = fakeRuns();
    service.detail.mockRejectedValueOnce({ kind: "Storage" });
    openRunCard({ runs: service });
    expect(await screen.findByText("Could not load the run")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Nebula L2 · claim" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Actions done")).toBeInTheDocument();
  });

  it("goes back to the list for a run the list does not have", async () => {
    const { service } = fakeRuns();
    openRunCard({ runs: service }, "nope");
    expect(await screen.findByText(/the list/)).toBeInTheDocument();
  });
});
