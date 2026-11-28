import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../../core/i18n/I18nProvider";
import type { RunsService } from "../../../core/runs-service";
import { ServicesProvider } from "../../../core/services";
import { fakeRuns } from "../testing";
import { NewRunPage } from "./NewRunPage";

function open(runs: RunsService, state?: unknown) {
  const router = createMemoryRouter(
    [
      { path: "/runs/new", element: <NewRunPage /> },
      { path: "/runs", element: <p>the runs list</p> },
    ],
    { initialEntries: [{ pathname: "/runs/new", state }] },
  );
  render(
    <ServicesProvider services={{ runs }}>
      <I18nProvider initial="en">
        <RouterProvider router={router} />
      </I18nProvider>
    </ServicesProvider>,
  );
}

const next = () => screen.getByRole("button", { name: "Next" });

describe("the new-run wizard (RN03)", () => {
  it("cannot go on without a project, then picks its first enabled plugin", async () => {
    open(fakeRuns().service);
    await screen.findByText("Choose a project to continue.");
    expect(next()).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: /Nebula L2/ }));
    expect(await screen.findByRole("button", { name: /claim v1\.2\.0/ })).toBeInTheDocument();
    expect(next()).toBeEnabled();
  });

  it("shows a disabled plugin that cannot be chosen (criterion 2)", async () => {
    open(fakeRuns().service);
    fireEvent.click(await screen.findByRole("radio", { name: /Nebula L2/ }));
    const select = await screen.findByRole("button", { name: /claim v1\.2\.0/ });
    fireEvent.pointerDown(select, { button: 0, ctrlKey: false });
    const probe = await screen.findByRole("menuitemradio", { name: "probe v0.1.0" });
    expect(probe).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(probe);
    expect(screen.getByRole("button", { name: /claim v1\.2\.0/ })).toBeInTheDocument();
  });

  it("walks to the permission and starts only with the typed number of targets (criterion 1)", async () => {
    const { service } = fakeRuns();
    open(service);
    fireEvent.click(await screen.findByRole("radio", { name: /Nebula L2/ }));
    fireEvent.click(next());
    const skipped = await screen.findByText("Farm 051");
    expect(skipped).toBeInTheDocument();
    expect(screen.getByText("The proxy check failed")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "How many" })).toHaveValue("50"),
    );
    fireEvent.click(next());
    const spend = screen.getByRole("textbox", { name: "Spend at most" });
    fireEvent.change(spend, { target: { value: "" } });
    expect(screen.getByText("Set all three limits to continue.")).toBeInTheDocument();
    expect(next()).toBeDisabled();
    fireEvent.change(spend, { target: { value: "$800" } });
    fireEvent.click(next());
    expect(await screen.findByText("and 42 more targets")).toBeInTheDocument();
    await screen.findByText("49 of 50 targets pass the check");
    fireEvent.click(screen.getByRole("button", { name: "Continue to permission" }));
    fireEvent.click(screen.getByRole("button", { name: "Start run" }));
    const dialog = await screen.findByRole("dialog", { name: "Start the run on 50 targets?" });
    const go = within(dialog).getByRole("button", { name: "Start run" });
    const typed = within(dialog).getByRole("textbox");
    fireEvent.change(typed, { target: { value: "49" } });
    expect(go).toBeDisabled();
    expect(service.start).not.toHaveBeenCalled();
    fireEvent.change(typed, { target: { value: "50" } });
    fireEvent.click(go);
    expect(service.start).toHaveBeenCalledWith(
      { projectId: "nebula", pluginId: "claim", on: "profiles", groupId: null, count: 50 },
      { maxUsd: "800", maxActions: 150, hours: 6 },
      50,
    );
    expect(await screen.findByText("the runs list")).toBeInTheDocument();
  });

  it("a run like this one opens on its limits", async () => {
    const { service } = fakeRuns();
    open(service, { like: "h5" });
    expect(await screen.findByRole("textbox", { name: "Spend at most" })).toHaveValue("$250.5");
    expect(service.like).toHaveBeenCalledWith("h5");
    expect(screen.getByRole("textbox", { name: "At most this many actions" })).toHaveValue("40");
    expect(screen.getByRole("textbox", { name: "Time limit, hours" })).toHaveValue("3");
    expect(screen.getByText("Limits").closest("li")).toHaveAttribute("aria-current", "step");
  });

  it("closes «Continue to permission» while the trial checks and names the target below the gas (RN03b)", async () => {
    const { service, trial, progress } = fakeRuns();
    trial.done = 32;
    open(service, { like: "h5" });
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText("Checking targets, 32 of 50")).toBeInTheDocument();
    expect(screen.getByText("Wait for the check to finish.")).toBeInTheDocument();
    const go = screen.getByRole("button", { name: "Continue to permission" });
    expect(go).toBeDisabled();
    expect(screen.getAllByText("$14.00")).toHaveLength(1);
    trial.done = null;
    await act(async () => progress());
    expect(await screen.findByText("49 of 50 targets pass the check")).toBeInTheDocument();
    expect(screen.getByText("Farm 040")).toBeInTheDocument();
    expect(
      screen.getByText("The balance is below the gas estimate. This target will fail."),
    ).toBeInTheDocument();
    expect(screen.getByText("$640")).toBeInTheDocument();
    expect(screen.getByText("$185")).toBeInTheDocument();
    expect(go).toBeEnabled();
  });

  it("stops the trial on «Back»", async () => {
    const { service, trial } = fakeRuns();
    trial.done = 32;
    open(service, { like: "h5" });
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await screen.findByText("Checking targets, 32 of 50");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(service.cancelDry).toHaveBeenCalledWith("trial"));
  });
});
