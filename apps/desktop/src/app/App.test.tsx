import { render, screen, waitFor } from "@testing-library/react";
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

  it("announces readiness when the stub core is there", async () => {
    window.__ready = undefined;
    mount({
      dev: { screen: "welcome", state: "normal", overlay: undefined, lang: "ru", extra: {} },
    });
    await waitFor(() => expect(window.__ready).toBe(true));
  });

  it("does not announce readiness without the stub core", () => {
    window.__ready = undefined;
    mount();
    expect(window.__ready).toBeUndefined();
  });
});

describe("App readiness with a lazy page", () => {
  it("announces readiness only when the lazy page is on the screen", async () => {
    window.__ready = undefined;
    const dev = {
      screen: "kit",
      state: "normal",
      overlay: undefined,
      lang: "en" as const,
      extra: {},
    };
    render(
      <ServicesProvider services={{ dev }}>
        <I18nProvider>
          <App router={createAppRouter("memory", "/dashboard", dev)} />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(window.__ready).toBeUndefined();
    await waitFor(() => expect(window.__ready).toBe(true));
    expect(screen.getByRole("heading", { name: "Buttons" })).toBeInTheDocument();
  });
});
