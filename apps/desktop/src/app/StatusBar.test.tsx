import { act, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Connection, NetStatus } from "../core/net-service";
import { fakeNet } from "./net-testing";
import { StatusBar } from "./StatusBar";
import { renderInShell } from "./test-utils";

const status = (connection: Connection): NetStatus => ({
  connection,
  networks: [{ name: "Ethereum", up: connection === "ok", lastOk: null }],
  exchanges: [],
  rates: [],
  lastOk: null,
});

describe("StatusBar", () => {
  it.each([
    ["ok", "Connected", "Подключено"],
    ["partial", "Partial", "Частично"],
    ["off", "Not connected", "Не подключено"],
  ] as const)("says %s in words, in English and Russian", async (connection, en, ru) => {
    const first = renderInShell(<StatusBar />, { services: { net: fakeNet(status(connection)) } });
    expect(await screen.findByText(en)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveAttribute("data-state", connection);
    first.unmount();
    renderInShell(<StatusBar />, { services: { net: fakeNet(status(connection)) }, lang: "ru" });
    expect(await screen.findByText(ru)).toBeInTheDocument();
  });

  it("follows every change the core tells", async () => {
    const net = fakeNet(status("ok"));
    renderInShell(<StatusBar />, { services: { net } });
    expect(await screen.findByText("Connected")).toBeInTheDocument();
    act(() => net.tell(status("off")));
    expect(screen.getByRole("status")).toHaveTextContent("Not connected");
    expect(screen.getByRole("status")).toHaveAttribute("data-state", "off");
  });

  it("says it is not connected when the core offers no status", () => {
    renderInShell(<StatusBar />);
    expect(screen.getByRole("status")).toHaveTextContent("Not connected");
    expect(screen.getByRole("status")).toHaveAttribute("data-state", "off");
  });

  it("sits in a footer landmark", () => {
    renderInShell(<StatusBar />, { services: { net: fakeNet(status("ok")) } });
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});
