import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Connection } from "../core/services";
import { StatusBar } from "./StatusBar";
import { renderInShell } from "./test-utils";

const shell = (connection: Connection) => ({ shell: { runsActive: 0, logErrors: 0, connection } });

describe("StatusBar", () => {
  it.each([
    ["ok", "Connected", "Подключено"],
    ["partial", "Partial", "Частично"],
    ["off", "Not connected", "Не подключено"],
  ] as const)("says %s in words, in English and Russian", (connection, en, ru) => {
    const first = renderInShell(<StatusBar />, { services: shell(connection) });
    expect(screen.getByRole("status")).toHaveTextContent(en);
    expect(screen.getByRole("status")).toHaveAttribute("data-state", connection);
    first.unmount();
    renderInShell(<StatusBar />, { services: shell(connection), lang: "ru" });
    expect(screen.getByRole("status")).toHaveTextContent(ru);
  });

  it("says it is not connected when the core offers no status", () => {
    renderInShell(<StatusBar />);
    expect(screen.getByRole("status")).toHaveTextContent("Not connected");
    expect(screen.getByRole("status")).toHaveAttribute("data-state", "off");
  });

  it("sits in a footer landmark", () => {
    renderInShell(<StatusBar />, { services: shell("ok") });
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});
