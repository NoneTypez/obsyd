import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ServicesProvider } from "../core/services";
import { App } from "./App";

describe("App placeholder", () => {
  it("shows the product name as the page heading", () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1, name: "OBSYD" })).toBeInTheDocument();
  });

  it("shows nothing but the product name", () => {
    const { container } = render(<App />);
    expect(container).toHaveTextContent(/^OBSYD$/);
  });

  it("takes the language from the stub core and announces readiness", () => {
    window.__ready = undefined;
    render(
      <ServicesProvider
        services={{
          dev: { screen: "welcome", state: "normal", overlay: undefined, lang: "ru", extra: {} },
        }}
      >
        <App />
      </ServicesProvider>,
    );
    expect(document.documentElement.lang).toBe("ru");
    expect(window.__ready).toBe(true);
  });

  it("does not announce readiness without the stub core", () => {
    window.__ready = undefined;
    render(<App />);
    expect(window.__ready).toBeUndefined();
  });
});
