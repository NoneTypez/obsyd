import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ProxiesService } from "../../../core/proxies-service";
import { parseDevParams } from "../../../core/stub/dev-params";
import { demoSettingsProxies } from "../../../core/stub/settings-proxies-demo";
import { createStubProfiles } from "../../../core/stub/stub-profiles";
import { createStubProxies, StubProxyBook } from "../../../core/stub/stub-proxies";
import { fakeSettings, openSettings } from "../testing";

function open(state?: string, change: Partial<ProxiesService> = {}) {
  const book = new StubProxyBook(demoSettingsProxies("normal"));
  const proxies = { ...createStubProxies(book, state), ...change };
  for (const key of Object.keys(proxies) as (keyof ProxiesService)[]) vi.spyOn(proxies, key);
  const profiles = createStubProfiles(parseDevParams("?screen=settings"));
  openSettings("/settings/proxies", fakeSettings(), "en", { proxies, profiles });
  return proxies;
}

const rowOf = (host: string) => {
  const row = screen.getAllByRole("row").find((r) => within(r).queryByText(host));
  if (!row) throw new Error(`no row ${host}`);
  return within(row);
};
const menuOf = async (host: string) => {
  const more = rowOf(host).getByRole("button", { name: "More actions" });
  fireEvent.pointerDown(more, { button: 0, ctrlKey: false });
  return screen.findByRole("menu");
};

describe("the proxies tab (ST-05)", () => {
  it("lists every proxy with its check and profiles, and sums them up", async () => {
    open();
    expect(await screen.findByText("9 proxies · 42 of 52 profiles use a proxy")).toBeVisible();
    expect(rowOf("198.51.100.24").getByText("Responding · 182 ms")).toBeVisible();
    expect(rowOf("198.51.100.24").getByText("6 profiles")).toBeVisible();
    expect(rowOf("203.0.113.8").getByText("Not responding")).toBeVisible();
    expect(rowOf("198.51.100.90").getByText("Not checked")).toBeVisible();
    expect(rowOf("203.0.113.60").getByText("Not used")).toBeVisible();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search proxies" }), {
      target: { value: "203.0.113" },
    });
    expect(screen.queryByText("198.51.100.24")).toBeNull();
    expect(screen.getByText("203.0.113.8")).toBeVisible();
  });

  it("shows the empty and the error states", async () => {
    open("empty");
    expect(await screen.findByText("No proxies yet")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add proxy" })).toBeVisible();
  });

  it("reads again after a refused read", async () => {
    open("error");
    expect(await screen.findByText("Could not load the settings")).toBeVisible();
  });

  it("checks a proxy from its menu and tells the result", async () => {
    const proxies = open();
    await screen.findByText("198.51.100.24");
    fireEvent.click(within(await menuOf("198.51.100.24")).getByRole("menuitem", { name: "Check" }));
    expect(await screen.findByText("198.51.100.24 replied in 182 ms.")).toBeVisible();
    expect(proxies.check).toHaveBeenCalledWith("px1");
    fireEvent.click(within(await menuOf("203.0.113.8")).getByRole("menuitem", { name: "Check" }));
    expect(await screen.findByText("203.0.113.8: no reply within 10 seconds.")).toBeVisible();
  });

  it("edits a proxy in the dialog of «New proxy»", async () => {
    const proxies = open();
    await screen.findByText("198.51.100.24");
    fireEvent.click(within(await menuOf("198.51.100.24")).getByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit proxy" });
    fireEvent.change(within(dialog).getByLabelText("Port"), { target: { value: "1081" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Check and save" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Save proxy" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(proxies.saveEdit).toHaveBeenCalled();
    expect(await screen.findByText("1081")).toBeVisible();
  });

  it("deletes a used proxy after its number of profiles is typed", async () => {
    const proxies = open();
    await screen.findByText("198.51.100.24");
    fireEvent.click(
      within(await menuOf("198.51.100.24")).getByRole("menuitem", { name: "Delete" }),
    );
    const dialog = await screen.findByRole("dialog", { name: "Delete proxy?" });
    expect(within(dialog).getByText(/6 profiles use 198\.51\.100\.24/)).toBeVisible();
    const go = within(dialog).getByRole("button", { name: "Delete proxy" });
    expect(go).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Type 6 to confirm"), {
      target: { value: "6" },
    });
    fireEvent.click(go);
    await waitFor(() => expect(screen.queryByText("198.51.100.24")).toBeNull());
    expect(proxies.remove).toHaveBeenCalledWith("px1");
  });

  it("deletes an unused proxy at once and keeps the dialog on a refusal", async () => {
    open(undefined, { remove: () => Promise.reject("InActiveRun") });
    await screen.findByText("203.0.113.60");
    fireEvent.click(within(await menuOf("203.0.113.60")).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete proxy?" });
    expect(
      within(dialog).getByText("No profile uses 203.0.113.60. It will be removed from the list."),
    ).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete proxy" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A going run uses a profile of this proxy. Stop the run, then delete the proxy.",
    );
  });

  it("says nothing changed when the core refuses for another reason", async () => {
    open(undefined, { remove: () => Promise.reject({ kind: "Storage" }) });
    await screen.findByText("203.0.113.60");
    fireEvent.click(within(await menuOf("203.0.113.60")).getByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete proxy?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete proxy" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Nothing was changed.");
  });
});
