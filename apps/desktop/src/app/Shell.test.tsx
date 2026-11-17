import { act, render, screen } from "@testing-library/react";
import { RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../core/i18n/I18nProvider";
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
    expect(firstBody).toHaveAttribute("data-entering");
    await act(() => router.navigate("/dashboard"));
    expect(screen.getByRole("main")).toBe(firstBody);
    await act(() => router.navigate("/profiles"));
    expect(screen.getByRole("main")).not.toBe(firstBody);
    expect(screen.getByRole("main")).toHaveAttribute("data-entering");
    expect(screen.getByRole("banner")).toHaveAttribute("data-entering");
  });
});
