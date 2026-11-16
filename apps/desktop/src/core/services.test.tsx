import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { type CoreServices, ServicesProvider, useService } from "./services";

const dev: CoreServices["dev"] = {
  screen: "welcome",
  state: "normal",
  overlay: undefined,
  lang: "en",
  extra: {},
};

function Probe() {
  const found = useService("dev");
  return <p>{found ? `screen:${found.screen}` : "no service"}</p>;
}

describe("useService", () => {
  it("returns the service given to the provider", () => {
    render(
      <ServicesProvider services={{ dev }}>
        <Probe />
      </ServicesProvider>,
    );
    expect(screen.getByText("screen:welcome")).toBeInTheDocument();
  });

  it("returns undefined when there is no provider or no such service", () => {
    render(<Probe />);
    expect(screen.getByText("no service")).toBeInTheDocument();
  });
});
