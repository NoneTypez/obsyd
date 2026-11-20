import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Drain, KeyBox, SumBox } from "./Reveal";
import { renderUi } from "./testing";

describe("the parts of a revealed secret (kit .sumbox, .drain, .keybox)", () => {
  it("SumBox lists what the secret belongs to", () => {
    renderUi(
      <SumBox
        rows={[
          { key: "Label", value: "Farm 014 · EVM" },
          { key: "Network", value: "EVM" },
        ]}
      />,
    );
    const terms = screen.getAllByRole("term").map((term) => term.textContent);
    const values = screen.getAllByRole("definition").map((value) => value.textContent);
    expect(terms).toEqual(["Label", "Network"]);
    expect(values).toEqual(["Farm 014 · EVM", "EVM"]);
  });

  it("Drain empties over the seconds it is given and is hidden from assistive technology", () => {
    const { container } = renderUi(<Drain seconds={24} />);
    const bar = container.firstElementChild as HTMLElement;
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(bar.style.getPropertyValue("--drain")).toBe("24s");
  });

  it("KeyBox shows the value as one selectable block", () => {
    renderUi(<KeyBox value="fictional-hex" label="Private key" />);
    expect(screen.getByLabelText("Private key")).toHaveTextContent("fictional-hex");
  });
});
