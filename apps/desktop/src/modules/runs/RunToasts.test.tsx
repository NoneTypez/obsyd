import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import { ToastProvider } from "../../ui/Toasts";
import { RunToasts } from "./RunToasts";
import { fakeRuns } from "./testing";

function openShell(services: Parameters<typeof ServicesProvider>[0]["services"]) {
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial="en">
        <ToastProvider>
          <RunToasts />
        </ToastProvider>
      </I18nProvider>
    </ServicesProvider>,
  );
}

describe("the toasts of runs that end (RN02)", () => {
  it("shows a toast for each run that ended while the window is open", async () => {
    const { service, tell } = fakeRuns();
    openShell({ runs: service });
    act(() => {
      tell("r1", "done");
      tell("h6", "failed");
    });
    expect(
      await screen.findByText("Nebula L2 · claim: all 50 targets are done."),
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Aster Vault · form: plugin exited unexpectedly."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(2);
  });

  it("says nothing for a pause or for a run it cannot find", async () => {
    const { service, tell } = fakeRuns();
    openShell({ runs: service });
    act(() => {
      tell("r1", "paused");
      tell("nope", "done");
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("does nothing without a runs service", () => {
    openShell({});
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
