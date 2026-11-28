import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Banner } from "./Banner";
import { Icon } from "./Icon";
import { Meter } from "./Meter";
import { NetIndicator } from "./NetIndicator";
import { Pill, type PillKind } from "./Pill";
import { renderUi } from "./testing";

const KINDS: PillKind[] = ["run", "done", "failed", "stopped", "queued"];

describe("status is never shown by colour alone", () => {
  it.each(KINDS)("a %s pill carries an icon and its word", (kind) => {
    renderUi(<Pill kind={kind}>Word</Pill>);
    const pill = screen.getByText("Word");
    expect(pill).toHaveAttribute("data-kind", kind);
    expect(pill.querySelector("svg")).not.toBeNull();
  });

  it("a plain tag (no status) is a neutral pill without an icon, such as «Pool»", () => {
    renderUi(<Pill>Pool</Pill>);
    const pill = screen.getByText("Pool");
    expect(pill).not.toHaveAttribute("data-kind");
    expect(pill.querySelector("svg")).toBeNull();
  });

  it("a status whose word says it all (the wallet history of the reference) may go without its icon", () => {
    renderUi(
      <Pill kind="done" icon={null}>
        Confirmed
      </Pill>,
    );
    const pill = screen.getByText("Confirmed");
    expect(pill).toHaveAttribute("data-kind", "done");
    expect(pill.querySelector("svg")).toBeNull();
  });

  it.each([
    ["ok", "Connected"],
    ["partial", "Partial"],
    ["off", "Not connected"],
  ] as const)("the %s connection shows a dot and the word", (state, word) => {
    renderUi(<NetIndicator state={state} />);
    const indicator = screen.getByText(word);
    expect(indicator).toHaveAttribute("data-net", state);
    expect(indicator.querySelector("[data-dot]")).not.toBeNull();
  });

  it("the connection word follows the language", () => {
    renderUi(<NetIndicator state="off" />, { lang: "ru" });
    expect(screen.getByText("Не подключено")).toBeInTheDocument();
  });

  it("a banner carries an icon, its text and an optional action", () => {
    renderUi(<Banner action={<button type="button">Retry</button>}>Saved data</Banner>);
    const banner = screen.getByRole("status");
    expect(banner).toHaveTextContent("Saved data");
    expect(banner.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("a banner with a title sets it in bold above the text", () => {
    renderUi(<Banner title="Delete the source file?">The file holds keys.</Banner>);
    const paragraphs = screen.getByRole("status").querySelectorAll("p");
    expect([...paragraphs].map((p) => p.textContent)).toEqual([
      "Delete the source file?",
      "The file holds keys.",
    ]);
    expect(paragraphs[0]?.querySelector("b")).not.toBeNull();
  });

  it("a refusal banner is an alert in the negative colours", () => {
    renderUi(<Banner tone="bad">A profile holds one wallet per network.</Banner>);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveAttribute("data-tone", "bad");
    expect(banner).toHaveTextContent("one wallet per network");
  });

  it("a success banner is a status in the positive colours with a check", () => {
    const { container } = renderUi(<Banner tone="ok">Connected. The chain ID matches.</Banner>);
    const check = renderUi(<Icon name="check" />).container.querySelector("svg");
    const banner = screen.getByRole("status");
    expect(banner).toHaveAttribute("data-tone", "ok");
    expect(banner).toHaveTextContent("Connected.");
    expect(container.querySelector("svg")?.innerHTML).toBe(check?.innerHTML);
  });
});

describe("Meter", () => {
  it("is a named progress bar with its value and the limit stop", () => {
    renderUi(<Meter value={51.5} label="Progress" />);
    const bar = screen.getByRole("progressbar", { name: "Progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "52");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "100");
    expect(bar.style.getPropertyValue("--fill")).toBe("51.5%");
    expect(bar.querySelector("[data-stop]")).not.toBeNull();
  });

  it("caps the reported value at 100 and can drop the stop", () => {
    renderUi(<Meter value={130} label="Progress" stop={false} />);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "100");
    expect(bar.querySelector("[data-stop]")).toBeNull();
  });

  it("marks a limit that is reached, so its fill turns amber (prototype .rn__lim--full)", () => {
    renderUi(<Meter value={100} label="Spent" full />);
    expect(screen.getByRole("progressbar", { name: "Spent" })).toHaveAttribute("data-full", "");
  });
});
