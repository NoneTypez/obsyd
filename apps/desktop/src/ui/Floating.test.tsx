import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Connection, NetStatus } from "../core/net-service";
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

  it("shows an option that is not available yet but does not choose it", async () => {
    const onChange = vi.fn();
    renderUi(
      <SelectMenu
        id="target"
        label="Put into"
        value="pool"
        options={[
          { value: "pool", label: "Pool" },
          { value: "profiles", label: "Profiles", disabled: true },
        ]}
        onChange={onChange}
      />,
    );
    fireEvent.keyDown(screen.getByRole("button", { name: /Put into/ }), { key: "Enter" });
    const later = await screen.findByRole("menuitemradio", { name: "Profiles" });
    expect(later).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(later);
    expect(onChange).not.toHaveBeenCalled();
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
  // Times without a zone are local: the popover shows the time of the system zone.
  const status = (connection: Connection, exchanges = true): NetStatus => ({
    connection,
    networks: [
      { name: "Ethereum", up: connection !== "off", lastOk: "2026-11-13T21:42:00" },
      { name: "Sui", up: false, lastOk: "2026-11-13T21:31:00" },
      { name: "Fictional Local", up: false, lastOk: null },
    ],
    exchanges: exchanges ? [{ name: "Binance", up: true, lastOk: "2026-11-13T21:42:00" }] : [],
    rates: [],
    lastOk: "2026-11-13T21:42:00",
  });

  it("counts the sources and lists each one that does not answer with its own last reply", async () => {
    renderUi(<NetPopover status={status("partial")} defaultOpen />);
    const popover = await screen.findByRole("dialog", { name: "Data sources" });
    expect(popover).toHaveTextContent("Networks");
    expect(popover).toHaveTextContent("1 of 3 responding");
    expect(popover).toHaveTextContent("Exchanges");
    expect(popover).toHaveTextContent("1 of 1 responding");
    expect(popover).toHaveTextContent("SuiNot responding · Last reply at 21:31");
    expect(popover).toHaveTextContent("Fictional LocalNot responding");
    expect(popover).not.toHaveTextContent("Fictional LocalNot responding ·");
    expect(popover).not.toHaveTextContent("Ethereum");
  });

  it("says that nothing answers when offline", async () => {
    renderUi(<NetPopover status={status("off")} defaultOpen />);
    const popover = await screen.findByRole("dialog");
    expect(popover).toHaveTextContent("0 of 3 responding");
    expect(popover).toHaveTextContent("No network. OBSYD shows the last saved data.");
    expect(popover).not.toHaveTextContent("Sui");
  });

  it("leaves out a group without sources (no exchange before E01)", async () => {
    renderUi(<NetPopover status={status("partial", false)} defaultOpen />);
    const popover = await screen.findByRole("dialog");
    expect(popover).toHaveTextContent("Networks");
    expect(popover).not.toHaveTextContent("Exchanges");
    expect(popover).not.toHaveTextContent("Rates");
  });

  it("shows the price source as a group of its own after a refresh asked it (D02)", async () => {
    const rates = [{ name: "DefiLlama", up: false, lastOk: "2026-11-13T21:40:00" }];
    renderUi(<NetPopover status={{ ...status("partial"), rates }} defaultOpen />);
    const popover = await screen.findByRole("dialog");
    expect(popover).toHaveTextContent("Rates0 of 1 responding");
    expect(popover).toHaveTextContent("DefiLlamaNot responding · Last reply at 21:40");
  });
});
