import { act, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider, useLanguage } from "../core/i18n/I18nProvider";
import type { RunsService } from "../core/runs-service";
import { ServicesProvider } from "../core/services";
import { NoticeLanguage } from "./NoticeLanguage";

let switchTo: ((lang: "en" | "ru") => void) | undefined;

function Switcher() {
  switchTo = useLanguage().setLanguage;
  return null;
}

describe("the language of the system notifications (RN05)", () => {
  it("tells the core the window's language at the start and on every change", async () => {
    const setNoticeLanguage = vi.fn(() => Promise.resolve());
    const runs = { setNoticeLanguage } as unknown as RunsService;
    render(
      <ServicesProvider services={{ runs }}>
        <I18nProvider>
          <Switcher />
          <NoticeLanguage />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(setNoticeLanguage).toHaveBeenLastCalledWith("en");
    await act(async () => switchTo?.("ru"));
    expect(setNoticeLanguage).toHaveBeenLastCalledWith("ru");
  });

  it("does nothing without a core that shows notifications", () => {
    const { container } = render(
      <ServicesProvider services={{ runs: {} as RunsService }}>
        <I18nProvider>
          <NoticeLanguage />
        </I18nProvider>
      </ServicesProvider>,
    );
    expect(container.innerHTML).toBe("");
  });
});
