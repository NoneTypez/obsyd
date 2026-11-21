import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { FilterMenu } from "./FilterMenu";
import { Icon } from "./Icon";
import { renderUi } from "./testing";

const OPTIONS = [
  { value: "all", label: "All networks", lead: <Icon name="layout" size="sm" /> },
  { value: "evm", label: "EVM", lead: <Icon name="globe" size="sm" /> },
  { value: "bitcoin", label: "BTC", lead: <Icon name="globe" size="sm" /> },
];

function open(onChange = vi.fn(), value = "all") {
  renderUi(
    <FilterMenu
      trigger={<Button size="sm">Networks</Button>}
      value={value}
      options={OPTIONS}
      onChange={onChange}
      defaultOpen
    />,
  );
  return onChange;
}

describe("FilterMenu (a filter button with a menu of choices)", () => {
  it("lists every choice with the chosen one checked", async () => {
    open(vi.fn(), "evm");
    const items = await screen.findAllByRole("menuitemradio");
    expect(items.map((item) => item.textContent)).toEqual(["All networks", "EVM", "BTC"]);
    expect(screen.getByRole("menuitemradio", { name: "EVM" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(screen.getByRole("menuitemradio", { name: "BTC" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("reports the choice", async () => {
    const onChange = open();
    fireEvent.click(await screen.findByRole("menuitemradio", { name: "BTC" }));
    expect(onChange).toHaveBeenCalledWith("bitcoin");
  });

  it("opens from its button", async () => {
    renderUi(
      <FilterMenu
        trigger={<Button size="sm">Networks</Button>}
        value="all"
        options={OPTIONS}
        onChange={() => undefined}
      />,
    );
    expect(screen.queryByRole("menu")).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: "Networks" }), { key: "Enter" });
    expect(await screen.findByRole("menu")).toBeInTheDocument();
  });
});
