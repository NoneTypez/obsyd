import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { ServicesProvider } from "../core/services";
import { App } from "./App";

const withLanguage = (ui: ReactElement, initial: "en" | "ru" = "en") => (
  <I18nProvider initial={initial}>{ui}</I18nProvider>
);

describe("App placeholder", () => {
  it("shows the product name from the string catalog as the page heading", () => {
    render(withLanguage(<App />));
    expect(screen.getByRole("heading", { level: 1, name: "OBSYD" })).toBeInTheDocument();
  });

  it("shows nothing but the product name", () => {
    const { container } = render(withLanguage(<App />, "ru"));
    expect(container).toHaveTextContent(/^OBSYD$/);
  });

  it("announces readiness when the stub core is there", () => {
    window.__ready = undefined;
    render(
      <ServicesProvider
        services={{
          dev: { screen: "welcome", state: "normal", overlay: undefined, lang: "ru", extra: {} },
        }}
      >
        {withLanguage(<App />, "ru")}
      </ServicesProvider>,
    );
    expect(window.__ready).toBe(true);
  });

  it("does not announce readiness without the stub core", () => {
    window.__ready = undefined;
    render(withLanguage(<App />));
    expect(window.__ready).toBeUndefined();
  });
});
