import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { type CoreServices, ServicesProvider } from "../core/services";
import { App } from "./App";
import { createAppRouter } from "./router";

beforeEach(() => {
  document.documentElement.style.setProperty("--dur-delay", "280ms");
  document.documentElement.style.setProperty("--space-3", "12px");
});

afterEach(() => {
  document.documentElement.style.removeProperty("--dur-delay");
  document.documentElement.style.removeProperty("--space-3");
});

const mount = (services: Partial<CoreServices> = {}) =>
  render(
    <ServicesProvider services={services}>
      <I18nProvider>
        <App router={createAppRouter("memory", "/dashboard")} />
      </I18nProvider>
    </ServicesProvider>,
  );

describe("App", () => {
  it("shows the shell with the dashboard stub", () => {
    mount();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
  });

  it("announces readiness when the stub core is there", () => {
    window.__ready = undefined;
    mount({
      dev: { screen: "welcome", state: "normal", overlay: undefined, lang: "ru", extra: {} },
    });
    expect(window.__ready).toBe(true);
  });

  it("does not announce readiness without the stub core", () => {
    window.__ready = undefined;
    mount();
    expect(window.__ready).toBeUndefined();
  });
});
