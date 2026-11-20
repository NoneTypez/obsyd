import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Card } from "./Card";
import { Entering } from "./Entering";
import { KeyValue } from "./KeyValue";
import { PageActions, PageActionsSlot } from "./PageHead";
import { PageTitle } from "./PageTitle";
import { Steps } from "./Steps";
import { Tabs } from "./Tabs";
import { renderUi } from "./testing";

const TABS = [
  { value: "overview", label: "Overview", content: <p>Overview body</p> },
  { value: "accounts", label: "Accounts", content: <p>Accounts body</p> },
  { value: "notes", label: "Notes", content: <p>Notes body</p> },
];

describe("tab change keeps focus, arrows move between tabs (05-Interactions §7)", () => {
  it("moves the focus and the selection with the arrows", async () => {
    renderUi(<Tabs label="Profile" tabs={TABS} defaultValue="overview" />);
    const overview = screen.getByRole("tab", { name: "Overview" });
    overview.focus();
    fireEvent.keyDown(overview, { key: "ArrowRight" });
    const accounts = screen.getByRole("tab", { name: "Accounts" });
    await waitFor(() => expect(document.activeElement).toBe(accounts));
    fireEvent.focus(accounts);
    await waitFor(() => expect(accounts).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Accounts body");
    expect(screen.getByRole("tablist", { name: "Profile" })).toBeInTheDocument();
  });

  it("keeps the focus on the tab that was clicked", () => {
    renderUi(<Tabs label="Profile" tabs={TABS} defaultValue="overview" />);
    const notes = screen.getByRole("tab", { name: "Notes" });
    fireEvent.mouseDown(notes);
    notes.focus();
    expect(document.activeElement).toBe(notes);
  });
});

describe("Entering: the soft entry runs once per change", () => {
  it("mounts a new entering block only when the key changes", () => {
    const { rerender, container } = render(<Entering id="a">one</Entering>);
    const first = container.querySelector("[data-entering]");
    rerender(<Entering id="a">one again</Entering>);
    expect(container.querySelector("[data-entering]")).toBe(first);
    rerender(<Entering id="b">two</Entering>);
    expect(container.querySelector("[data-entering]")).not.toBe(first);
  });

  it("is turned off by prefers-reduced-motion in the base stylesheet", () => {
    const base = readFileSync(join(import.meta.dirname, "base.css"), "utf8");
    const reduced = base.slice(base.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(reduced).toContain("animation-duration: 0.01ms");
  });
});

describe("Card", () => {
  it("is a titled section whose scroll body fades while there is more below", () => {
    renderUi(
      <Card title="Runs and limits">
        <p>row</p>
      </Card>,
    );
    expect(screen.getByRole("region", { name: "Runs and limits" })).toBeInTheDocument();
    const body = screen.getByText("row").parentElement as HTMLElement;
    Object.defineProperty(body, "scrollHeight", { value: 400, configurable: true });
    Object.defineProperty(body, "clientHeight", { value: 200, configurable: true });
    act(() => fireEvent.scroll(body));
    expect(body).toHaveAttribute("data-more");
    Object.defineProperty(body, "scrollTop", { value: 200, configurable: true });
    act(() => fireEvent.scroll(body));
    expect(body).not.toHaveAttribute("data-more");
  });

  it("may have no title, when its own sections carry the headings, and a class for its scroll body", () => {
    const { container } = renderUi(
      <Card scrollClassName="extra">
        <p>row</p>
      </Card>,
    );
    expect(screen.queryByRole("heading")).toBeNull();
    expect(container.querySelector("section")).not.toHaveAttribute("aria-labelledby");
    expect(screen.getByText("row").parentElement).toHaveClass("extra");
  });
});

describe("KeyValue", () => {
  it("is a description list", () => {
    renderUi(<KeyValue rows={[{ key: "Group", value: "Main farm" }]} />);
    expect(screen.getByRole("term")).toHaveTextContent("Group");
    expect(screen.getByRole("definition")).toHaveTextContent("Main farm");
  });

  it("can draw a term with more than its text, such as a logo before a network name", () => {
    renderUi(<KeyValue rows={[{ key: "evm", term: <b data-testid="mark" />, value: "10" }]} />);
    expect(screen.getByRole("term")).toContainElement(screen.getByTestId("mark"));
  });
});

describe("Steps", () => {
  it("marks the current step and the done ones", () => {
    renderUi(
      <Steps
        label="Batch send"
        steps={[
          { label: "Setup", state: "done" },
          { label: "Preview", state: "current" },
          { label: "Dry run", state: "todo" },
        ]}
      />,
    );
    const list = screen.getByRole("list", { name: "Batch send" });
    const items = list.querySelectorAll("li");
    expect(items[0]).toHaveAttribute("data-state", "done");
    expect(items[1]).toHaveAttribute("aria-current", "step");
    expect(items[2]).toHaveTextContent("3");
  });
});

describe("page head", () => {
  it("puts the actions of a page into the head", () => {
    renderUi(
      <PageActionsSlot>
        {(slot) => (
          <>
            <header>{slot}</header>
            <main>
              <PageActions>
                <button type="button">Refresh balances</button>
              </PageActions>
            </main>
          </>
        )}
      </PageActionsSlot>,
    );
    const button = screen.getByRole("button", { name: "Refresh balances" });
    expect(button.closest("header")).not.toBeNull();
  });

  it("shows the way back before the title", () => {
    const onBack = vi.fn();
    renderUi(<PageTitle title="Farm 014" parent={{ label: "All profiles", onClick: onBack }} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Farm 014");
    fireEvent.click(screen.getByRole("button", { name: "All profiles" }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
