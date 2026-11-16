import { render, screen, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18nProvider } from "../../core/i18n/I18nProvider";
import { ServicesProvider } from "../../core/services";
import type { ScreenSelection } from "../../core/stub/dev-params";
import { createAppRouter } from "../router";

beforeEach(() => {
  document.documentElement.style.setProperty("--dur-delay", "280ms");
  document.documentElement.style.setProperty("--space-3", "12px");
});

afterEach(() => {
  document.documentElement.style.removeProperty("--dur-delay");
  document.documentElement.style.removeProperty("--space-3");
});

const dev = (screen: string): ScreenSelection => ({
  screen,
  state: "normal",
  overlay: undefined,
  lang: "en",
  extra: {},
});

function open(path: string, selection?: ScreenSelection) {
  return render(
    <ServicesProvider services={selection ? { dev: selection } : {}}>
      <I18nProvider>
        <RouterProvider router={createAppRouter("memory", path, selection)} />
      </I18nProvider>
    </ServicesProvider>,
  );
}

describe("the kit page of the stub core", () => {
  it("fills the dashboard with the Buttons and Fields cards when the reference screen is kit", async () => {
    open("/dashboard", dev("kit"));
    const main = await screen.findByRole("main");
    expect(await within(main).findByRole("heading", { name: "Buttons" })).toBeInTheDocument();
    expect(within(main).getByRole("heading", { name: "Fields" })).toBeInTheDocument();
    expect(within(main).getAllByRole("button", { name: "Start run" })).toHaveLength(2);
    expect(
      within(main).getByLabelText("Profile name", { selector: "input[value='Farm 014']" }),
    ).toBeInTheDocument();
  });

  it("shows the kit texts in Russian too", async () => {
    render(
      <ServicesProvider services={{ dev: { ...dev("kit"), lang: "ru" } }}>
        <I18nProvider initial="ru">
          <RouterProvider
            router={createAppRouter("memory", "/dashboard", { ...dev("kit"), lang: "ru" })}
          />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Кнопки" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Поля" })).toBeInTheDocument();
  });

  it("leaves the dashboard empty for any other reference screen and without the stub core", () => {
    open("/dashboard", dev("welcome"));
    expect(screen.getByRole("main")).toBeEmptyDOMElement();
  });
});

describe("the components playground of the stub core", () => {
  it("is at /dev/components and shows every control", async () => {
    open("/dev/components", dev("kit"));
    expect(await screen.findByRole("heading", { name: "Switch" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Side" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Enabled" })).toBeInTheDocument();
    expect(screen.getByLabelText("Description")).toBeInTheDocument();
  });

  it("does not exist without the stub core: the path goes to the dashboard", () => {
    open("/dev/components");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Dashboard");
  });
});
