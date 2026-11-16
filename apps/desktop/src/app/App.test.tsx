import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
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
});
