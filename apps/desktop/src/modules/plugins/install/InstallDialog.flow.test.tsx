import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEMO_INSTALL } from "../../../core/stub/plugins-demo";
import { devState, fakePlugins, openPlugins } from "../testing";

const pkg = DEMO_INSTALL.plugin.package;

async function openWizard() {
  await screen.findByText("bridge");
  fireEvent.click(screen.getByRole("button", { name: "Install plugin" }));
  return screen.findByRole("dialog", { name: "Install a plugin" });
}

describe("the install wizard (PL04)", () => {
  it("chooses, checks with the hash, asks for the trust, installs and lists the plugin at once", async () => {
    const service = fakePlugins();
    service.check.mockResolvedValueOnce({ Passed: { ...pkg, expected: true } });
    openPlugins({ plugins: service });
    const dialog = await openWizard();
    expect(within(dialog).getByRole("button", { name: "Check the package" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    expect(await within(dialog).findByText("recap")).toBeInTheDocument();
    expect(within(dialog).getByText("6 files")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Expected code hash (optional)"), {
      target: { value: pkg.hash },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Check the package" }));
    expect(await within(dialog).findByText("The package passed the check")).toBeInTheDocument();
    expect(service.check).toHaveBeenCalledWith(pkg.hash);
    expect(
      within(dialog).getByText("The manifest is valid. The hash matches the one you entered."),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(pkg.hash)).toBeInTheDocument();
    expect(within(dialog).getByText("recap v0.2.0")).toBeInTheDocument();
    const go = within(dialog).getByRole("button", { name: "Install plugin" });
    expect(go).toBeDisabled();
    fireEvent.click(
      within(dialog).getByLabelText("I have read what this package requests and I trust its code"),
    );
    fireEvent.click(go);
    expect(await screen.findByText("recap installed")).toBeInTheDocument();
    expect(screen.getByText("It is off until you enable it.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.install).toHaveBeenCalledTimes(1);
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.forget).not.toHaveBeenCalled();
  });

  it("warns that a browser plugin's cookies and sessions stay on this disk unencrypted (Q15)", async () => {
    const service = fakePlugins();
    const browser = { ...pkg, requests: ["network" as const, "browser" as const] };
    service.check.mockResolvedValueOnce({ Passed: { ...browser, expected: false } });
    openPlugins({ plugins: service });
    const dialog = await openWizard();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Check the package" }));
    expect(await within(dialog).findByText(/not encrypted by OBSYD/)).toBeInTheDocument();
  });

  it("says only that the manifest is valid when no hash was entered", async () => {
    openPlugins({ plugins: fakePlugins() });
    const dialog = await openWizard();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Check the package" }));
    expect(await within(dialog).findByText("The manifest is valid.")).toBeInTheDocument();
  });

  it("keeps the check off while the expected hash is not hexadecimal", async () => {
    const service = fakePlugins();
    openPlugins({ plugins: service });
    const dialog = await openWizard();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    const field = await within(dialog).findByLabelText("Expected code hash (optional)");
    fireEvent.change(field, { target: { value: "not a hash" } });
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByRole("button", { name: "Check the package" })).toBeDisabled();
  });

  it("shows a broken manifest and a wrong hash as different refusals, and starts again from the choice", async () => {
    const service = fakePlugins();
    const problems = [
      {
        code: "manifest" as const,
        rule: "missing" as const,
        file: "manifest.json",
        line: null,
        field: "version",
      },
      { code: "forbiddenImport" as const, rule: null, file: "src/index.ts", line: 3, field: null },
    ];
    service.check.mockResolvedValueOnce({ Refused: { problems, files: 6 } });
    service.check.mockResolvedValueOnce({ Mismatch: { computed: pkg.hash, files: 6 } });
    openPlugins({ plugins: service });
    let dialog = await openWizard();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Check the package" }));
    dialog = await screen.findByRole("dialog", { name: "The package did not pass the check" });
    expect(within(dialog).getByText("Missing required field: version")).toBeInTheDocument();
    expect(within(dialog).getByText("src/index.ts:3")).toBeInTheDocument();
    expect(within(dialog).getByText("Imports a module plugins may not use")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose another folder" }));
    dialog = await screen.findByRole("dialog", { name: "Install a plugin" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    fireEvent.change(await within(dialog).findByLabelText("Expected code hash (optional)"), {
      target: { value: "9c41e0a7d2b8" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Check the package" }));
    dialog = await screen.findByRole("dialog", { name: "The hash does not match" });
    expect(within(dialog).getByText("9c41e0a7d2b8")).toBeInTheDocument();
    expect(within(dialog).getByText(pkg.hash)).toBeInTheDocument();
  });

  it("refuses a folder changed after the check and forgets the folder when closed", async () => {
    const service = fakePlugins();
    service.install.mockRejectedValueOnce("Changed");
    openPlugins({ plugins: service });
    let dialog = await openWizard();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose a plugin folder" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: "Check the package" }));
    fireEvent.click(await within(dialog).findByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Install plugin" }));
    dialog = await screen.findByRole("dialog", { name: "The package did not pass the check" });
    expect(
      within(dialog).getByText("The files changed after the check. Check the package again."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(service.forget).toHaveBeenCalledTimes(1);
  });

  it("opens at the step of a reference state", async () => {
    const service = fakePlugins();
    service.check.mockReturnValue(new Promise(() => undefined));
    const install = { kind: "plugin" as const, start: "checking" as const, expected: "" };
    openPlugins({
      plugins: service,
      dev: devState("normal", { tab: "plugins", filter: "all", install }),
    });
    const dialog = await screen.findByRole("dialog", { name: "Install a plugin" });
    expect(await within(dialog).findByText("Checking the package")).toBeInTheDocument();
    expect(within(dialog).getByText("Listing what the code requests")).toBeInTheDocument();
  });
});
