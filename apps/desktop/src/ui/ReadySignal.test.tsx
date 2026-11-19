import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ServicesProvider } from "../core/services";
import { parseDevParams } from "../core/stub/dev-params";
import { ReadySignal, useReadyHold } from "./ReadySignal";

const dev = parseDevParams("?screen=wallets&state=normal");
const frame = () => act(() => new Promise((resolve) => requestAnimationFrame(resolve)));

function Holder(props: { busy: boolean }) {
  useReadyHold(props.busy);
  return null;
}

afterEach(() => {
  window.__ready = undefined;
});

describe("ReadySignal with a hold", () => {
  it("waits until no component holds the page, then tells the tools", async () => {
    const view = render(
      <ServicesProvider services={{ dev }}>
        <ReadySignal />
        <Holder busy />
      </ServicesProvider>,
    );
    await frame();
    await frame();
    expect(window.__ready).toBeUndefined();
    view.rerender(
      <ServicesProvider services={{ dev }}>
        <ReadySignal />
        <Holder busy={false} />
      </ServicesProvider>,
    );
    await frame();
    await frame();
    expect(window.__ready).toBe(true);
  });
});
