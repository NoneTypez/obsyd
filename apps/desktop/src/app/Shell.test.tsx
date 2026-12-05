import { act, render, screen, within } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
import { ServicesProvider } from "../core/services";
import { fakeNet } from "./net-testing";
import { createAppRouter } from "./router";

describe("the soft entry of a screen (C06)", () => {
  it("gives the head and the body a new entering block on a new screen, once", async () => {
    const router = createAppRouter("memory", "/dashboard");
    render(
      <I18nProvider>
        <RouterProvider router={router} />
      </I18nProvider>,
    );
    const firstBody = screen.getByRole("main");
    await act(() => router.navigate("/dashboard"));
    expect(screen.getByRole("main")).toBe(firstBody);
    await act(() => router.navigate("/profiles"));
    expect(screen.getByRole("main")).not.toBe(firstBody);
    expect(screen.getByRole("main")).toHaveAttribute("data-entering");
    expect(screen.getByRole("banner")).toHaveAttribute("data-entering");
  });

  it("does not animate the first screen, and does animate a return to it (§7 a11y.mjs 11, Z02)", async () => {
    const router = createAppRouter("memory", "/dashboard");
    render(
      <I18nProvider>
        <RouterProvider router={router} />
      </I18nProvider>,
    );
    expect(screen.getByRole("main")).not.toHaveAttribute("data-entering");
    expect(screen.getByRole("main").previousElementSibling).not.toHaveAttribute("data-entering");
    await act(() => router.navigate("/profiles"));
    await act(() => router.navigate("/dashboard"));
    expect(screen.getByRole("main")).toHaveAttribute("data-entering");
  });
});

describe("the offline banner of the shell (SH-05)", () => {
  it("stands over the page of any section when no source answers", async () => {
    const net = fakeNet({
      connection: "off",
      networks: [{ name: "Ethereum", up: false, lastOk: "2026-11-13T20:58:00" }],
      exchanges: [],
      rates: [],
      lastOk: "2026-11-13T20:58:00",
    });
    render(
      <ServicesProvider services={{ net }}>
        <I18nProvider>
          <RouterProvider router={createAppRouter("memory", "/log")} />
        </I18nProvider>
      </ServicesProvider>,
    );
    const main = screen.getByRole("main");
    expect(await within(main).findByText(/Showing saved data from 20:58/)).toBeInTheDocument();
    expect(within(main).getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
