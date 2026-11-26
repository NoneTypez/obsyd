import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeProjects } from "../testing";
import { openProject } from "./testing";

const rowOf = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

async function opened(tab: string, service = fakeProjects(), lang: "en" | "ru" = "en") {
  const view = openProject({ projects: service }, `/projects/nebula/${tab}`, lang);
  await screen.findByRole("heading", { name: "Nebula L2" });
  return { service, ...view };
}

describe("the progress tab of a project (J03)", () => {
  it("draws every profile against every task, unfinished first, and sums the finished up", async () => {
    const { service } = await opened("progress");
    expect(service.progress).toHaveBeenCalledWith("nebula");
    const farm = within(await screen.findByRole("table", { name: "Progress" }));
    const first = farm.getAllByRole("row")[1] as HTMLElement;
    expect(within(first).getByText("Farm 014")).toBeVisible();
    expect(within(first).getByText("6 of 8")).toBeVisible();
    expect(within(first).getAllByRole("img", { name: "Not done" })).toHaveLength(2);
    expect(within(first).getAllByRole("img", { name: "Done" })).toHaveLength(6);
    expect(screen.getByText("45 of 52 profiles finished all tasks")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Not finished" }));
    expect(farm.getAllByRole("row")).toHaveLength(8);
    expect(service.page).toHaveBeenCalledTimes(1);
  });

  it("says there is nothing to track, or that it failed and reads again on «Retry»", async () => {
    const service = fakeProjects();
    service.progress.mockResolvedValueOnce({ tasks: [], rows: [], wallets: [] });
    await opened("progress", service);
    expect(await screen.findByText("No tasks to track")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Mark done manually" })).not.toBeInTheDocument();
    const failing = fakeProjects();
    failing.progress.mockRejectedValueOnce("Storage");
    await opened("progress", failing);
    expect(await screen.findByText("The progress could not be loaded.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Farm 014")).toBeVisible();
  });

  it("marks the first open task for a profile that has not done it, then reads the tab again", async () => {
    const { service } = await opened("progress");
    fireEvent.click(await screen.findByRole("button", { name: "Mark done manually" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Mark a task done" }));
    expect(dialog.getByRole("button", { name: /Task/ })).toHaveTextContent("Add liquidity");
    expect(dialog.getByRole("radio", { name: "A profile" })).toBeChecked();
    expect(dialog.getByRole("button", { name: /^Profile/ })).toHaveTextContent("Farm 022");
    fireEvent.click(dialog.getByRole("button", { name: "Mark done" }));
    await waitFor(() =>
      expect(service.markDone).toHaveBeenCalledWith({
        taskId: "t3",
        target: { profile: { id: "mp22" } },
      }),
    );
    // The tab's read, the dialog's own read, and the tab again after the mark.
    await waitFor(() => expect(service.progress).toHaveBeenCalledTimes(3));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("marks the task of the menu for a wallet of a profile", async () => {
    const { service } = await opened("");
    const more = within(rowOf("Mint the season pass")).getByRole("button", {
      name: "More actions",
    });
    fireEvent.keyDown(more, { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Mark done manually" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Mark a task done" }));
    fireEvent.click(dialog.getByRole("radio", { name: "A wallet" }));
    expect(dialog.getByRole("button", { name: /^Wallet/ })).toHaveTextContent("Farm 014 · EVM");
    fireEvent.click(dialog.getByRole("button", { name: "Mark done" }));
    await waitFor(() =>
      expect(service.markDone).toHaveBeenCalledWith({
        taskId: "t4",
        target: { wallet: { id: "w-mp14" } },
      }),
    );
  });

  it("says a refused mark in one line and keeps the dialog", async () => {
    const service = fakeProjects();
    service.markDone.mockRejectedValueOnce("WalletWithoutProfile");
    await opened("progress", service);
    fireEvent.click(await screen.findByRole("button", { name: "Mark done manually" }));
    const dialog = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(dialog.getByRole("button", { name: "Mark done" })).toBeEnabled());
    fireEvent.click(dialog.getByRole("button", { name: "Mark done" }));
    expect(await dialog.findByText("Local data could not be read. Try again.")).toBeVisible();
  });
});

describe("the volume and notes tabs of a project (J03)", () => {
  it("sums transactions, volume and fees up and lists every profile", async () => {
    const { service } = await opened("volume");
    expect(service.volume).toHaveBeenCalledWith("nebula");
    const row = within(
      await screen.findByText("Farm 001").then((cell) => cell.closest("tr") as HTMLElement),
    );
    for (const text of ["203", "$19,267", "$132.73", "Nov 12, 2026"])
      expect(row.getByText(text)).toBeVisible();
    for (const text of ["7,795", "$694,277", "$4,626", "$0.59"])
      expect(screen.getByText(text)).toBeVisible();
    expect(
      screen.getByText("Calculated from the transaction history of each profile's wallets."),
    ).toBeVisible();
  });

  it("says when there are no transactions yet", async () => {
    const service = fakeProjects();
    service.volume.mockResolvedValueOnce({ rows: [], transactions: 0, volume: null, fees: null });
    await opened("volume", service);
    expect(await screen.findByText("No transactions yet")).toBeVisible();
  });

  it("shows the saved notes and saves an edit when the field is left", async () => {
    const { service } = await opened("notes");
    const field = await screen.findByRole("textbox", { name: "Notes" });
    expect((field as HTMLTextAreaElement).value).toMatch(/^Claim opens in two weeks/);
    expect(screen.getByText("Saved")).toBeVisible();
    fireEvent.change(field, { target: { value: "Re-check the form." } });
    fireEvent.blur(field);
    await waitFor(() =>
      expect(service.saveNotes).toHaveBeenCalledWith("nebula", "Re-check the form."),
    );
    expect(await screen.findByText("Saved")).toBeVisible();
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Checklist" }));
    fireEvent.mouseDown(await screen.findByRole("tab", { name: "Notes" }));
    const again = await screen.findByRole("textbox", { name: "Notes" });
    expect((again as HTMLTextAreaElement).value).toBe("Re-check the form.");
  });

  it("speaks Russian", async () => {
    await opened("volume", fakeProjects(), "ru");
    expect(await screen.findByText("Комиссия на транзакцию")).toBeVisible();
    expect(screen.getAllByText("12 нояб. 2026 г.")[0]).toBeVisible();
  });
});
