import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { NetPopover } from "./NetPopover";
import { SelectMenu } from "./SelectMenu";
import { Tooltip } from "./Tooltip";
import { renderUi } from "./testing";

describe("SelectMenu", () => {
  it("shows the options with the chosen one checked and reports a choice", async () => {
    const onChange = vi.fn();
    renderUi(
      <SelectMenu
        id="group"
        label="Group"
        value="main"
        options={[
          { value: "main", label: "Main farm" },
          { value: "pool", label: "Pool" },
        ]}
        onChange={onChange}
      />,
    );
    const trigger = screen.getByRole("button", { name: /Group/ });
    expect(trigger).toHaveTextContent("Main farm");
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(await screen.findByRole("menuitemradio", { name: "Main farm" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Pool" }));
    expect(onChange).toHaveBeenCalledWith("pool");
  });
});

describe("Tooltip", () => {
  it("names its trigger and shows its text when open", async () => {
    renderUi(
      <Tooltip text="Updated at 21:42" open>
        <Button iconOnly icon="info" aria-label="Updated at 21:42" />
      </Tooltip>,
    );
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Updated at 21:42");
  });
});

describe("NetPopover (SH-04)", () => {
  const sources = {
    networks: ["Ethereum", "Sui"],
    exchanges: ["Binance", "OKX"],
    down: ["Sui", "OKX"],
    lastOk: "2026-11-13T21:31:00Z",
  };

  it("counts the sources and lists the ones that do not answer", async () => {
    renderUi(<NetPopover state="partial" sources={sources} defaultOpen />);
    const popover = await screen.findByRole("dialog", { name: "Data sources" });
    expect(popover).toHaveTextContent("Networks");
    expect(popover).toHaveTextContent("1 of 2 responding");
    expect(popover).toHaveTextContent("Sui");
    expect(popover).toHaveTextContent("Not responding · Last reply at 21:31");
  });

  it("says that nothing answers when offline", async () => {
    renderUi(<NetPopover state="off" sources={sources} defaultOpen />);
    const popover = await screen.findByRole("dialog");
    expect(popover).toHaveTextContent("0 of 2 responding");
    expect(popover).toHaveTextContent("No network. OBSYD shows the last saved data.");
    expect(popover).not.toHaveTextContent("Sui");
  });
});
