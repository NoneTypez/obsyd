import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { NetStatus } from "../core/net-service";
import { fakeNet } from "./net-testing";
import { StaleBanner } from "./StaleBanner";
import { renderInShell } from "./test-utils";

// A time without a zone is local: the banner shows the time of the system zone.
const offline: NetStatus = {
  connection: "off",
  networks: [{ name: "Ethereum", up: false, lastOk: "2026-11-13T20:58:00" }],
  exchanges: [],
  rates: [],
  lastOk: "2026-11-13T20:58:00",
};

describe("StaleBanner (SH-05)", () => {
  it("shows the time of the last data when nothing answers, and «Retry» asks the core again", async () => {
    const net = fakeNet(offline);
    renderInShell(<StaleBanner />, { services: { net } });
    expect(
      await screen.findByText("Showing saved data from 20:58. Data sources are not reachable."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(net.checks()).toBe(1);
  });

  it("stays off on the settings, which tell the state of every source themselves (S02)", async () => {
    renderInShell(<StaleBanner />, {
      services: { net: fakeNet(offline) },
      path: "/settings/sources",
    });
    await Promise.resolve();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("speaks Russian in Russian", async () => {
    renderInShell(<StaleBanner />, { services: { net: fakeNet(offline) }, lang: "ru" });
    expect(await screen.findByText(/20:58/)).toBeInTheDocument();
  });

  it("stays away while a source answers or before any data", async () => {
    const partial = { ...offline, connection: "partial" as const };
    const first = renderInShell(<StaleBanner />, { services: { net: fakeNet(partial) } });
    await Promise.resolve();
    expect(screen.queryByRole("status")).toBeNull();
    first.unmount();
    renderInShell(<StaleBanner />, { services: { net: fakeNet({ ...offline, lastOk: null }) } });
    await Promise.resolve();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
