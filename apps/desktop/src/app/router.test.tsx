import { fireEvent, render, screen, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import type { Lang } from "../core/i18n/lang";
import { type CoreServices, ServicesProvider } from "../core/services";
import { emptyStatus, fakeNet } from "./net-testing";
import { createAppRouter, initialRoute } from "./router";

const TITLES = {
  en: [
    "Dashboard",
    "Profiles",
    "Wallets",
    "Exchanges",
    "Projects",
    "Runs",
    "Plugins",
    "Log",
    "Settings",
  ],
  ru: [
    "Дашборд",
    "Профили",
    "Кошельки",
    "Биржи",
    "Проекты",
    "Запуски",
    "Плагины",
    "Журнал",
    "Настройки",
  ],
};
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

beforeEach(() => {
  document.documentElement.style.setProperty("--dur-delay", "280ms");
  document.documentElement.style.setProperty("--space-3", "12px");
});

afterEach(() => {
  document.documentElement.style.removeProperty("--dur-delay");
  document.documentElement.style.removeProperty("--space-3");
});

function open(path: string, lang: Lang = "en", services: Partial<CoreServices> = {}) {
  return render(
    <ServicesProvider services={services}>
      <I18nProvider initial={lang}>
        <RouterProvider router={createAppRouter("memory", path)} />
      </I18nProvider>
    </ServicesProvider>,
  );
}

describe("app routes", () => {
  it.each(PATHS.map((path, index) => [path, index] as const))(
    "opens /%s with its title in English and Russian",
    (path, index) => {
      const first = open(`/${path}`);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(TITLES.en[index] ?? "");
      first.unmount();
      open(`/${path}`, "ru");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(TITLES.ru[index] ?? "");
    },
  );

  it("sends the root and unknown paths to the dashboard", () => {
    const first = open("/");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
    first.unmount();
    open("/nowhere");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
  });

  it("changes the page when a rail link is activated", () => {
    open("/dashboard");
    fireEvent.click(screen.getByRole("link", { name: "Wallets" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Wallets");
    expect(screen.getByRole("link", { name: "Wallets" })).toHaveAttribute("aria-current", "page");
  });
});

describe("shell layout", () => {
  it("has the rail, the page and the status bar", async () => {
    const net = fakeNet(emptyStatus("partial"));
    open("/runs", "en", { shell: { runsActive: 2, logErrors: 3 }, net });
    expect(screen.getByRole("navigation", { name: "Main sections" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    const bar = within(screen.getByRole("contentinfo"));
    expect(await bar.findByText("Partial")).toBeInTheDocument();
  });

  it("leaves the page body empty for a section stub", () => {
    open("/log");
    expect(screen.getByRole("main")).toBeEmptyDOMElement();
  });

  it("holds the Runs tooltip open when the stub core asks for the reference rail-tip state", () => {
    const dev = {
      screen: "kit",
      state: "normal",
      overlay: "rail-tip",
      lang: "en" as const,
      extra: {},
    };
    open("/dashboard", "en", { dev });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Runs");
  });
});

describe("initialRoute", () => {
  const dev = (screen: string | undefined) => ({
    screen,
    state: "normal",
    overlay: undefined,
    lang: "en" as const,
    extra: {},
  });

  it("opens the section that the reference screen names", () => {
    expect([dev("runs"), dev("run-new"), dev("run")].map(initialRoute)).toEqual([
      "/runs",
      "/runs/new",
      "/runs/r1",
    ]);
    expect(initialRoute(dev("settings"))).toBe("/settings");
  });

  it("opens the dev brand page for the reference brand screen (Q06)", () => {
    expect(initialRoute(dev("brand"))).toBe("/dev/brand");
  });

  it("opens the reference plugin card by its target, claim by default (PL05)", () => {
    expect(initialRoute({ ...dev("plugin"), extra: { target: "probe" } })).toBe("/plugins/probe");
    expect(initialRoute(dev("plugin"))).toBe("/plugins/claim");
  });

  it("opens the dashboard for any other screen and for no screen", () => {
    expect(initialRoute(dev("kit"))).toBe("/dashboard");
    expect(initialRoute(dev(undefined))).toBe("/dashboard");
    expect(initialRoute(undefined)).toBe("/dashboard");
  });
});
