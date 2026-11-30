import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { openLog, stubLog } from "../testing";

const message = (text: string) =>
  screen.getAllByRole("button", { name: "Open event details" }).find((b) => b.textContent === text);

describe("the details of a journal line (LG-03, L02)", () => {
  it("open from the message with the run, step, target, attempt and the whole message", async () => {
    const { router } = openLog(stubLog("state=normal"));
    await screen.findByText("Sui RPC: rate limit (429), retry in 30 s");
    const button = message(
      "Farm 011: attempt 2 after an error. Gas price rose above the cap",
    ) as HTMLElement;
    fireEvent.click(button);
    const panel = await screen.findByRole("dialog", { name: "Event" });
    const field = (term: string) =>
      within(panel).getByText(term).closest("div")?.querySelector("dd")?.textContent;
    expect(field("Run")).toBe("Helix Lend · daily");
    expect(field("Step")).toBe("daily");
    expect(field("Run item")).toBe("Farm 011");
    expect(field("Attempt")).toBe("2");
    expect(within(panel).getByText("Message").nextSibling?.textContent).toBe(
      "Farm 011: attempt 2 after an error. Gas price rose above the cap",
    );
    fireEvent.click(within(panel).getByRole("button", { name: "Open run" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/runs/r2"));
  });

  it("say a data source line has no run and close back to the row", async () => {
    openLog(stubLog("state=normal"));
    const text = "Sui RPC: rate limit (429), retry in 30 s";
    await screen.findByText(text);
    const button = message(text) as HTMLElement;
    button.focus();
    fireEvent.click(button);
    const panel = await screen.findByRole("dialog", { name: "Event" });
    expect(
      within(panel).getByText("This event belongs to no run: it comes from a data source."),
    ).toBeInTheDocument();
    expect(within(panel).queryByRole("button", { name: "Open run" })).toBeNull();
    fireEvent.keyDown(panel, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(message(text)));
  });

  it("open in a reference state on the line it names", async () => {
    openLog(stubLog("state=normal&overlay=log-event&target=r1-5"));
    const panel = await screen.findByRole("dialog", { name: "Event" });
    expect(within(panel).getByText("Farm 007: failed. Nonce too low")).toBeInTheDocument();
    expect(within(panel).getByText("Nebula L2 · claim")).toBeInTheDocument();
  });
});
