import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { demoPluginPage } from "../../../core/stub/plugin-page-demo";
import { demoPlugins } from "../../../core/stub/plugins-demo";
import { fakePlugins, openPlugin, openPlugins } from "../testing";

const panel = (name: string) => screen.getByRole("region", { name });
const requestRow = (name: string) =>
  within(panel("What it requests")).getByText(name).closest("li") as HTMLElement;

describe("the card of a plugin (PL05)", () => {
  it("names the plugin and sums up its version, status, hash, install day and projects", async () => {
    openPlugin({ plugins: fakePlugins() });
    expect(await screen.findByRole("heading", { level: 1, name: "claim" })).toBeInTheDocument();
    const sum = (await screen.findByText("Code hash")).closest("section") as HTMLElement;
    for (const text of ["v1.2.0", "Enabled", "Sep 5, 2026", "2 projects"]) {
      expect(within(sum).getByText(text)).toBeInTheDocument();
    }
    expect(within(sum).getByText("76556f78…119f")).toHaveAttribute(
      "title",
      expect.stringMatching(/^76556f78[0-9a-f]{52}119f$/),
    );
    expect(screen.getByRole("button", { name: "Disable" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete plugin" })).toBeInTheDocument();
  });

  it("says the plugin sees no secret and lists what it requests, the exchange only when asked", async () => {
    const rows = demoPlugins("normal").map((row) =>
      row.id === "check" ? { ...row, requests: ["network" as const, "exchange" as const] } : row,
    );
    openPlugin({ plugins: fakePlugins() });
    expect(await screen.findByText("The plugin never sees keys or secrets")).toBeInTheDocument();
    expect(within(requestRow("Network")).getByText("Requests")).toBeInTheDocument();
    expect(within(requestRow("Browser")).getByText("Not requested")).toBeInTheDocument();
    expect(within(requestRow("Signing")).getByText("Requests")).toBeInTheDocument();
    expect(within(panel("What it requests")).queryByText("Exchange")).toBeNull();
    openPlugin({ plugins: fakePlugins(rows) }, "check");
    const exchange = await screen.findAllByText("Exchange");
    expect(within(exchange[0]?.closest("li") as HTMLElement).getByText("Requests")).toBeVisible();
  });

  it("warns that the browser's cookies and sessions are not encrypted, only when the browser is asked (Q15)", async () => {
    const disk = /not encrypted by OBSYD/;
    openPlugin({ plugins: fakePlugins() });
    await screen.findByText("The plugin never sees keys or secrets");
    expect(within(requestRow("Browser")).queryByText(disk)).toBeNull();
    openPlugin({ plugins: fakePlugins() }, "form");
    await screen.findByRole("heading", { level: 1, name: "form" });
    const browser = screen.getAllByText("Browser");
    const row = browser.at(-1)?.closest("li") as HTMLElement;
    expect(within(row).getByText(disk)).toBeVisible();
  });

  it("shows the manifest with the whole hash", async () => {
    openPlugin({ plugins: fakePlugins() });
    await screen.findByText("src/index.ts");
    const manifest = panel("Manifest");
    const rows = within(manifest)
      .getAllByRole("term")
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]);
    const hash = demoPlugins("normal").find((row) => row.id === "claim")?.hash;
    expect(rows).toEqual([
      ["id", "claim"],
      ["version", "1.2.0"],
      ["description", "Checks eligibility, then claims the airdrop to the wallet"],
      ["entry", "src/index.ts"],
      ["requests", "network, signing"],
      ["hash", hash],
    ]);
  });

  it("lists the projects that use it and its newest runs, and leads to them", async () => {
    const { router } = openPlugin({ plugins: fakePlugins() });
    await screen.findByText("Claim tokens");
    const used = panel("Where it is used");
    const lumen = within(used).getByText("Lumen Staking").closest("tr") as HTMLElement;
    expect(within(lumen).getByText("—")).toBeInTheDocument();
    expect(within(lumen).getByText("Finished")).toBeInTheDocument();
    expect(within(used).getByText("Claim tokens")).toBeInTheDocument();
    expect(within(used).getByText("Claim open")).toBeInTheDocument();
    const runs = panel("Recent runs");
    const first = within(runs).getAllByRole("row")[1] as HTMLElement;
    expect(within(first).getByText("Nebula L2")).toBeInTheDocument();
    expect(within(first).getByText("Running")).toBeInTheDocument();
    expect(within(first).getByText("62 of 100")).toBeInTheDocument();
    fireEvent.click(within(used).getByRole("button", { name: "Nebula L2" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/projects/nebula"));
  });

  it("names an interrupted run failed and leads to every run", async () => {
    const page = demoPluginPage("claim");
    const plugins = fakePlugins();
    const interrupted = { ...page.runs[0], status: "interrupted" } as (typeof page.runs)[0];
    plugins.page.mockResolvedValue({ ...page, runs: [interrupted] });
    const { router } = openPlugin({ plugins });
    await screen.findByText("Claim tokens");
    expect(within(panel("Recent runs")).getByText("Failed")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "All runs" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/runs"));
  });

  it("opens the card of a run by its name (RN04)", async () => {
    const page = demoPluginPage("claim");
    const { router } = openPlugin({ plugins: fakePlugins() });
    const runs = await screen.findByText("Claim tokens").then(() => panel("Recent runs"));
    const first = within(runs).getAllByRole("row")[1] as HTMLElement;
    fireEvent.click(within(first).getAllByRole("button")[0] as HTMLElement);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/runs/${page.runs[0]?.runId}`),
    );
  });

  it("copies the whole code hash", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.assign(navigator, { clipboard: { writeText } });
    openPlugin({ plugins: fakePlugins() });
    fireEvent.click(await screen.findByRole("button", { name: "Copy code hash" }));
    const hash = demoPlugins("normal").find((row) => row.id === "claim")?.hash;
    expect(writeText).toHaveBeenCalledWith(hash);
  });
});

describe("the card in Russian (PL05)", () => {
  it("reads the catalog", async () => {
    openPlugins({ plugins: fakePlugins() }, "ru", "/plugins/claim");
    expect(await screen.findByText("Плагин не видит ключей и секретов")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Просит OBSYD подписать транзакцию или сообщение. OBSYD проверяет лимиты запуска и белый список контрактов, затем подписывает.",
      ),
    ).toBeInTheDocument();
  });
});
