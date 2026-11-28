import { act, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Rail } from "./Rail";
import { renderInShell } from "./test-utils";

describe("the rail of the real core (RN04, Q99 item 7)", () => {
  it("counts the runs that go on in the real core and follows their changes (RN04)", async () => {
    const going = {
      id: "r1",
      project: "Nebula L2",
      plugin: "claim",
      status: "running" as const,
      actions: { done: 1, total: 150 },
      spent: { raw: "0", decimals: 0 },
      limit: { raw: "800", decimals: 0 },
      deadline: "2026-11-13T22:00:00Z",
      targets: { done: 0, total: 2 },
    };
    const rows = [going];
    let tell: (() => void) | undefined;
    const runs = {
      going: vi.fn(() => Promise.resolve([...rows])),
      onChange: vi.fn((listener: () => void) => {
        tell = listener;
        return () => undefined;
      }),
    };
    renderInShell(<Rail />, { services: { runs } as never });
    const link = screen.getByRole("link", { name: "Runs" });
    expect(await within(link).findByText("1")).toBeInTheDocument();
    rows.length = 0;
    await act(async () => tell?.());
    expect(within(link).queryByText("1")).not.toBeInTheDocument();
  });
});
