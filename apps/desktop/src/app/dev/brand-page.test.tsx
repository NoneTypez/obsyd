import { render, screen, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import { createAppRouter } from "../router";
import { dev, open } from "./dev-test-utils";

describe("the brand page of the stub core (Q06: dev build only)", () => {
  it("shows the symbol, the lockups and the rail mock under the title Brand marks", async () => {
    open("/dev/brand", dev("brand"));
    const main = await screen.findByRole("main");
    expect(screen.getByRole("heading", { level: 1, name: "Brand marks" })).toBeInTheDocument();
    for (const name of ["Symbol: Hex", "Lockups: symbol and wordmark", "In the side rail"]) {
      expect(await within(main).findByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    for (const name of ["Hex", "Metal Thin", "Metal Bold"]) {
      expect(within(main).getByRole("heading", { level: 3, name })).toBeInTheDocument();
    }
  });

  it("names every mark that is an image and hides the specimens", async () => {
    open("/dev/brand", dev("brand"));
    const main = await screen.findByRole("main");
    await within(main).findByRole("heading", { level: 2, name: "Symbol: Hex" });
    // Two symbols, four wordmarks and six lockups are named; the size ladder and the small cuts are not.
    expect(within(main).getAllByRole("img", { name: "OBSYD" })).toHaveLength(12);
    expect(main.querySelectorAll('svg[aria-hidden="true"]').length).toBeGreaterThan(10);
    const ids = [...main.querySelectorAll("svg [id]")].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("highlights no section in the rail", async () => {
    open("/dev/brand", dev("brand"));
    await screen.findByRole("heading", { level: 2, name: "Symbol: Hex" });
    const rail = screen.getByRole("navigation");
    expect(rail.querySelector("[aria-current]")).toBeNull();
  });

  it("shows the brand texts in Russian too", async () => {
    const ru = { ...dev("brand"), lang: "ru" as const };
    render(
      <ServicesProvider services={{ dev: ru }}>
        <I18nProvider initial="ru">
          <RouterProvider router={createAppRouter("memory", "/dev/brand", ru)} />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(
      await screen.findByRole("heading", { level: 2, name: "Знак: Гекс" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Знаки бренда" })).toBeInTheDocument();
  });
});
