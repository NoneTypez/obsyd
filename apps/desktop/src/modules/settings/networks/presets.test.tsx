import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { parseDevParams } from "../../../core/stub/dev-params";
import { createStubSettings, settingsPreset } from "../../../core/stub/stub-settings";
import { openSettings } from "../testing";

function openPreset(query: string) {
  const selection = parseDevParams(query);
  const dev = { ...selection, settings: settingsPreset(selection) };
  openSettings("/settings/networks", createStubSettings("en", selection), "en", { dev });
}

describe("the reference states of the networks tab (S02)", () => {
  it("opens the shown key", async () => {
    openPreset(
      "?screen=settings&state=normal&tab=networks&net=partial&overlay=st-apikey-shown&target=ethereum",
    );
    expect(await screen.findByText("alk-demo-7Hq2-Zr41-Vm8x-Pt03")).toBeVisible();
  });

  it("opens the password step without the focus in the field, as the reference shot (Z01)", async () => {
    openPreset(
      "?screen=settings&state=normal&tab=networks&net=partial&overlay=st-apikey-reveal&target=ethereum",
    );
    const field = await screen.findByLabelText("Master password");
    expect(field).not.toHaveFocus();
  });

  it("opens the source dialog with a passed check", async () => {
    openPreset(
      "?screen=settings&state=normal&tab=networks&net=partial&overlay=st-net-ok&target=ethereum",
    );
    expect(await screen.findByText("Works. Replied in 118 ms.")).toBeVisible();
  });

  it("writes the kept key's dots in the field's own font, as the reference (only the address is mono)", async () => {
    openPreset(
      "?screen=settings&state=normal&tab=networks&net=partial&overlay=st-net-edit&target=ethereum",
    );
    const key = await screen.findByLabelText("API key of the service");
    const address = screen.getByLabelText("RPC address");
    expect(address.className).toMatch(/mono/);
    expect(key.className).not.toMatch(/mono/);
  });
});
