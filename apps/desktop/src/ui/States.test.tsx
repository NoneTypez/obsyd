import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { ServiceGate } from "./ServiceGate";
import { Skeleton } from "./Skeleton";
import { renderUi } from "./testing";

describe("EmptyState", () => {
  it("shows its icon, title, text and action", () => {
    renderUi(
      <EmptyState
        icon="check"
        title="Nothing here"
        text="All done"
        action={<button type="button">Add</button>}
      />,
    );
    expect(screen.getByText("Nothing here")).toBeInTheDocument();
    expect(screen.getByText("All done")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
  });
});

describe("ErrorState", () => {
  it("names the failure and retries on the button of the catalog", () => {
    const onRetry = vi.fn();
    renderUi(<ErrorState title="Could not load" text="Check the connection" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("speaks the language of the interface", () => {
    renderUi(<ErrorState title="x" onRetry={() => {}} />, { lang: "ru" });
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
  });
});

describe("Skeleton", () => {
  it("is hidden from assistive technology and takes a width", () => {
    const { container } = renderUi(<Skeleton width="34%" />);
    const line = container.querySelector("[data-skeleton]") as HTMLElement;
    expect(line).toHaveAttribute("aria-hidden", "true");
    expect(line.style.getPropertyValue("--sk")).toBe("34%");
  });
});

describe("ServiceGate: data only through useService", () => {
  it("renders the service when the core offers it", () => {
    renderUi(
      <ServiceGate service="shell" empty={{ title: "No core" }}>
        {(shell) => <p>runs {shell.runsActive}</p>}
      </ServiceGate>,
      { services: { shell: { runsActive: 2, logErrors: 0, connection: "ok" } } },
    );
    expect(screen.getByText("runs 2")).toBeInTheDocument();
  });

  it("shows the empty state by itself when the service is missing", () => {
    renderUi(
      <ServiceGate service="shell" empty={{ title: "No core" }}>
        {() => <p>never</p>}
      </ServiceGate>,
    );
    expect(screen.getByText("No core")).toBeInTheDocument();
    expect(screen.queryByText("never")).toBeNull();
  });
});
