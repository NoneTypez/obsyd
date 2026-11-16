import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider, useLanguage, useT } from "./I18nProvider";
import type { Catalogs } from "./translator";

const catalogs: Catalogs = {
  en: { hello: "Hello", "files.one": "{count} file", "files.other": "{count} files" },
  ru: {
    hello: "Привет",
    "files.one": "{count} файл",
    "files.few": "{count} файла",
    "files.many": "{count} файлов",
    "files.other": "{count} файла",
  },
};

function Probe() {
  const { t, plural } = useT();
  const { lang, setLanguage } = useLanguage();
  return (
    <div>
      <p data-testid="text">{t("hello")}</p>
      <p data-testid="plural">{plural("files", 5)}</p>
      <p data-testid="lang">{lang}</p>
      <button type="button" onClick={() => setLanguage("ru")}>
        ru
      </button>
      <button type="button" onClick={() => setLanguage("en")}>
        en
      </button>
    </div>
  );
}

function Nav() {
  return <p>{useT().t("shell.nav.runs")}</p>;
}

describe("I18nProvider", () => {
  it("starts in English by default", () => {
    render(
      <I18nProvider catalogs={catalogs}>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("text")).toHaveTextContent("Hello");
    expect(screen.getByTestId("lang")).toHaveTextContent("en");
    expect(document.documentElement.lang).toBe("en");
  });

  it("starts in the initial language", () => {
    render(
      <I18nProvider initial="ru" catalogs={catalogs}>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId("text")).toHaveTextContent("Привет");
    expect(document.documentElement.lang).toBe("ru");
  });

  it("changes every visible string and the page language without a reload", () => {
    render(
      <I18nProvider catalogs={catalogs}>
        <Probe />
      </I18nProvider>,
    );
    const mounted = screen.getByTestId("text");
    fireEvent.click(screen.getByText("ru"));
    expect(screen.getByTestId("text")).toBe(mounted);
    expect(mounted).toHaveTextContent("Привет");
    expect(screen.getByTestId("plural")).toHaveTextContent("5 файлов");
    expect(document.documentElement.lang).toBe("ru");

    fireEvent.click(screen.getByText("en"));
    expect(mounted).toHaveTextContent("Hello");
    expect(screen.getByTestId("plural")).toHaveTextContent("5 files");
    expect(document.documentElement.lang).toBe("en");
  });

  it("uses the real string catalog by default", () => {
    render(
      <I18nProvider initial="ru">
        <Nav />
      </I18nProvider>,
    );
    expect(screen.getByText("Запуски")).toBeInTheDocument();
  });

  it("makes useT fail loudly outside the provider", () => {
    expect(() => render(<Probe />)).toThrow(/inside an I18nProvider/);
  });
});
