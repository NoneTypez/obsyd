import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Rail } from "./Rail";
import { renderInShell } from "./test-utils";

const EN = [
  "Dashboard",
  "Profiles",
  "Wallets",
  "Exchanges",
  "Projects",
  "Runs",
  "Plugins",
  "Log",
  "Settings",
];
const RU = [
  "Дашборд",
  "Профили",
  "Кошельки",
  "Биржи",
  "Проекты",
  "Запуски",
  "Плагины",
  "Журнал",
  "Настройки",
];
const PATHS = [
  "dashboard",
  "profiles",
  "wallets",
  "exchanges",
  "projects",
  "runs",
  "plugins",
  "log",
  "settings",
];
const status = (runsActive: number, logErrors: number) => ({
  shell: { runsActive, logErrors, connection: "ok" as const },
});

beforeEach(() => {
  document.documentElement.style.setProperty("--dur-delay", "280ms");
  document.documentElement.style.setProperty("--space-3", "12px");
});

afterEach(() => {
  document.documentElement.style.removeProperty("--dur-delay");
  document.documentElement.style.removeProperty("--space-3");
  vi.useRealTimers();
});

describe("Rail", () => {
  it("is a navigation landmark with a label", () => {
    renderInShell(<Rail />);
    expect(screen.getByRole("navigation", { name: "Main sections" })).toBeInTheDocument();
  });

  it("has nine links, named in the language, in the order of the reference", () => {
    renderInShell(<Rail />);
    const links = within(screen.getByRole("navigation")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(EN);
    expect(links.map((link) => link.getAttribute("href"))).toEqual(PATHS.map((id) => `/${id}`));
  });

  it("names the links in Russian", () => {
    renderInShell(<Rail />, { lang: "ru" });
    const links = within(screen.getByRole("navigation")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("aria-label"))).toEqual(RU);
  });

  it("marks the current section", () => {
    renderInShell(<Rail />, { path: "/runs" });
    expect(screen.getByRole("link", { name: "Runs" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Log" })).not.toHaveAttribute("aria-current");
  });

  it("shows the counters of active runs and log errors", () => {
    renderInShell(<Rail />, { services: status(2, 3) });
    expect(within(screen.getByRole("link", { name: "Runs" })).getByText("2")).toBeInTheDocument();
    expect(within(screen.getByRole("link", { name: "Log" })).getByText("3")).toBeInTheDocument();
  });

  it("describes a link by its counter for assistive technology", () => {
    renderInShell(<Rail />, { services: status(2, 3) });
    expect(screen.getByRole("link", { name: "Runs" })).toHaveAccessibleDescription("2");
  });

  it("hides a counter that is zero, and every counter without a core status", () => {
    renderInShell(<Rail />, { services: status(0, 0) });
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("shows no counters when the core offers no status", () => {
    renderInShell(<Rail />);
    expect(screen.queryByText(/^\d+$/)).not.toBeInTheDocument();
  });
});

describe("Rail tooltip", () => {
  function hover(name: string) {
    fireEvent.pointerMove(screen.getByRole("link", { name }), { pointerType: "mouse" });
  }

  it("appears after the --dur-delay token and not before", () => {
    vi.useFakeTimers();
    renderInShell(<Rail />);
    hover("Runs");
    act(() => vi.advanceTimersByTime(279));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Runs");
  });

  it("follows the token: a delay of 500 ms is 500 ms", () => {
    document.documentElement.style.setProperty("--dur-delay", "500ms");
    vi.useFakeTimers();
    renderInShell(<Rail />);
    hover("Runs");
    act(() => vi.advanceTimersByTime(499));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
  });

  it("can be held open for a screenshot", () => {
    renderInShell(<Rail forcedTip="runs" />);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Runs");
  });
});
