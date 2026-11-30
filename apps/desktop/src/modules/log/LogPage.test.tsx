import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { openLog, stubLog } from "./testing";

const rows = () => screen.getAllByRole("row").slice(1);
const firstMessage = () => within(rows()[0] as HTMLElement).getAllByRole("cell")[5]?.textContent;
const tab = (name: RegExp) => screen.getByRole("tab", { name });

describe("the journal's «Runs» tab (L01)", () => {
  it("shows every run's lines newest first with the tabs' counts and the unread errors", async () => {
    openLog(stubLog("state=normal"));
    await screen.findByText("Sui RPC: rate limit (429), retry in 30 s");
    expect(tab(/Runs/).textContent).toBe("Runs 39");
    expect(tab(/Audit/).textContent).toBe("Audit 15");
    expect(screen.getByRole("button", { name: "3 unread errors" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Time/ })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    const first = within(rows()[0] as HTMLElement);
    for (const text of ["New", "System", "Error", "—"])
      expect(first.getByText(text)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeInTheDocument();
  });

  it("filters the level in the core, and the unread flag shows the errors", async () => {
    openLog(stubLog("state=normal"));
    await screen.findByText("Sui RPC: rate limit (429), retry in 30 s");
    fireEvent.click(screen.getByRole("button", { name: "3 unread errors" }));
    await waitFor(() => expect(rows().every((row) => within(row).queryByText("Error"))).toBe(true));
    const level = screen.getByRole("group", { name: "Level" });
    expect(within(level).getByRole("button", { name: "Errors" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("turns the order, filters a run and searches the lines read", async () => {
    openLog(stubLog("state=normal"));
    await screen.findByText("Sui RPC: rate limit (429), retry in 30 s");
    fireEvent.click(screen.getByRole("button", { name: "Time, newest first. Show oldest first." }));
    await waitFor(() => expect(firstMessage()).toBe("Run started: up to $200, 60 actions, 3 h"));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search events" }), {
      target: { value: "captcha" },
    });
    expect(rows()).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search events" }), {
      target: { value: "nothing like it" },
    });
    expect(screen.getByText("No events match this filter.")).toBeInTheDocument();
  });

  it("chooses one run from the filter's menu", async () => {
    openLog(stubLog("state=normal"));
    await screen.findByText("Sui RPC: rate limit (429), retry in 30 s");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Run" }), {
      button: 0,
      ctrlKey: false,
    });
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "Aster Vault · form" }));
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(screen.getByRole("button", { name: "Run" }).textContent).toBe("Aster Vault · form");
  });

  it("opens on the lines of the run «Open in log» came from", async () => {
    openLog(stubLog("state=normal"), "en", { run: "h6" });
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(screen.getByRole("button", { name: "Run" }).textContent).toBe("Aster Vault · form");
  });

  it("says how many lines of the many show and reads more", async () => {
    openLog(stubLog("state=many"));
    await screen.findByText("Showing 400 of 10,482 events");
    expect(tab(/Runs/).textContent).toBe("Runs 10,482");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.queryByText("Showing 400 of 10,482 events")).toBeNull());
  });

  it("says when there is nothing yet or the lines cannot be read, with no export", async () => {
    const { unmount } = openLog(stubLog("state=empty"));
    expect(await screen.findByText("No events yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Export CSV" })).toBeNull();
    unmount();
    openLog(stubLog("state=error"));
    expect(await screen.findByText("Could not load the log")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unread/ })).toBeNull();
  });
});

describe("the journal's «Audit» tab (L01)", () => {
  it("shows the sensitive actions with their result and the note", async () => {
    openLog(stubLog("state=normal&tab=audit"));
    await screen.findByText("Run log, CSV");
    expect(
      screen.getByText("Audit records never contain keys, passwords or secrets."),
    ).toBeInTheDocument();
    expect(screen.getByText("Wrong password")).toBeInTheDocument();
    expect(screen.getByText("The exchange rejected the API key")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unread/ })).toBeNull();
  });

  it("says there are no records yet", async () => {
    openLog(stubLog("state=empty&tab=audit"));
    expect(await screen.findByText("No audit records yet")).toBeInTheDocument();
  });
});

describe("the journal and the core's events (L01)", () => {
  it("reads the new lines after the newest held and marks them seen on leaving", async () => {
    const services = stubLog("state=normal");
    const log = services.log;
    if (!log) throw new Error("no log");
    const listeners = new Set<() => void>();
    const tell = () => {
      for (const listener of listeners) listener();
    };
    const events = vi.spyOn(log, "events");
    const markSeen = vi.spyOn(log, "markSeen");
    vi.spyOn(log, "onChange").mockImplementation((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    });
    const view = openLog(services);
    await screen.findByText("Sui RPC: rate limit (429), retry in 30 s");
    act(() => tell());
    await waitFor(() =>
      expect(events).toHaveBeenLastCalledWith(expect.objectContaining({ after: 39 })),
    );
    view.unmount();
    expect(markSeen).toHaveBeenCalledWith(39);
  });
});
